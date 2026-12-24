export type AiMessageRole = 'system' | 'user' | 'assistant';

export interface AiMessage {
  role: AiMessageRole;
  content: string;
}

export interface AiGenerationRequest {
  model: string;
  messages: AiMessage[];
  maxTokens?: number;
  temperature?: number;
  abortSignal?: AbortSignal;
  excludeProviders?: AiProviderId[];
  excludeModels?: string[];
  preferredModel?: string;
}

export interface AiGenerationResponse {
  content: string;
  providerRequestId?: string;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
}

export type AiProviderId = 'google-ai-studio' | 'openrouter' | 'freellmapi';

export interface AiProviderAdapter {
  readonly id: AiProviderId;
  isConfigured(): boolean;
  generate(request: AiGenerationRequest): Promise<AiGenerationResponse>;
}

export interface AiModelApproval {
  provider: AiProviderId;
  model: string;
  enabled: boolean;
  zeroCostVerified: boolean;
  accountQuotaVerified: boolean;
  billingHardStopVerified: boolean;
  commercialUseVerified: boolean;
  dailyLimit: number;
  requestsPerMinute: number;
}

export interface AiQuotaReservation {
  reserve(provider: AiProviderId, model: string, dailyLimit: number, requestsPerMinute: number): Promise<boolean>;
}

export interface AiGatewayResult extends AiGenerationResponse {
  provider: AiProviderId;
  model: string;
  attempts: Array<{ provider: AiProviderId; model: string; outcome: 'success' | 'unavailable' | 'rate_limited' | 'quota_exhausted' }>;
}

export class AiProviderUnavailableError extends Error {
  constructor(message = 'AI provider is unavailable') {
    super(message);
    this.name = 'AiProviderUnavailableError';
  }
}

export class AiProviderRateLimitError extends Error {
  constructor(message = 'AI provider rate limit reached') {
    super(message);
    this.name = 'AiProviderRateLimitError';
  }
}

export class AiProviderQuotaExceededError extends Error {
  constructor(message = 'AI provider quota exhausted') {
    super(message);
    this.name = 'AiProviderQuotaExceededError';
  }
}

export class AiGatewayBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiGatewayBlockedError';
  }
}

// Product-approved routing order: FreeLLMAPI primary, then OpenRouter, then direct Google AI Studio.
// A provider is still skipped unless its exact model passes every zero-cost approval check.
const PROVIDER_PRIORITY: AiProviderId[] = ['freellmapi', 'openrouter', 'google-ai-studio'];

function isFailoverEligible(error: unknown): 'unavailable' | 'rate_limited' | 'quota_exhausted' | null {
  if (error instanceof AiProviderUnavailableError) return 'unavailable';
  if (error instanceof AiProviderRateLimitError) return 'rate_limited';
  if (error instanceof AiProviderQuotaExceededError) return 'quota_exhausted';
  return null;
}

/**
 * Provider-neutral, fail-closed routing coordinator.
 *
 * The production default has no approvals and therefore cannot dispatch any
 * request. Provider adapters must translate only transient network/HTTP 5xx,
 * 408, 429 and documented quota-exhaustion responses into the typed failover
 * errors above. Authentication, billing, policy and invalid-request errors
 * must remain non-failover errors.
 */
export class AiGateway {
  private readonly providers: Map<AiProviderId, AiProviderAdapter>;

  constructor(
    adapters: AiProviderAdapter[],
    private readonly approvals: AiModelApproval[] = [],
    private readonly quotaReservations?: AiQuotaReservation,
  ) {
    this.providers = new Map(adapters.map(adapter => [adapter.id, adapter]));
  }

  async generate(request: AiGenerationRequest): Promise<AiGatewayResult> {
    if (request.abortSignal?.aborted) {
      throw new AiGatewayBlockedError('AI request was cancelled before provider dispatch');
    }

    const attempts: AiGatewayResult['attempts'] = [];
    const orderedApprovals = PROVIDER_PRIORITY.flatMap(provider =>
      this.approvals.filter(approval => approval.provider === provider && approval.enabled &&
        (!request.excludeProviders || !request.excludeProviders.includes(provider)) &&
        (!request.excludeModels || !request.excludeModels.includes(approval.model)) &&
        (request.model === 'auto' || approval.model === request.model))
        .sort((a, b) => Number(b.model === request.preferredModel) - Number(a.model === request.preferredModel))
    );

    if (orderedApprovals.length === 0) {
      throw new AiGatewayBlockedError('Zero-cost gate is closed: no AI provider/model has an approved zero-cost policy.');
    }
    if (!this.quotaReservations) {
      throw new AiGatewayBlockedError('AI gateway quota reservation service is unavailable; request blocked.');
    }

    let lastFailoverError: unknown;
    for (const approval of orderedApprovals) {
      if (request.abortSignal?.aborted) {
        throw new AiGatewayBlockedError('AI request was cancelled before failover');
      }

      if (
        !approval.zeroCostVerified ||
        !approval.accountQuotaVerified ||
        !approval.billingHardStopVerified ||
        !approval.commercialUseVerified ||
        !Number.isSafeInteger(approval.dailyLimit) || approval.dailyLimit <= 0 ||
        !Number.isSafeInteger(approval.requestsPerMinute) || approval.requestsPerMinute <= 0
      ) {
        continue;
      }

      const adapter = this.providers.get(approval.provider);
      if (!adapter || !adapter.isConfigured()) {
        attempts.push({ provider: approval.provider, model: approval.model, outcome: 'unavailable' });
        lastFailoverError = new AiProviderUnavailableError('Approved provider is not locally configured');
        continue;
      }

      const reserved = await this.quotaReservations.reserve(
        approval.provider, approval.model, approval.dailyLimit, approval.requestsPerMinute
      );
      if (!reserved) {
        attempts.push({ provider: approval.provider, model: approval.model, outcome: 'quota_exhausted' });
        lastFailoverError = new AiProviderQuotaExceededError('Local quota reservation denied');
        continue;
      }

      try {
        const response = await adapter.generate({ ...request, model: approval.model });
        if (!response || typeof response.content !== 'string' || !response.content.trim()) {
          throw new AiGatewayBlockedError('Provider returned an empty or invalid response');
        }
        attempts.push({ provider: approval.provider, model: approval.model, outcome: 'success' });
        return { ...response, provider: approval.provider, model: approval.model, attempts };
      } catch (error) {
        const outcome = isFailoverEligible(error);
        if (!outcome) throw error;
        attempts.push({ provider: approval.provider, model: approval.model, outcome });
        lastFailoverError = error;
      }
    }

    if (attempts.length === 0) {
      throw new AiGatewayBlockedError('Zero-cost gate is closed: no provider/model passed every verified approval requirement.');
    }
    throw new AiGatewayBlockedError(
      `No approved AI provider completed the request. Attempts: ${attempts.length}. Last eligible failure: ${lastFailoverError instanceof Error ? lastFailoverError.message : 'provider unavailable'}`
    );
  }
}
