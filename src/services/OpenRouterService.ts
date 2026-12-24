import { getDatabase } from '../db';
import { circuitBreaker, ConsecutiveBreaker, CircuitState, BrokenCircuitError, Policy, TaskCancelledError } from 'cockatiel';

export interface OpenRouterMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface OpenRouterRequest {
  model: string;
  messages: OpenRouterMessage[];
  max_tokens?: number;
  temperature?: number;
  top_p?: number;
  stream?: boolean;
  abortSignal?: AbortSignal;
}

export interface OpenRouterResponse {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: { role: string; content: string };
    finish_reason: string;
  }>;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

const MAX_RESPONSE_SIZE = 2_097_152;

export class ProviderNetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderNetworkError';
  }
}

export class RequestTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RequestTimeoutError';
  }
}

export class QuotaStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'QuotaStorageError';
  }
}

const createNetworkErrorPolicy = (): Policy => {
  return new Policy({
    errorFilter: (error: Error): boolean => {
      return error instanceof ProviderNetworkError;
    },
    resultFilter: () => false
  });
};

const INTERNAL_TIMEOUT_MS = 30_000;

export class OpenRouterService {
  private db: ReturnType<typeof getDatabase>;
  private apiKey: string | null;
  private baseUrl: string;
  private operatorResetRequired: boolean = false;
  private breaker: ReturnType<typeof circuitBreaker>;

  private halfOpenGate: { tryEnter(): boolean; leave(): void } | null = null;

  constructor(apiKey?: string, baseUrl: string = 'https://openrouter.ai/api/v1') {
    this.db = getDatabase();
    this.apiKey = apiKey || null;
    const parsedBaseUrl = new URL(baseUrl);
    if (parsedBaseUrl.protocol !== 'https:' || parsedBaseUrl.hostname !== 'openrouter.ai' ||
        parsedBaseUrl.pathname.replace(/\/+$/, '') !== '/api/v1' || parsedBaseUrl.search || parsedBaseUrl.hash) {
      throw new Error('OpenRouter base URL must be the official https://openrouter.ai/api/v1 endpoint; custom hosts are blocked to protect API credentials and pricing verification.');
    }
    this.baseUrl = 'https://openrouter.ai/api/v1';
    this.breaker = this.createCircuitBreaker();
    this.halfOpenGate = this.createHalfOpenGate();
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  isFreeModel(modelId: string): boolean {
    const modelInfo = this.db.getModelInfo(modelId);
    return modelInfo?.is_free === 1;
  }

  validateFreeModel(modelId: string): boolean {
    if (!modelId.endsWith(':free')) {
      return false;
    }
    return this.isFreeModel(modelId);
  }

  private createCircuitBreaker() {
    return circuitBreaker(createNetworkErrorPolicy(), {
      halfOpenAfter: 60000,
      breaker: new ConsecutiveBreaker(3),
    });
  }

  private createHalfOpenGate() {
    let halfOpenAdmission = false;
    return {
      tryEnter: (): boolean => {
        if (this.breaker.state === CircuitState.HalfOpen && !halfOpenAdmission) {
          halfOpenAdmission = true;
          return true;
        }
        return false;
      },
      leave: (): void => {
        halfOpenAdmission = false;
      },
    };
  }

  private async verifyCurrentModelPricing(modelId: string): Promise<void> {
    if (!this.apiKey) throw new Error('OpenRouter API key not configured');

    // OpenRouter documents GET /models as the current model catalogue, including
    // pricing. Re-check immediately before every completion: if the exact model
    // is missing, pricing is missing/non-zero, or the catalogue cannot be read,
    // fail closed before reserving a completion slot or sending a prompt.
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/models`, {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${this.apiKey}`, 'Accept': 'application/json' },
        signal: AbortSignal.timeout(10000),
        redirect: 'error',
      });
    } catch {
      throw new Error('Could not verify current OpenRouter model pricing; generation blocked to protect the zero-cost rule');
    }
    if (!response.ok) {
      throw new Error(`Could not verify current OpenRouter model pricing (HTTP ${response.status}); generation blocked`);
    }

    let payload: any;
    try {
      payload = await response.json();
    } catch {
      throw new Error('OpenRouter model catalogue response was invalid; generation blocked');
    }
    const model = Array.isArray(payload?.data) ? payload.data.find((item: any) => item?.id === modelId) : undefined;
    if (!model || !model.pricing) {
      throw new Error(`Exact model ${modelId} or its pricing was not present in the current catalogue; generation blocked`);
    }
    const promptPrice = Number(model.pricing.prompt);
    const completionPrice = Number(model.pricing.completion);
    if (!Number.isFinite(promptPrice) || !Number.isFinite(completionPrice) || promptPrice !== 0 || completionPrice !== 0) {
      throw new Error(`Exact model ${modelId} is not currently confirmed at $0 input and output pricing; generation blocked`);
    }
  }

  private async dispatchRequest(request: OpenRouterRequest): Promise<OpenRouterResponse> {
    if (!this.apiKey) {
      throw new Error('OpenRouter API key not configured');
    }

    const timeout = INTERNAL_TIMEOUT_MS;
    let combinedSignal: AbortSignal;

    if (request.abortSignal) {
      combinedSignal = AbortSignal.any([request.abortSignal, AbortSignal.timeout(timeout)]);
    } else {
      combinedSignal = AbortSignal.timeout(timeout);
    }

    try {
      if (request.abortSignal?.aborted) {
        throw new RequestTimeoutError('Request cancelled by caller');
      }

      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'HTTP-Referer': 'https://ai-growth-os.local',
          'X-Title': 'AI Growth OS',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: request.model,
          messages: request.messages,
          max_tokens: request.max_tokens || 1000,
          temperature: request.temperature ?? 0.7,
          top_p: request.top_p,
          stream: false,
          // Provider failover is disabled: if the free endpoint is unavailable,
          // the request fails rather than being retried on another provider.
          provider: { allow_fallbacks: false },
        }),
        signal: combinedSignal,
        redirect: 'error',
      });

      if (response.status === 401 || response.status === 402 || response.status === 403) {
        this.setOperatorResetRequired();
        throw new Error(`Authentication/Authorization failure: ${response.status}`);
      }

      if (response.status === 429) {
        throw new ProviderNetworkError(`Rate limited: ${response.status}`);
      }

      if (!response.ok) {
        throw new ProviderNetworkError(`HTTP error: ${response.status}`);
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new ProviderNetworkError('No response body reader available');
      }

      let totalBytes = 0;
      const chunks: Uint8Array[] = [];

      try {
        while (true) {
          if (combinedSignal.aborted) {
            reader.cancel();
            throw new RequestTimeoutError('Request timeout');
          }

          const { done, value } = await reader.read();

          if (done) {
            break;
          }

          totalBytes += value.byteLength;

          if (totalBytes > MAX_RESPONSE_SIZE) {
            reader.cancel();
            throw new RequestTimeoutError(`Response exceeds ${MAX_RESPONSE_SIZE} bytes`);
          }

          chunks.push(value);
        }

        const bodyBuffer = chunks.length > 0 ? Buffer.concat(chunks.map(c => Buffer.from(c.buffer, c.byteOffset, c.byteLength))) : Buffer.from('');
        const bodyText = bodyBuffer.toString('utf-8');

        if (bodyText.length > MAX_RESPONSE_SIZE) {
          throw new RequestTimeoutError(`Response exceeds ${MAX_RESPONSE_SIZE} bytes`);
        }

        const data = JSON.parse(bodyText) as OpenRouterResponse;
        return data;
      } finally {
        try {
          reader.cancel();
        } catch {
          // Ignore cleanup errors
        }
      }
    } catch (error) {
      if (error instanceof RequestTimeoutError || error instanceof TaskCancelledError) {
        throw new RequestTimeoutError('Request timeout');
      }
      if (error instanceof Error && error.message === 'Request aborted') {
        throw new RequestTimeoutError('Request timeout');
      }
      throw error;
    }
  }

  private async reserveQuota(modelName: string): Promise<boolean> {
    try {
      return this.db.reserveQuotaSlotAtomic(modelName);
    } catch (error) {
      throw new QuotaStorageError(error instanceof Error ? error.message : 'Quota reservation failed');
    }
  }

  private async executeWithBreaker<T>(fn: () => Promise<T>, inHalfOpenMode: boolean): Promise<T> {
    try {
      const result = await this.breaker.execute(fn);
      return result;
    } catch (error) {
      if (error instanceof BrokenCircuitError) {
        throw error;
      }
      if (error instanceof Error && error.message.includes('operator-reset')) {
        this.setOperatorResetRequired();
      }
      throw error;
    } finally {
      // Release the half-open gate if we entered it
      if (inHalfOpenMode && this.halfOpenGate) {
        this.halfOpenGate.leave();
      }
    }
  }

  async generate(request: OpenRouterRequest): Promise<OpenRouterResponse> {
    // 1. Check abort signal FIRST (before any resource consumption)
    if (request.abortSignal?.aborted) {
      throw new RequestTimeoutError('Request cancelled by caller');
    }

    const modelValid = this.validateFreeModel(request.model);
    if (!modelValid) {
      throw new Error(`Invalid free model or model not found: ${request.model}`);
    }

    const modelInfo = this.db.getModelInfo(request.model);
    if (!modelInfo || !modelInfo.is_free) {
      throw new Error(`Model not available as free: ${request.model}`);
    }

    // 2. Check circuit breaker state BEFORE reserving quota
    // This ensures blocked requests don't consume quota slots
    if (this.breaker.state === CircuitState.Open) {
      throw new BrokenCircuitError('Circuit breaker is OPEN');
    }

    if (this.operatorResetRequired) {
      throw new Error('Operator reset required');
    }

    // 3. Check HALF_OPEN gate BEFORE quota reservation
    // Only one request at a time should proceed in HALF_OPEN state
    let inHalfOpenMode = false;
    if (this.breaker.state === CircuitState.HalfOpen && this.halfOpenGate) {
      if (!this.halfOpenGate.tryEnter()) {
        throw new BrokenCircuitError('Circuit breaker HALF_OPEN - concurrent recovery in progress');
      }
      inHalfOpenMode = true;
    }

    // 4. Re-check live provider catalogue pricing before reserving or sending prompts.
    // If pricing changes or the catalogue is unreachable, fail closed with no completion request.
    await this.verifyCurrentModelPricing(request.model);

    // 5. Reserve quota (only executed if all checks pass)
    const quotaReserved = await this.reserveQuota(request.model);
    if (!quotaReserved) {
      if (inHalfOpenMode && this.halfOpenGate) {
        this.halfOpenGate.leave();
      }
      throw new QuotaStorageError('Quota reservation failed: limit reached');
    }

    // 5. Execute the actual API request through the breaker
    return this.executeWithBreaker(async () => {
      return this.dispatchRequest(request);
    }, inHalfOpenMode);
  }

  setOperatorResetRequired(): void {
    this.operatorResetRequired = true;
  }

  resetOperatorState(): void {
    this.operatorResetRequired = false;
  }

  getQuotaInfo(modelId: string): {
    dailyLimit: number;
    usedToday: number;
    remaining: number;
    rateLimitPerMinute: number;
    usedThisMinute: number;
    remainingThisMinute: number;
    resetsAt: Date;
  } {
    const modelInfo = this.db.getModelInfo(modelId);
    if (!modelInfo) {
      return {
        dailyLimit: 0,
        usedToday: 0,
        remaining: 0,
        rateLimitPerMinute: 0,
        usedThisMinute: 0,
        remainingThisMinute: 0,
        resetsAt: new Date(),
      };
    }

    // Use only the exact verified OpenRouter account-wide free-model limits stored in the registry.
    // Zero limits mean disabled; never substitute a guessed free-tier allowance.
    const isApprovedFree = modelInfo.is_free === 1;
    const dailyLimit = isApprovedFree ? Math.max(0, modelInfo.daily_limit) : 0;
    const usedToday = isApprovedFree ? this.db.countReservationsTodayUTC() : 0;
    const remaining = Math.max(0, dailyLimit - usedToday);
    const rateLimitPerMinute = isApprovedFree ? Math.max(0, modelInfo.rate_limit_per_minute) : 0;
    const usedThisMinute = isApprovedFree ? this.db.countReservationsInWindow(modelId, 60000) : 0;
    const remainingThisMinute = Math.max(0, rateLimitPerMinute - usedThisMinute);
    const resetsAt = new Date();
    resetsAt.setUTCHours(23, 59, 59, 999);

    return {
      dailyLimit,
      usedToday,
      remaining,
      rateLimitPerMinute,
      usedThisMinute,
      remainingThisMinute,
      resetsAt,
    };
  }

  getAvailableModels(): Array<{
    model_id: string;
    provider: string;
    display_name: string;
    is_free: number;
    daily_limit: number;
    rate_limit_per_minute: number;
  }> {
    return this.db.getOpenRouterModels();
  }

  isCircuitBreakerOpen(): boolean {
    return this.breaker.state === CircuitState.Open || this.operatorResetRequired;
  }
}