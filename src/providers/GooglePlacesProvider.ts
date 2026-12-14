import { DiscoveryProvider, DiscoveryResult, SearchOptions, ProviderQuotaInfo } from './index';
import { getDatabase } from '../db';

export class GooglePlacesProvider implements DiscoveryProvider {
  name = 'google-places';
  private apiKey: string;
  private baseUrl = 'https://places.googleapis.com/v1';
  private quota: ProviderQuotaInfo = {
    dailyLimit: 1000,
    usedToday: 0,
    remaining: 1000,
    resetsAt: new Date(new Date().setHours(24, 0, 0, 0))
  };

  constructor(apiKey: string) {
    this.apiKey = apiKey;
    this.loadQuota();
  }

  async search(query: string, options: SearchOptions = {}): Promise<DiscoveryResult[]> {
    if (!this.apiKey) {
      throw new Error(`Google Places API key not configured`);
    }

    if (!this.isAvailable()) {
      throw new Error(`Google Places API quota exceeded`);
    }

    const url = new URL(`${this.baseUrl}/places:searchText`);
    url.searchParams.set('textQuery', query);
    url.searchParams.set('key', this.apiKey);

    if (options.location) {
      url.searchParams.set('location', options.location);
    }

    if (options.radius) {
      url.searchParams.set('radiusMeters', options.radius.toString());
    }

    url.searchParams.set('maxResultsCount', (options.limit || 20).toString());

    const response = await fetch(url.toString());

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Google Places API error: ${response.statusText} - ${errorText}`);
    }

    const data = (await response.json()) as any;
    this.incrementUsage();

    return this.parseResults(data.places || [], options);
  }

  private parseResults(places: any[], options: SearchOptions): DiscoveryResult[] {
    return (places || []).slice(0, options.limit || 10).map((place, index) => {
      const location = place.location || {};
      const formattedAddress = place.formattedAddress || '';

      return {
        id: `google-places-${place.placeId || index}`,
        name: place.displayName?.text || place.name || '',
        email: place.email,
        phone: place.formattedPhoneNumber,
        website: place.websiteUri,
        address: formattedAddress,
        latitude: location.latitude || 0,
        longitude: location.longitude || 0,
        category: options.category || place.type || 'point_of_interest',
        description: place.snippet,
        source: this.name,
        metadata: {
          placeId: place.placeId,
          types: place.types,
          rating: place.rating,
          userRatingTotal: place.userRatingTotal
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