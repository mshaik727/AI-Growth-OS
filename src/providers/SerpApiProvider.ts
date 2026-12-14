import { DiscoveryProvider, DiscoveryResult, SearchOptions, ProviderQuotaInfo } from './index';
import { getDatabase } from '../db';

export class SerpApiProvider implements DiscoveryProvider {
  name = 'serpapi';
  private apiKey: string;
  private baseUrl = 'https://serpapi.com';
  private quota: ProviderQuotaInfo = {
    dailyLimit: 250,
    usedToday: 0,
    remaining: 250,
    resetsAt: new Date(new Date().setHours(24, 0, 0, 0))
  };

  constructor(apiKey?: string) {
    this.apiKey = apiKey || '';
    this.loadQuota();
  }

  async search(query: string, options: SearchOptions = {}): Promise<DiscoveryResult[]> {
    if (!this.apiKey) {
      throw new Error(`SerpApi API key not configured`);
    }

    if (!this.isAvailable()) {
      throw new Error(`SerpApi quota exceeded`);
    }

    const url = new URL(`${this.baseUrl}/search`);
    url.searchParams.set('engine', 'google_places');
    url.searchParams.set('q', query);
    url.searchParams.set('api_key', this.apiKey);

    if (options.location) {
      url.searchParams.set('location', options.location);
    }

    if (options.category) {
      url.searchParams.set('q', `${options.category} ${query}`);
    }

    const response = await fetch(url.toString());

    if (!response.ok) {
      throw new Error(`SerpApi error: ${response.statusText}`);
    }

    const data = (await response.json()) as any;
    this.incrementUsage();

    return this.parseResults(data.places || data.local_results || [], options);
  }

  private parseResults(results: any[], options: SearchOptions): DiscoveryResult[] {
    return (results || []).slice(0, options.limit || 10).map((item, index) => ({
      id: `serpapi-${item.place_id || index}`,
      name: item.name || item.title || '',
      email: item.email,
      phone: item.phone,
      website: item.website,
      address: item.formatted_address || item.address,
      latitude: item.geo_coordinates?.latitude || item.latitude,
      longitude: item.geo_coordinates?.longitude || item.longitude,
      category: options.category || item.type || item.category,
      description: item.description || item.snippet,
      source: this.name,
      metadata: {
        place_id: item.place_id,
        rating: item.rating,
        reviews: item.reviews_count,
        price: item.price,
        hours: item.hours,
        rich_fields: item.rich_fields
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