import { DiscoveryProvider, DiscoveryResult, SearchOptions, ProviderQuotaInfo } from './index';
import { getDatabase } from '../db';

export class OpenStreetMapProvider implements DiscoveryProvider {
  name = 'openstreetmap';
  private apiKey: string;
  private baseUrl = 'https://nominatim.openstreetmap.org/search';
  private quota: ProviderQuotaInfo = {
    dailyLimit: 1000,
    usedToday: 0,
    remaining: 1000,
    resetsAt: new Date(new Date().setHours(24, 0, 0, 0))
  };

  constructor(apiKey?: string) {
    // OpenStreetMap Nominatim doesn't require an API key for basic use
    this.apiKey = apiKey || '';
    this.loadQuota();
  }

  async search(query: string, options: SearchOptions = {}): Promise<DiscoveryResult[]> {
    if (!this.isAvailable()) {
      throw new Error(`OpenStreetMap quota exceeded`);
    }

    const url = new URL(this.baseUrl);
    url.searchParams.set('q', query);
    url.searchParams.set('format', 'json');
    url.searchParams.set('limit', (options.limit || 10).toString());

    if (options.location) {
      url.searchParams.set('viewbox', options.location);
    }

    url.searchParams.set('addressdetails', '1');

    const response = await fetch(url.toString(), {
      headers: {
        'User-Agent': 'AI-Growth-OS/1.0'
      }
    });

    if (!response.ok) {
      throw new Error(`OpenStreetMap API error: ${response.statusText}`);
    }

    const data = (await response.json()) as any[];
    this.incrementUsage();

    return this.parseResults(data, options);
  }

  private parseResults(results: any[], options: SearchOptions): DiscoveryResult[] {
    return (results || []).slice(0, options.limit || 10).map((item, index) => {
      const lat = parseFloat(item.lat);
      const lon = parseFloat(item.lon);
      const displayName = item.display_name || '';
      const addressParts = displayName.split(', ');

      return {
        id: `openstreetmap-${item.osm_id || index}`,
        name: addressParts[0] || '',
        email: item.email,
        phone: item.phone,
        website: item.url,
        address: displayName,
        latitude: lat || 0,
        longitude: lon || 0,
        category: options.category || 'amenity',
        description: item.display_name,
        source: this.name,
        metadata: {
          osm_id: item.osm_id,
          type: item.type,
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