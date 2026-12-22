import { DiscoveryProvider, DiscoveryResult, SearchOptions, ProviderQuotaInfo } from './index';
import { getDatabase } from '../db';

export class SerpApiProvider implements DiscoveryProvider {
  name = 'serpapi';
  private apiKey: string;
  private baseUrl = 'https://serpapi.com/search';
  private quota: ProviderQuotaInfo = {
    // Free plan is monthly; no monthly account-wide hard-stop is implemented yet.
    // Keep unavailable rather than substituting a fake daily quota.
    dailyLimit: 0,
    usedToday: 0,
    remaining: 0,
    resetsAt: new Date(new Date().setUTCHours(24, 0, 0, 0))
  };

  constructor(apiKey?: string) {
    this.apiKey = apiKey || '';
    this.loadQuota();
  }

  async search(query: string, options: SearchOptions = {}): Promise<DiscoveryResult[]> {
    if (!this.apiKey) throw new Error('SerpApi API key not configured');
    if (!this.isAvailable()) throw new Error('SerpApi blocked: monthly free-tier hard-stop is not implemented');

    const url = new URL(this.baseUrl);
    const location = String(options.location || '').trim();
    const category = String(options.category || '').trim();
    url.searchParams.set('engine', 'google_maps');
    url.searchParams.set('type', 'search');
    url.searchParams.set('q', [category, query, location].filter(Boolean).join(' '));
    url.searchParams.set('api_key', this.apiKey);
    url.searchParams.set('hl', options.language || 'en');
    url.searchParams.set('start', '0');

    const response = await fetch(url.toString(), { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`SerpApi Google Maps search failed with HTTP ${response.status}`);
    const data = await response.json() as any;
    this.incrementUsage();
    return this.parseResults(Array.isArray(data?.local_results) ? data.local_results : [], options);
  }

  private parseResults(results: any[], options: SearchOptions): DiscoveryResult[] {
    return results.slice(0, options.limit || 10).map((item, index) => {
      const latitude = Number(item.gps_coordinates?.latitude);
      const longitude = Number(item.gps_coordinates?.longitude);
      const website = typeof item.website === 'string' && /^https?:\/\//i.test(item.website) ? item.website : undefined;
      return {
        id: `serpapi-${item.place_id || item.data_id || index}`,
        name: String(item.title || '').trim(),
        phone: item.phone,
        website,
        address: item.address,
        latitude: Number.isFinite(latitude) ? latitude : undefined,
        longitude: Number.isFinite(longitude) ? longitude : undefined,
        category: options.category || item.type || item.types?.[0] || 'business',
        description: item.description,
        source: this.name,
        metadata: {
          placeId: item.place_id,
          dataId: item.data_id,
          dataCid: item.data_cid,
          types: item.types || [],
          rating: item.rating,
          reviews: item.reviews,
          websiteStatus: website ? 'candidate_url_unverified' : 'unknown_not_checked',
          contactEvidence: {
            phone: item.phone ? 'provider_record_candidate' : 'not_found',
            email: 'not_provided_by_google_maps_results',
          },
          sourceUrl: item.link,
        },
      };
    }).filter(result => Boolean(result.name));
  }

  getQuotaInfo(): ProviderQuotaInfo { return { ...this.quota }; }

  incrementUsage(): void {
    this.quota.usedToday++;
    getDatabase().incrementProviderUsage(this.name, 'search_attempt');
  }

  private loadQuota(): void {
    const today = new Date().toISOString().split('T')[0];
    this.quota.usedToday = getDatabase().getProviderUsage(this.name, today);
    this.quota.remaining = 0;
    this.quota.resetsAt = new Date(new Date().setUTCHours(24, 0, 0, 0));
  }

  isAvailable(): boolean {
    return Boolean(this.apiKey) && this.quota.dailyLimit > 0 && this.quota.remaining > 0;
  }
}
