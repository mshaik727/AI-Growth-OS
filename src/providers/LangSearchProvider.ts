import { DiscoveryProvider, DiscoveryResult, SearchOptions, ProviderQuotaInfo } from './index';
import { getDatabase } from '../db';

export class LangSearchProvider implements DiscoveryProvider {
  name = 'langsearch';
  private apiKey: string;
  private baseUrl = 'https://api.langsearch.com';
  private quota: ProviderQuotaInfo = {
    dailyLimit: 1000,
    usedToday: 0,
    remaining: 1000,
    resetsAt: new Date(new Date().setHours(24, 0, 0, 0))
  };

  constructor(apiKey?: string) {
    this.apiKey = apiKey || '';
    this.loadQuota();
  }

  async search(query: string, options: SearchOptions = {}): Promise<DiscoveryResult[]> {
    if (!this.apiKey) {
      throw new Error(`LangSearch API key not configured`);
    }

    if (!this.isAvailable()) {
      throw new Error(`LangSearch quota exceeded`);
    }

    const url = new URL(`${this.baseUrl}/v1/search`);
    url.searchParams.set('query', query);
    url.searchParams.set('key', this.apiKey);
    url.searchParams.set('location', options.location || 'Bengaluru, India');
    url.searchParams.set('limit', (options.limit || 10).toString());
    url.searchParams.set('language', options.language || 'en');

    const response = await fetch(url.toString());

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`LangSearch API error: ${response.statusText} - ${errorText}`);
    }

    const data = (await response.json()) as any;
    this.incrementUsage();

    return this.parseResults(data.results || [], options);
  }

  private parseResults(results: any[], options: SearchOptions): DiscoveryResult[] {
    return (results || []).slice(0, options.limit || 10).map((item, index) => ({
      id: `langsearch-${item.id || index}`,
      name: item.name || item.title || '',
      email: item.email,
      phone: item.phone,
      website: item.url,
      address: item.address || '',
      latitude: item.coordinates ? item.coordinates.latitude : 0,
      longitude: item.coordinates ? item.coordinates.longitude : 0,
      category: options.category || item.category || 'language_service',
      description: item.snippet || item.content || '',
      source: this.name,
      metadata: {
        lang: item.lang,
        relevance: item.relevance,
        source_type: item.source_type
      }
    }));
  }

  getQuotaInfo(): ProviderQuotaInfo {
    return { ...this.quota };
  }

  incrementUsage(): void {
    this.quota.usedToday++;
    this.quota.remaining--;
    this.saveQuota();
    getDatabase().incrementProviderUsage(this.name, 'search');
  }

  private loadQuota(): void {
    const today = new Date().toISOString().split('T')[0];
    const usage = getDatabase().getProviderUsage(this.name, today);
    this.quota.usedToday = usage;
    this.quota.remaining = this.quota.dailyLimit - usage;
    this.quota.resetsAt = new Date(new Date().setHours(24, 0, 0, 0));
  }

  private saveQuota(): void {
    // Quota persisted via database
  }

  isAvailable(): boolean {
    return this.quota.remaining > 0;
  }
}