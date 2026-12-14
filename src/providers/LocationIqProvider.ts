import { DiscoveryProvider, DiscoveryResult, SearchOptions, ProviderQuotaInfo } from './index';
import { getDatabase } from '../db';

export class LocationIqProvider implements DiscoveryProvider {
  name = 'locationiq';
  private apiKey: string;
  private baseUrl = 'https://us1.locationiq.com/v1';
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
      throw new Error(`LocationIQ API key not configured`);
    }

    if (!this.isAvailable()) {
      throw new Error(`LocationIQ API quota exceeded`);
    }

    const url = new URL(`${this.baseUrl}/search`);
    url.searchParams.set('q', query);
    url.searchParams.set('key', this.apiKey);
    url.searchParams.set('format', 'json');
    url.searchParams.set('addressdetails', '1');

    if (options.location) {
      url.searchParams.set('bounded', '1');
      url.searchParams.set('viewbox', options.location);
    }

    url.searchParams.set('limit', (options.limit || 10).toString());

    const response = await fetch(url.toString());

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`LocationIQ API error: ${response.statusText} - ${errorText}`);
    }

    const data = (await response.json()) as any;
    this.incrementUsage();

    return this.parseResults(data.results || [], options);
  }

  private parseResults(results: any[], options: SearchOptions): DiscoveryResult[] {
    return (results || []).slice(0, options.limit || 10).map((item, index) => {
      const lat = item.lat || item.categories?.region ? 0 : 0;
      const lon = item.lon || 0;

      return {
        id: `locationiq-${item.place_id || index}`,
        name: item.display_name || '',
        email: item.email,
        phone: item.phones,
        website: item.place_url,
        address: item.display_name || '',
        latitude: lat || 0,
        longitude: lon || 0,
        category: options.category || item.category || 'location',
        description: item.display_name,
        source: this.name,
        metadata: {
          place_id: item.place_id,
          lat: item.lat,
          lon: item.lon,
          boundingbox: item.boundingbox
        }
      };
    });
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