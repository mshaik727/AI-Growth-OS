import { DiscoveryProvider, DiscoveryResult, SearchOptions, ProviderQuotaInfo } from './index';
import { getDatabase } from '../db';

export class BrightDataSerpProvider implements DiscoveryProvider {
  name = 'bright-data-serp';
  private apiKey: string;
  private baseUrl = 'https://brightdata.com/api';
  private quota: ProviderQuotaInfo = {
    dailyLimit: 0,
    usedToday: 0,
    remaining: 0,
    resetsAt: new Date(new Date().setHours(24, 0, 0, 0))
  };

  constructor(apiKey?: string) {
    this.apiKey = apiKey || '';
    this.loadQuota();
  }

  async search(query: string, options: SearchOptions = {}): Promise<DiscoveryResult[]> {
    if (!this.apiKey) {
      throw new Error(`Bright Data SERP API key not configured`);
    }

    if (!this.isAvailable()) {
      throw new Error(`Bright Data SERP quota exceeded`);
    }

    const url = new URL(`${this.baseUrl}/v1/serp`);
    url.searchParams.set('query', query);
    url.searchParams.set('api_key', this.apiKey);
    url.searchParams.set('format', 'json');

    if (options.location) {
      url.searchParams.set('location', options.location);
    }

    if (options.category) {
      url.searchParams.set('category', options.category);
    }

    url.searchParams.set('geo_location', 'India');
    url.searchParams.set('device', 'desktop');

    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${this.apiKey}`
      }
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Bright Data SERP API error: ${response.statusText} - ${errorText}`);
    }

    const data = (await response.json()) as any;
    this.incrementUsage();

    return this.parseResults(data.results || [], options);
  }

  private parseResults(results: any[], options: SearchOptions): DiscoveryResult[] {
    return (results || []).slice(0, options.limit || 10).map((item, index) => ({
      id: `bright-data-serp-${item.position || index}`,
      name: item.title || '',
      email: item.email,
      phone: item.phone,
      website: item.link,
      address: item.address || '',
      latitude: item.coordinates ? item.coordinates.latitude : 0,
      longitude: item.coordinates ? item.coordinates.longitude : 0,
      category: options.category || item.category || 'search_result',
      description: item.snippet || item.content || '',
      source: this.name,
      metadata: {
        position: item.position,
        engine: item.engine,
        search_time: item.search_time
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
    return Boolean(this.apiKey) && this.quota.dailyLimit > 0 && this.quota.remaining > 0;
  }
}