export interface DiscoveryProvider {
  name: string;
  search(query: string, options: SearchOptions): Promise<DiscoveryResult[]>;
  getQuotaInfo(): ProviderQuotaInfo;
  incrementUsage(): void;
  isAvailable(): boolean;
}

export interface SearchOptions {
  location?: string;
  category?: string;
  radius?: number;
  limit?: number;
  language?: string;
}

export interface DiscoveryResult {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  website?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  category: string;
  description?: string;
  source: string;
  metadata: Record<string, unknown>;
}

export interface ProviderQuotaInfo {
  dailyLimit: number;
  usedToday: number;
  remaining: number;
  resetsAt: Date;
}

function sanitizeProviderError(error: unknown): string {
  const raw = error instanceof Error ? error.message : 'Unknown provider error';
  return raw
    .replace(/(\\bBearer\\s+)[A-Za-z0-9._~+\\/-]+=*/gi, '$1[REDACTED]')
    .replace(/([?&](?:key|api_key|apikey|token|access_token|authorization)=)[^&\\s]+/gi, '$1[REDACTED]')
    .replace(/((?:api[_ -]?key|access[_ -]?token|authorization)\\s*[:=]\\s*)[^\\s,;]+/gi, '$1[REDACTED]')
    .slice(0, 300);
}

export class ProviderRegistry {
  private providers: DiscoveryProvider[] = [];
  private config: Record<string, any> = {};

  constructor(config: Record<string, any> = {}) {
    this.config = config;
  }

  register(provider: DiscoveryProvider): void {
    this.providers.push(provider);
  }

  getAllProviders(): DiscoveryProvider[] {
    return [...this.providers];
  }

  getProviders(allowedProviderNames?: string[]): DiscoveryProvider[] {
    const allowed = allowedProviderNames ? new Set(allowedProviderNames.map(name => name.toLowerCase())) : null;
    return this.providers.filter(provider =>
      provider.isAvailable() && (!allowed || allowed.has(provider.name.toLowerCase()))
    );
  }

  async searchAll(query: string, options: SearchOptions = {}, allowedProviderNames?: string[]): Promise<DiscoveryResult[]> {
    const detailed = await this.searchAllDetailed(query, options, allowedProviderNames);
    return detailed.results;
  }

  async searchAllDetailed(
    query: string,
    options: SearchOptions = {},
    allowedProviderNames?: string[]
  ): Promise<{ results: DiscoveryResult[]; providers: Array<{ name: string; status: 'succeeded' | 'no_results' | 'failed' | 'unavailable' | 'blocked'; resultCount: number; error?: string }> }> {
    const results: DiscoveryResult[] = [];
    const allowed = allowedProviderNames ? new Set(allowedProviderNames.map(name => name.toLowerCase())) : null;
    const providers = this.providers;
    const providerStatuses: Array<{ name: string; status: 'succeeded' | 'no_results' | 'failed' | 'unavailable' | 'blocked'; resultCount: number; error?: string }> = [];

    for (const provider of providers) {
      if (allowed && !allowed.has(provider.name.toLowerCase())) {
        providerStatuses.push({ name: provider.name, status: 'blocked', resultCount: 0 });
        continue;
      }
      if (!provider.isAvailable()) {
        providerStatuses.push({ name: provider.name, status: 'unavailable', resultCount: 0 });
        continue;
      }
      try {
        const providerResults = await provider.search(query, options);
        const safeResults = Array.isArray(providerResults) ? providerResults.filter(result => Boolean(result?.name?.trim())) : [];
        results.push(...safeResults);
        providerStatuses.push({ name: provider.name, status: safeResults.length ? 'succeeded' : 'no_results', resultCount: safeResults.length });
      } catch (error) {
        const message = sanitizeProviderError(error);
        console.error(`Error searching ${provider.name}:`, message);
        providerStatuses.push({ name: provider.name, status: 'failed', resultCount: 0, error: message });
      }
    }

    return { results: this.dedupeResults(results), providers: providerStatuses };
  }

  private dedupeResults(results: DiscoveryResult[]): DiscoveryResult[] {
    const seen = new Set<string>();
    return results.filter(result => {
      const normalizedName = String(result.name ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const normalizedAddress = String(result.address ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const keys: string[] = [];

      // Provider-native identifiers are strongest, but remain scoped to their source.
      if (result.id && result.source) {
        keys.push(`provider-id:${String(result.source).toLowerCase()}|${String(result.id)}`);
      }

      // Cross-provider merge only when both business name and full address match.
      if (normalizedName && normalizedAddress) {
        keys.push(`name-address:${normalizedName}|${normalizedAddress}`);
      } else if (
        normalizedName &&
        typeof result.latitude === 'number' &&
        Number.isFinite(result.latitude) &&
        typeof result.longitude === 'number' &&
        Number.isFinite(result.longitude)
      ) {
        // Coordinates are a fallback only when the address is absent.
        keys.push(`name-coordinates:${normalizedName}|${result.latitude.toFixed(5)}|${result.longitude.toFixed(5)}`);
      }

      // Never deduplicate by name alone: multiple branches can share a name.
      if (keys.some(key => seen.has(key))) return false;
      for (const key of keys) seen.add(key);
      return true;
    });
  }

  getQuotaInfo(): ProviderQuotaInfo[] {
    return this.providers.map(p => ({
      name: p.name,
      ...p.getQuotaInfo()
    }));
  }
}