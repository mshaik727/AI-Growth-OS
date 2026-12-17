import { getDatabase } from '../db';

export const CLOUDFLARE_BGE_M3_MODEL_ID = '@cf/baai/bge-m3';
export const CLOUDFLARE_BGE_M3_DIMENSIONS = 1024;

export interface CloudflareEmbeddingConfig {
  enabled?: boolean;
  accountId?: string;
  apiToken?: string;
  dailyCharacterBudget?: number;
}

/**
 * Direct Cloudflare Workers AI embedding client.
 * It has one fixed model, no provider routing and no paid fallback.
 * It remains disabled unless explicitly enabled with credentials.
 */
export class CloudflareEmbeddingService {
  readonly modelId = CLOUDFLARE_BGE_M3_MODEL_ID;
  private readonly enabled: boolean;
  private readonly accountId: string;
  private readonly apiToken: string;
  private readonly dailyCharacterBudget: number;
  private readonly maxBatchSize = 64;
  private readonly maxCharactersPerText = 8000;

  constructor(config: CloudflareEmbeddingConfig = {}) {
    this.enabled = config.enabled === true;
    this.accountId = config.accountId || '';
    this.apiToken = config.apiToken || '';
    this.dailyCharacterBudget = Math.max(1, Math.min(
      500_000,
      Math.floor(config.dailyCharacterBudget || 500_000)
    ));
  }

  isEnabled(): boolean {
    return this.enabled && Boolean(this.accountId) && Boolean(this.apiToken);
  }

  async embed(texts: string[]): Promise<number[][]> {
    if (!this.isEnabled()) {
      throw new Error('Cloudflare embeddings are disabled; explicit enablement and credentials are required');
    }
    if (!Array.isArray(texts) || texts.length === 0) return [];
    if (texts.length > this.maxBatchSize) {
      throw new Error(`Embedding batch exceeds the ${this.maxBatchSize}-text safety limit`);
    }
    if (texts.some(text => typeof text !== 'string' || !text.trim() || text.length > this.maxCharactersPerText)) {
      throw new Error('Embedding input must be non-empty text no longer than 8000 characters');
    }

    // This is a conservative local character budget, not a provider quota
    // guarantee. The hard application ceiling is 500,000 UTF-16 code units/day;
    // the Founder must use a dedicated Workers Free account and confirm the
    // account plan before enabling this provider. Reserve before the request.
    const characters = texts.reduce((total, text) => total + text.length, 0);
    const today = new Date().toISOString().slice(0, 10);
    const providerId = 'cloudflare-workers-ai-bge-m3';
    const reserved = getDatabase().reserveProviderUsageBudget(providerId, 'input-characters', today, characters, this.dailyCharacterBudget);
    if (!reserved) throw new Error('Cloudflare embedding application budget exhausted; no paid fallback is configured');

    const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(this.accountId)}/ai/run/${CLOUDFLARE_BGE_M3_MODEL_ID}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ text: texts, truncate_inputs: false })
    });

    if (!response.ok) {
      throw new Error(`Cloudflare embedding request failed with HTTP ${response.status}; no fallback was attempted`);
    }

    const payload = await response.json() as any;
    const vectors = payload?.result?.data;
    if (payload?.success !== true || !Array.isArray(vectors) || vectors.length !== texts.length) {
      throw new Error('Cloudflare returned an invalid embedding response');
    }

    return vectors.map((vector: unknown) => {
      if (!Array.isArray(vector) || vector.length !== CLOUDFLARE_BGE_M3_DIMENSIONS ||
        vector.some(value => typeof value !== 'number' || !Number.isFinite(value))) {
        throw new Error('Cloudflare returned an embedding with an invalid dimension or value');
      }
      return vector as number[];
    });
  }
}
