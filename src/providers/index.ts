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
        const message = error instanceof Error ? error.message : 'Unknown provider error';
        console.error(`Error searching ${provider.name}:`, message);
        providerStatuses.push({ name: provider.name, status: 'failed', resultCount: 0, error: message });
      }
    }

    return { results: this.dedupeResults(results), providers: providerStatuses };
  }

  private dedupeResults(results: DiscoveryResult[]): DiscoveryResult[] {
    const seen = new Set<string>();
    return results.filter(result => {
      const key = `${result.name}-${result.address}`;
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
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