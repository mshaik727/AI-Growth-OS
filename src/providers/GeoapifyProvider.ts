import { DiscoveryProvider, DiscoveryResult, SearchOptions, ProviderQuotaInfo } from './index';
import { getDatabase } from '../db';

export class GeoapifyProvider implements DiscoveryProvider {
  name = 'geoapify';
  private apiKey: string;
  private baseUrl = 'https://api.geoapify.com/v2';
  private quota: ProviderQuotaInfo = {
    dailyLimit: 3000,
    usedToday: 0,
    remaining: 3000,
    resetsAt: new Date(new Date().setHours(24, 0, 0, 0))
  };

  constructor(apiKey?: string) {
    this.apiKey = apiKey || '';
    this.loadQuota();
  }

  async search(query: string, options: SearchOptions = {}): Promise<DiscoveryResult[]> {
    if (!this.apiKey) {
      throw new Error(`Geoapify API key not configured`);
    }

    if (!this.isAvailable()) {
      throw new Error(`Geoapify API quota exceeded`);
    }

    const url = new URL(`${this.baseUrl}/search`);
    url.searchParams.set('text', query);
    url.searchParams.set('apiKey', this.apiKey);

    if (options.location) {
      url.searchParams.set('location', options.location);
    }

    if (options.radius) {
      url.searchParams.set('radius', options.radius.toString());
    }

    if (options.category) {
      url.searchParams.set('category', options.category);
    }

    url.searchParams.set('limit', (options.limit || 20).toString());

    const response = await fetch(url.toString());

    if (!response.ok) {
      throw new Error(`Geoapify API error: ${response.statusText}`);
    }

    const data = (await response.json()) as any;
    this.incrementUsage();

    return this.parseResults(data.features || [], options);
  }

  private parseResults(features: any[], options: SearchOptions): DiscoveryResult[] {
    return (features || []).map((feature, index) => {
      const props = feature.properties || {};
      const coords = feature.geometry?.coordinates || [];

      return {
        id: `geoapify-${props.feature_id || index}`,
        name: props.name || props.title || '',
        email: props.email || props.contact?.email,
        phone: props.phone || props.contact?.phone,
        website: props.website || props.url,
        address: props.formatted || props.formatted_street,
        latitude: coords.length > 1 ? coords[1] || 0 : (props.lat || 0),
        longitude: coords.length > 0 ? coords[0] || 0 : (props.lng || 0),
        category: options.category || props.category?.name || 'place',
        description: props.description,
        source: this.name,
        metadata: {
          datasource: props.datasource,
          updated: props.updated,
          timezone: props.timezone,
          place_id: props.place_id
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