import { DiscoveryProvider, DiscoveryResult, SearchOptions, ProviderQuotaInfo } from './index';
import { getDatabase } from '../db';

export class OpenStreetMapProvider implements DiscoveryProvider {
  name = 'openstreetmap';
  private apiKey: string;
  private baseUrl = 'https://nominatim.openstreetmap.org/search';
  private quota: ProviderQuotaInfo = {
    dailyLimit: 0,
    usedToday: 0,
    remaining: 1000,
    resetsAt: new Date(new Date().setHours(24, 0, 0, 0))
  };

  constructor(apiKey?: string) {
    this.apiKey = apiKey || '';
    this.loadQuota();
  }

  async search(query: string, options: SearchOptions = {}): Promise<DiscoveryResult[]> {
    throw new Error('Public Nominatim discovery is disabled: its usage policy prohibits systematic POI downloads and imposes strict shared service limits.');

    const url = new URL(this.baseUrl);
    const location = String(options.location || '').trim();
    const viewboxParts = location.split(',').map(value => Number(value.trim()));
    const isViewbox = viewboxParts.length === 4 && viewboxParts.every(Number.isFinite);
    url.searchParams.set('q', isViewbox || !location ? query : `${query}, ${location}`);
    url.searchParams.set('format', 'json');
    url.searchParams.set('limit', String(Math.min(50, Math.max(1, options.limit || 10))));
    url.searchParams.set('addressdetails', '1');
    url.searchParams.set('namedetails', '1');
    url.searchParams.set('extratags', '1');
    if (isViewbox) url.searchParams.set('viewbox', location);

    const response = await fetch(url.toString(), {
      headers: { 'User-Agent': 'AI-Growth-OS/1.0' }
    });
    if (!response.ok) throw new Error(`OpenStreetMap API error: ${response.status} ${response.statusText}`);

    const data = await response.json() as any[];
    this.incrementUsage();
    return this.parseResults(Array.isArray(data) ? data : [], options);
  }

  private parseResults(results: any[], options: SearchOptions): DiscoveryResult[] {
    return (results || []).slice(0, options.limit || 10).map((item, index) => {
      const latitude = Number(item.lat);
      const longitude = Number(item.lon);
      const name = String(item.name || item.namedetails?.name || item.extratags?.name || '').trim();
      const osmType = String(item.osm_type || '').trim();
      const osmId = item.osm_id;
      const sourceUrl = osmType && osmId
        ? `https://www.openstreetmap.org/${encodeURIComponent(osmType)}/${encodeURIComponent(String(osmId))}`
        : undefined;

      return {
        id: `openstreetmap-${osmId || index}`,
        name,
        email: item.extratags?.email || item.email,
        phone: item.extratags?.phone || item.phone,
        website: item.extratags?.website || item.website || item.url,
        address: String(item.display_name || '').trim() || undefined,
        latitude: Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 ? latitude : undefined,
        longitude: Number.isFinite(longitude) && longitude >= -180 && longitude <= 180 ? longitude : undefined,
        category: options.category || item.type || item.class || 'business',
        description: item.display_name || undefined,
        source: this.name,
        metadata: {
          osm_id: osmId,
          osm_type: osmType,
          type: item.type,
          class: item.class,
          namedetails: item.namedetails,
          extratags: item.extratags,
          sourceUrl,
          boundingbox: item.boundingbox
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

  isAvailable(): boolean { return false; }
}
