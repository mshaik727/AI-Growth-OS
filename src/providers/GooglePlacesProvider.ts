import { DiscoveryProvider, DiscoveryResult, SearchOptions, ProviderQuotaInfo } from './index';
import { getDatabase } from '../db';

export class GooglePlacesProvider implements DiscoveryProvider {
  name = 'google-places';
  private apiKey: string;
  private baseUrl = 'https://places.googleapis.com/v1';
  private quota: ProviderQuotaInfo = {
    // Local throttle only. Google Places is billing-enabled pay-as-you-go by default.
    dailyLimit: 0,
    usedToday: 0,
    remaining: 0,
    resetsAt: new Date(new Date().setUTCHours(24, 0, 0, 0))
  };

  constructor(apiKey: string) {
    this.apiKey = apiKey;
    this.loadQuota();
  }

  async search(query: string, options: SearchOptions = {}): Promise<DiscoveryResult[]> {
    if (!this.apiKey) throw new Error('Google Places API key not configured');
    if (!this.isAvailable()) throw new Error('Google Places blocked: no verified non-billable quota is configured');

    const location = String(options.location || '').trim();
    const category = String(options.category || '').trim();
    const textQuery = [category, query, location].filter(Boolean).join(' ').trim();
    const pageSize = Math.min(20, Math.max(1, Number(options.limit) || 20));
    const fieldMask = [
      'places.id',
      'places.displayName',
      'places.formattedAddress',
      'places.location',
      'places.types',
      'places.nationalPhoneNumber',
      'places.internationalPhoneNumber',
      'places.websiteUri',
      'places.rating',
      'places.userRatingCount'
    ].join(',');

    const response = await fetch(`${this.baseUrl}/places:searchText`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': this.apiKey,
        'X-Goog-FieldMask': fieldMask,
      },
      body: JSON.stringify({ textQuery, pageSize }),
      signal: AbortSignal.timeout(20000),
    });

    if (!response.ok) {
      throw new Error(`Google Places Text Search failed with HTTP ${response.status}`);
    }
    const data = await response.json() as any;
    this.incrementUsage();
    return this.parseResults(Array.isArray(data?.places) ? data.places : [], options);
  }

  private parseResults(places: any[], options: SearchOptions): DiscoveryResult[] {
    return places.slice(0, options.limit || 20).map((place, index) => {
      const latitude = Number(place.location?.latitude);
      const longitude = Number(place.location?.longitude);
      const website = typeof place.websiteUri === 'string' && /^https?:\/\//i.test(place.websiteUri)
        ? place.websiteUri
        : undefined;
      return {
        id: `google-places-${place.id || index}`,
        name: String(place.displayName?.text || '').trim(),
        phone: place.internationalPhoneNumber || place.nationalPhoneNumber,
        website,
        address: place.formattedAddress,
        latitude: Number.isFinite(latitude) ? latitude : undefined,
        longitude: Number.isFinite(longitude) ? longitude : undefined,
        category: options.category || place.types?.[0] || 'business',
        source: this.name,
        metadata: {
          placeId: place.id,
          sourceUrl: place.id ? `https://www.google.com/maps/search/?api=1&query_place_id=${encodeURIComponent(String(place.id))}` : undefined,
          types: place.types || [],
          rating: place.rating,
          userRatingCount: place.userRatingCount,
          websiteStatus: website ? 'candidate_url_unverified' : 'unknown_not_checked',
          contactEvidence: {
            phone: place.internationalPhoneNumber || place.nationalPhoneNumber ? 'provider_record_candidate' : 'not_found',
            email: 'not_provided_by_places_text_search',
          },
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
    this.quota.remaining = Math.max(0, this.quota.dailyLimit - this.quota.usedToday);
    this.quota.resetsAt = new Date(new Date().setUTCHours(24, 0, 0, 0));
  }

  isAvailable(): boolean {
    // Billing-required Google Places is default-deny until a separately verified,
    // non-billable Maps Demo Key mode is implemented and approved.
    return Boolean(this.apiKey) && this.quota.dailyLimit > 0 && this.quota.remaining > 0;
  }
}
