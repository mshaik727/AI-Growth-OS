import { DiscoveryProvider, DiscoveryResult, SearchOptions, ProviderQuotaInfo } from './index';
import { getDatabase } from '../db';

export class LocationIqProvider implements DiscoveryProvider {
  name = 'locationiq';
  private apiKey: string;
  private baseUrl = 'https://us1.locationiq.com/v1';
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
    if (!this.apiKey) throw new Error('LocationIQ API key not configured');
    if (!this.isAvailable()) throw new Error('LocationIQ API quota exceeded');

    const url = new URL(`${this.baseUrl}/search`);
    const location = String(options.location || '').trim();
    const viewboxParts = location.split(',').map(value => Number(value.trim()));
    const isViewbox = viewboxParts.length === 4 && viewboxParts.every(Number.isFinite);
    url.searchParams.set('q', isViewbox || !location ? query : `${query}, ${location}`);
    url.searchParams.set('key', this.apiKey);
    url.searchParams.set('format', 'json');
    url.searchParams.set('addressdetails', '1');
    url.searchParams.set('namedetails', '1');
    url.searchParams.set('extratags', '1');
    if (isViewbox) {
      url.searchParams.set('bounded', '1');
      url.searchParams.set('viewbox', location);
    }
    url.searchParams.set('limit', String(Math.min(50, Math.max(1, options.limit || 10))));

    const response = await fetch(url.toString());
    if (!response.ok) {
      throw new Error(`LocationIQ API request failed with HTTP ${response.status}`);
    }

    const data = await response.json() as any;
    this.incrementUsage();
    const results = Array.isArray(data) ? data : (data?.results ?? data?.data ?? []);
    return this.parseResults(Array.isArray(results) ? results : [], options);
  }

  private parseResults(results: any[], options: SearchOptions): DiscoveryResult[] {
    return (results || []).slice(0, options.limit || 10).map((item, index) => {
      const latitude = Number.parseFloat(String(item.lat ?? ''));
      const longitude = Number.parseFloat(String(item.lon ?? ''));
      const name = String(item.name || item.namedetails?.name || item.extratags?.name || '').trim();

      return {
        id: `locationiq-${item.place_id || index}`,
        name,
        email: item.email || item.extratags?.email,
        phone: item.phone || item.phones || item.extratags?.phone,
        website: item.website || item.extratags?.website,
        address: String(item.display_name || '').trim() || undefined,
        latitude: Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 ? latitude : undefined,
        longitude: Number.isFinite(longitude) && longitude >= -180 && longitude <= 180 ? longitude : undefined,
        category: options.category || item.type || item.category || 'business',
        description: item.display_name || undefined,
        source: this.name,
        metadata: {
          place_id: item.place_id,
          osm_id: item.osm_id,
          osm_type: item.osm_type,
          lat: item.lat,
          lon: item.lon,
          namedetails: item.namedetails,
          extratags: item.extratags,
          boundingbox: item.boundingbox,
          sourceUrl: item.osm_type && item.osm_id
            ? `https://www.openstreetmap.org/${encodeURIComponent(String(item.osm_type))}/${encodeURIComponent(String(item.osm_id))}`
            : undefined,
          websiteStatus: item.website || item.extratags?.website ? 'candidate_url_unverified' : 'unknown_not_checked',
          contactEvidence: {
            email: item.email || item.extratags?.email ? 'provider_record_candidate' : 'not_found',
            phone: item.phone || item.phones || item.extratags?.phone ? 'provider_record_candidate' : 'not_found',
          }
        }
      };
    });
  }

  getQuotaInfo(): ProviderQuotaInfo { return { ...this.quota }; }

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
    // Quota persisted via database.
  }

  isAvailable(): boolean {
    return Boolean(this.apiKey) && this.quota.dailyLimit > 0 && this.quota.remaining > 0;
  }
}
