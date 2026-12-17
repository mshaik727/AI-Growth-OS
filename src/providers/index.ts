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
  offset?: number;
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

  getProviders(): DiscoveryProvider[] {
    return this.providers.filter(p => p.isAvailable());
  }

  async searchAll(query: string, options: SearchOptions = {}): Promise<DiscoveryResult[]> {
    const results: DiscoveryResult[] = [];
    const providers = this.getProviders();

    for (const provider of providers) {
      try {
        const providerResults = await provider.search(query, options);
        results.push(...providerResults);
      } catch (error) {
        console.error(`Error searching ${provider.name}:`, error);
      }
    }

    return this.dedupeResults(results);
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