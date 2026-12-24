import {
  AiGenerationRequest, AiGenerationResponse, AiProviderAdapter,
  AiProviderId, AiProviderQuotaExceededError, AiProviderRateLimitError,
  AiProviderUnavailableError, AiGatewayBlockedError,
} from './AiGateway';
import { OpenRouterService, ProviderNetworkError, RequestTimeoutError } from './OpenRouterService';

const REQUEST_TIMEOUT_MS = 30_000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

function timeoutSignal(signal?: AbortSignal): AbortSignal {
  return signal ? AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]) : AbortSignal.timeout(REQUEST_TIMEOUT_MS);
}

function isLoopbackBaseUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
        (url.pathname.endsWith('/') ? url.pathname.slice(0, -1) : url.pathname) !== '/v1' || url.search || url.hash || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

async function readJsonBounded(response: Response): Promise<any> {
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > MAX_RESPONSE_BYTES) throw new AiGatewayBlockedError('AI provider response exceeded the 2 MB safety limit');
  const text = await response.text();
  if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) throw new AiGatewayBlockedError('AI provider response exceeded the 2 MB safety limit');
  try { return JSON.parse(text); } catch { throw new AiGatewayBlockedError('AI provider returned invalid JSON'); }
}

function mapHttpFailure(status: number, provider: string, payload?: any): never {
  if (status === 408 || status === 425) throw new AiProviderUnavailableError(`${provider} request timed out or is temporarily unavailable`);
  if (status === 429) {
    const message = String(payload?.error?.message || '').toLowerCase();
    if (/quota|resource exhausted|daily limit|billing limit/.test(message)) {
      throw new AiProviderQuotaExceededError(`${provider} quota was exhausted`);
    }
    throw new AiProviderRateLimitError(`${provider} rate limit was reached`);
  }
  if (status >= 500) throw new AiProviderUnavailableError(`${provider} returned a temporary server error`);
  // Authentication, billing, model, policy and malformed-request errors are
  // intentionally not failover-eligible.
  throw new AiGatewayBlockedError(`${provider} rejected the request (HTTP ${status}); automatic failover is blocked`);
}

export class FreeLLMAPIAdapter implements AiProviderAdapter {
  readonly id: AiProviderId = 'freellmapi';
  private readonly baseUrl: URL | null;

  constructor(
    private readonly apiKey?: string,
    baseUrl = 'http://127.0.0.1:31415/v1',
    private readonly expectedRoutedVia: Record<string, string> = {},
  ) {
    this.baseUrl = isLoopbackBaseUrl(baseUrl);
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey && this.baseUrl);
  }

  async generate(request: AiGenerationRequest): Promise<AiGenerationResponse> {
    if (!this.isConfigured() || !this.apiKey || !this.baseUrl) {
      throw new AiProviderUnavailableError('FreeLLMAPI local endpoint or unified key is not configured');
    }
    if (!request.model || /^(auto(?::.*)?|fusion)$/i.test(request.model)) {
      throw new AiGatewayBlockedError('FreeLLMAPI must use an explicitly approved pinned model; dynamic auto/fusion routing is blocked');
    }
    const expectedRoute = this.expectedRoutedVia[request.model];
    if (!expectedRoute || !expectedRoute.trim()) {
      throw new AiGatewayBlockedError('FreeLLMAPI model has no exact approved X-Routed-Via route; request blocked');
    }

    let response: Response;
    try {
      response = await fetch(new URL(`${(this.baseUrl.href.endsWith('/') ? this.baseUrl.href.slice(0, -1) : this.baseUrl.href)}/chat/completions`), {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          model: request.model,
          messages: request.messages,
          max_tokens: request.maxTokens ?? 1000,
          temperature: request.temperature ?? 0.2,
          stream: false,
        }),
        signal: timeoutSignal(request.abortSignal),
        redirect: 'error',
      });
    } catch (error) {
      if (request.abortSignal?.aborted) throw new AiGatewayBlockedError('FreeLLMAPI request was cancelled');
      throw new AiProviderUnavailableError(error instanceof Error && error.name === 'TimeoutError'
        ? 'FreeLLMAPI request timed out' : 'FreeLLMAPI local endpoint is unavailable');
    }

    const payload = response.ok ? await readJsonBounded(response) : await response.json().catch(() => ({}));
    if (!response.ok) mapHttpFailure(response.status, 'FreeLLMAPI', payload);

    const routedVia = response.headers.get('x-routed-via');
    if (!routedVia || routedVia !== expectedRoute) {
      throw new AiGatewayBlockedError('FreeLLMAPI routed through an unapproved or unverifiable upstream model; request blocked');
    }
    const choice = payload?.choices?.[0];
    const content = choice?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      throw new AiGatewayBlockedError('FreeLLMAPI returned an empty or unsupported response');
    }
    return {
      content,
      providerRequestId: typeof payload.id === 'string' ? payload.id : routedVia,
      usage: {
        promptTokens: Number.isFinite(payload?.usage?.prompt_tokens) ? payload.usage.prompt_tokens : undefined,
        completionTokens: Number.isFinite(payload?.usage?.completion_tokens) ? payload.usage.completion_tokens : undefined,
        totalTokens: Number.isFinite(payload?.usage?.total_tokens) ? payload.usage.total_tokens : undefined,
      },
    };
  }
}

export class OpenRouterAiAdapter implements AiProviderAdapter {
  readonly id: AiProviderId = 'openrouter';
  constructor(private readonly service: OpenRouterService) {}
  isConfigured(): boolean { return this.service.isConfigured(); }

  async generate(request: AiGenerationRequest): Promise<AiGenerationResponse> {
    try {
      const result = await this.service.generate({
        model: request.model,
        messages: request.messages,
        max_tokens: request.maxTokens,
        temperature: request.temperature,
        abortSignal: request.abortSignal,
      });
      const content = result?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) {
        throw new AiGatewayBlockedError('OpenRouter returned an empty or unsupported response');
      }
      return {
        content,
        providerRequestId: result.id,
        usage: {
          promptTokens: result.usage?.prompt_tokens,
          completionTokens: result.usage?.completion_tokens,
          totalTokens: result.usage?.total_tokens,
        },
      };
    } catch (error) {
      if (error instanceof ProviderNetworkError) throw new AiProviderUnavailableError('OpenRouter is temporarily unavailable or rate limited');
      if (error instanceof RequestTimeoutError) throw new AiProviderUnavailableError('OpenRouter request timed out');
      throw error;
    }
  }
}

export class GoogleAIStudioAdapter implements AiProviderAdapter {
  readonly id: AiProviderId = 'google-ai-studio';
  constructor(private readonly apiKey?: string) {}
  isConfigured(): boolean { return Boolean(this.apiKey); }

  async generate(request: AiGenerationRequest): Promise<AiGenerationResponse> {
    if (!this.apiKey) throw new AiProviderUnavailableError('Google AI Studio API key is not configured');
    if (!/^gemini-[a-z0-9.-]+$/i.test(request.model)) {
      throw new AiGatewayBlockedError('Google AI Studio requires an explicitly approved Gemini model ID');
    }

    const systemText = request.messages.filter(message => message.role === 'system').map(message => message.content).join('\\n\\n');
    const contents = request.messages.filter(message => message.role !== 'system').map(message => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: message.content }],
    }));
    if (contents.length === 0) throw new AiGatewayBlockedError('Google AI Studio request contains no user or assistant content');

    let response: Response;
    try {
      response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(request.model)}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': this.apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
          contents,
          generationConfig: {
            maxOutputTokens: request.maxTokens ?? 1000,
            temperature: request.temperature ?? 0.2,
          },
        }),
        signal: timeoutSignal(request.abortSignal),
        redirect: 'error',
      });
    } catch (error) {
      if (request.abortSignal?.aborted) throw new AiGatewayBlockedError('Google AI Studio request was cancelled');
      throw new AiProviderUnavailableError(error instanceof Error && error.name === 'TimeoutError'
        ? 'Google AI Studio request timed out' : 'Google AI Studio is temporarily unavailable');
    }

    const payload = response.ok ? await readJsonBounded(response) : await response.json().catch(() => ({}));
    if (!response.ok) mapHttpFailure(response.status, 'Google AI Studio', payload);

    const parts = payload?.candidates?.[0]?.content?.parts;
    const content = Array.isArray(parts) ? parts.map((part: any) => typeof part?.text === 'string' ? part.text : '').join('') : '';
    if (!content.trim()) throw new AiGatewayBlockedError('Google AI Studio returned an empty or unsupported response');
    return {
      content,
      providerRequestId: typeof payload.responseId === 'string' ? payload.responseId : undefined,
      usage: {
        promptTokens: payload?.usageMetadata?.promptTokenCount,
        completionTokens: payload?.usageMetadata?.candidatesTokenCount,
        totalTokens: payload?.usageMetadata?.totalTokenCount,
      },
    };
  }
}
