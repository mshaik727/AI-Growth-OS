import { DiscoveryProvider, DiscoveryResult, SearchOptions, ProviderQuotaInfo } from './index';
import { getDatabase } from '../db';

/**
 * Geoapify Places adapter.
 *
 * The official Places API is category + spatial-filter based. A city is first
 * geocoded to a Geoapify place_id, then Places API is queried inside that
 * boundary. We deliberately cap results at 20 per request so local quota
 * accounting remains conservative and predictable (one Places credit per
 * 20 returned places, plus one geocoding request).
 */
export class GeoapifyProvider implements DiscoveryProvider {
  name = 'geoapify';
  private apiKey: string;
  private baseUrl = 'https://api.geoapify.com';
  private readonly dailyLimit = 3000;
  private readonly now: () => Date;
  private quotaDate: string;
  private quota: ProviderQuotaInfo = {
    dailyLimit: 3000,
    usedToday: 0,
    remaining: 3000,
    resetsAt: new Date(new Date().setHours(24, 0, 0, 0))
  };

  constructor(apiKey?: string, now: () => Date = () => new Date()) {
    this.apiKey = apiKey || '';
    this.now = now;
    this.quotaDate = this.currentUtcDate();
    this.loadQuota();
  }

  private currentUtcDate(): string {
    return this.now().toISOString().slice(0, 10);
  }

  private nextUtcReset(date: string): Date {
    const reset = new Date(date + 'T00:00:00.000Z');
    reset.setUTCDate(reset.getUTCDate() + 1);
    return reset;
  }

  /** Refresh the in-memory view when the UTC daily quota window rolls over. */
  private refreshQuota(): void {
    if (this.currentUtcDate() !== this.quotaDate) this.loadQuota();
  }

  async search(query: string, options: SearchOptions = {}): Promise<DiscoveryResult[]> {
    if (!this.apiKey) throw new Error('Geoapify API key not configured');
    if (!options.location?.trim()) throw new Error('Geoapify Places search requires a location');
    if (!this.isAvailable()) throw new Error('Geoapify local credit budget exhausted');

    const category = this.resolveCategory(query, options.category);
    const targetLimit = Math.min(2500, Math.max(1, Math.floor(options.limit || 20)));
    const firstPageLimit = Math.min(500, targetLimit);
    const firstPageCredits = Math.ceil(firstPageLimit / 20);
    if (this.quota.remaining < 1 + firstPageCredits) {
      throw new Error('Geoapify local credit budget cannot cover the first page');
    }

    const geocodeUrl = new URL(this.baseUrl + '/v1/geocode/search');
    geocodeUrl.searchParams.set('text', options.location.trim());
    geocodeUrl.searchParams.set('format', 'json');
    geocodeUrl.searchParams.set('limit', '1');
    geocodeUrl.searchParams.set('apiKey', this.apiKey);
    if (options.language) geocodeUrl.searchParams.set('lang', options.language);

    this.incrementUsage('geocoding', 1);
    const geocodeResponse = await fetch(geocodeUrl.toString());
    if (!geocodeResponse.ok) throw new Error('Geoapify geocoding error: HTTP ' + geocodeResponse.status);
    const geocodeData = await geocodeResponse.json() as any;
    const place = Array.isArray(geocodeData.results) ? geocodeData.results[0] : undefined;
    if (!place?.place_id) throw new Error('Geoapify could not resolve the requested search location');

    const startOffset = Math.max(0, Math.floor(options.offset || 0));
    const results: DiscoveryResult[] = [];
    let pageOffset = startOffset;
    let pages = 0;
    let stoppedByCreditBudget = false;
    let providerExhausted = false;
    let stoppedForInvalidRecords = false;

    while (results.length < targetLimit) {
      const pageLimit = Math.min(500, targetLimit - results.length);
      const reservedCredits = Math.ceil(pageLimit / 20);
      if (this.quota.remaining < reservedCredits) {
        if (results.length === 0) throw new Error('Geoapify local credit budget exhausted before Places lookup');
        stoppedByCreditBudget = true;
        break;
      }

      const placesUrl = new URL(this.baseUrl + '/v2/places');
      placesUrl.searchParams.set('categories', category);
      placesUrl.searchParams.set('filter', 'place:' + place.place_id);
      placesUrl.searchParams.set('limit', String(pageLimit));
      placesUrl.searchParams.set('offset', String(pageOffset));
      placesUrl.searchParams.set('apiKey', this.apiKey);
      if (options.language) placesUrl.searchParams.set('lang', options.language);

      // Reserve against the maximum page size before sending; over-counting is intentional.
      this.incrementUsage('places', reservedCredits);
      const placesResponse = await fetch(placesUrl.toString());
      if (!placesResponse.ok) throw new Error('Geoapify Places API error: HTTP ' + placesResponse.status);
      const placesData = await placesResponse.json() as any;
      const features = Array.isArray(placesData.features) ? placesData.features : [];
      const parsed = this.parseResults(features, category);
      pages++;
      if (parsed.length === 0) {
        providerExhausted = features.length < pageLimit || features.length === 0;
        stoppedForInvalidRecords = !providerExhausted;
        break;
      }

      results.push(...parsed);
      pageOffset += features.length;
      if (features.length < pageLimit || features.length === 0) {
        providerExhausted = true;
        break;
      }
      if (results.length < targetLimit) {
        // Stay below Geoapify Free plan's published 5 requests/second ceiling.
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }

    const returnedCount = Math.min(results.length, targetLimit);
    const complete = returnedCount >= targetLimit || providerExhausted;
    const stopReason = returnedCount >= targetLimit
      ? 'requested_limit_reached'
      : stoppedByCreditBudget
        ? 'local_credit_budget'
        : providerExhausted
          ? 'provider_results_exhausted'
          : stoppedForInvalidRecords
            ? 'no_valid_business_names'
            : 'unknown';
    return results.slice(0, targetLimit).map(result => ({
      ...result,
      metadata: {
        ...result.metadata,
        searchPagination: {
          requestedLimit: targetLimit,
          returnedCount,
          pages,
          complete,
          stopReason
        }
      }
    }));
  }

  private resolveCategory(query: string, requestedCategory?: string): string {
    const value = (requestedCategory || '') + ' ' + (query || '');
    const normalized = value.toLowerCase().replace(/[_-]+/g, ' ');
    const mappings: Array<[RegExp, string]> = [
      [/\b(dentist|dentists|dental|dental clinic|dental clinics)\b/, 'healthcare.dentist'],
      [/\b(pharmacy|pharmacies|chemist|chemists)\b/, 'healthcare.pharmacy'],
      [/\b(hospital|hospitals)\b/, 'healthcare.hospital'],
      [/\b(clinic|clinics|medical clinic|medical clinics)\b/, 'healthcare.clinic_or_praxis'],
      [/\b(doctor|doctors|physician|physicians)\b/, 'healthcare.clinic_or_praxis'],
      [/\b(restaurant|restaurants)\b/, 'catering.restaurant'],
      [/\b(cafe|cafes|coffee shop|coffee shops)\b/, 'catering.cafe'],
      [/\b(hotel|hotels)\b/, 'accommodation.hotel'],
      [/\b(school|schools)\b/, 'education.school'],
      [/\b(accountant|accountants|accounting firm|accounting firms)\b/, 'office.accountant'],
      [/\b(lawyer|lawyers|law firm|law firms|attorney|attorneys)\b/, 'office.lawyer'],
      [/\b(real estate agent|real estate agents|realtor|realtors)\b/, 'office.estate_agent'],
      [/\b(salon|beauty salon|hair salon|hair salons)\b/, 'service.beauty.hairdresser'],
      [/\b(veterinary|vet|vets|veterinarian|veterinarians)\b/, 'pet.veterinary'],
      [/\b(auto repair|car repair|mechanic|mechanics)\b/, 'service.vehicle.repair']
    ];
    for (const [pattern, category] of mappings) {
      if (pattern.test(normalized)) return category;
    }

    const explicit = requestedCategory?.trim().toLowerCase();
    if (explicit && /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)*$/.test(explicit)) {
      return explicit;
    }
    throw new Error('Unsupported Geoapify business category. Provide a supported category such as dentist, clinic, restaurant or hotel.');
  }

  private parseResults(features: any[], category: string): DiscoveryResult[] {
    return features.map((feature, index) => {
      const props = feature?.properties || {};
      const coords = feature?.geometry?.coordinates || [];
      const latitude = typeof props.lat === 'number' ? props.lat : coords[1];
      const longitude = typeof props.lon === 'number' ? props.lon : coords[0];
      const categories = Array.isArray(props.categories) ? props.categories : [];

      return {
        id: `geoapify-${props.place_id || props.datasource?.raw?.osm_id || index}`,
        name: props.name || props.datasource?.raw?.name || '',
        email: props.email || props.contact?.email,
        phone: props.phone || props.contact?.phone,
        website: props.website || props.url,
        address: props.formatted || [props.address_line1, props.address_line2].filter(Boolean).join(', '),
        latitude: typeof latitude === 'number' ? latitude : undefined,
        longitude: typeof longitude === 'number' ? longitude : undefined,
        category: categories[0] || category,
        description: props.description,
        source: this.name,
        metadata: {
          datasource: props.datasource,
          dataSourceAttribution: props.datasource?.attribution,
          dataSourceLicense: props.datasource?.license,
          providerAttribution: { label: 'Powered by Geoapify', url: 'https://www.geoapify.com/' },
          categories,
          place_id: props.place_id,
          rank: props.rank
        }
      };
    }).filter(result => result.name.trim().length > 0);
  }

  getQuotaInfo(): ProviderQuotaInfo {
    this.refreshQuota();
    return { ...this.quota, resetsAt: new Date(this.quota.resetsAt) };
  }

  incrementUsage(endpoint = 'search', credits = 1): void {
    this.refreshQuota();
    const amount = Math.max(1, Math.floor(credits));
    const today = this.currentUtcDate();
    const reserved = getDatabase().reserveProviderUsageBudget(this.name, endpoint, today, amount, this.dailyLimit);
    if (!reserved) throw new Error('Geoapify local credit budget exhausted; no paid fallback is configured');
    this.quota.usedToday += amount;
    this.quota.remaining = Math.max(0, this.dailyLimit - this.quota.usedToday);
  }

  private loadQuota(): void {
    const today = this.currentUtcDate();
    this.quotaDate = today;
    const usage = getDatabase().getProviderUsage(this.name, today);
    this.quota.usedToday = usage;
    this.quota.remaining = Math.max(0, this.dailyLimit - usage);
    this.quota.resetsAt = this.nextUtcReset(today);
  }

  isAvailable(): boolean {
    this.refreshQuota();
    // Each search needs one geocoding request and one Places request.
    return Boolean(this.apiKey) && this.quota.remaining >= 2;
  }
}
