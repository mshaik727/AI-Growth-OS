import { DiscoveryProvider, DiscoveryResult, SearchOptions, ProviderQuotaInfo } from './index';
import { getDatabase } from '../db';

const CATEGORY_MAP: Record<string, string> = {
  'dentist': 'healthcare.dentist',
  'dentists': 'healthcare.dentist',
  'dental clinic': 'healthcare.dentist',
  'dental clinics': 'healthcare.dentist',
  'doctor': 'healthcare.clinic_or_praxis',
  'doctors': 'healthcare.clinic_or_praxis',
  'clinic': 'healthcare.clinic_or_praxis',
  'clinics': 'healthcare.clinic_or_praxis',
  'hospital': 'healthcare.hospital',
  'hospitals': 'healthcare.hospital',
  'lawyer': 'office.lawyer',
  'lawyers': 'office.lawyer',
  'law firm': 'office.lawyer',
  'accountant': 'office.accountant',
  'accountants': 'office.accountant',
  'accounting firm': 'office.accountant',
  'software company': 'office.it',
  'it company': 'office.it',
  'consulting firm': 'office.consulting',
  'consultancy': 'office.consulting',
  'architect': 'office.architect',
  'architecture firm': 'office.architect',
  'real estate agency': 'office.estate_agent',
  'real estate agencies': 'office.estate_agent',
  'marketing agency': 'office.advertising_agency',
  'marketing agencies': 'office.advertising_agency',
  'advertising agency': 'office.advertising_agency',
  'school': 'education.school',
  'schools': 'education.school',
  'university': 'education.university',
  'universities': 'education.university',
  'hotel': 'accommodation.hotel',
  'hotels': 'accommodation.hotel',
  'restaurant': 'catering.restaurant',
  'restaurants': 'catering.restaurant',
  'cafe': 'catering.cafe',
  'cafes': 'catering.cafe',
  'gym': 'sport.fitness',
  'gyms': 'sport.fitness',
  'fitness center': 'sport.fitness',
  'car repair': 'service.vehicle.repair',
  'auto repair': 'service.vehicle.repair',
  'cleaning service': 'service.cleaning',
  'cleaning services': 'service.cleaning',
};

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
}

function validCoordinate(value: unknown, min: number, max: number): number | undefined {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : undefined;
}

function safeHttpUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

export class GeoapifyProvider implements DiscoveryProvider {
  name = 'geoapify';
  private apiKey: string;
  private baseUrl = 'https://api.geoapify.com';
  private quota: ProviderQuotaInfo = {
    // Disabled until exact account eligibility, no-card terms, quota reset,
    // overage behavior and a provider-side no-charge hard stop are verified.
    // This is a local counter, never proof of provider credits or billing safety.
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
    if (!this.apiKey) throw new Error('Geoapify API key not configured');
    if (!this.isAvailable()) throw new Error('Geoapify local safety throttle reached');
    const location = String(options.location || '').trim();
    if (!location) throw new Error('Geoapify Places search requires a city or location');

    const categoryInput = normalize(String(options.category || query));
    const category = CATEGORY_MAP[categoryInput] ||
      ( /^[a-z0-9_]+(?:\.[a-z0-9_]+)*$/i.test(categoryInput) ? categoryInput : 'office' );

    // Reserve a local test/configured throttle slot before outbound calls.
    // The counter is NOT an authoritative provider quota or billing hard stop.
    // Production remains blocked until the separate zero-cost allowlist is approved.
    this.incrementUsage();

    // Geoapify Places requires a spatial filter or bias. Resolve the requested
    // city first, then constrain the Places request to a circle around its centre.
    const geocodeUrl = new URL('/v1/geocode/search', this.baseUrl);
    geocodeUrl.searchParams.set('text', location);
    geocodeUrl.searchParams.set('format', 'json');
    geocodeUrl.searchParams.set('limit', '1');
    // Geoapify Forward Geocoding documents API-key query authentication.
    // This URL is never returned to clients or written to application logs.
    geocodeUrl.searchParams.set('apiKey', this.apiKey);
    const geocodeResponse = await fetch(geocodeUrl.toString(), {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
    if (!geocodeResponse.ok) {
      throw new Error(`Geoapify geocoding failed with HTTP ${geocodeResponse.status}`);
    }
    const geocodeData = await geocodeResponse.json() as any;
    const locationResult = Array.isArray(geocodeData?.results) ? geocodeData.results[0] : undefined;
    const latitude = validCoordinate(locationResult?.lat, -90, 90);
    const longitude = validCoordinate(locationResult?.lon, -180, 180);
    if (latitude === undefined || longitude === undefined) {
      throw new Error('Geoapify could not resolve the requested city to coordinates');
    }

    const radius = Math.max(1000, Math.min(50000, Number(options.radius) || 20000));
    const placesUrl = new URL('/v2/places', this.baseUrl);
    // Geoapify documents x-api-key authentication for POST requests. Keep the
    // credential out of the URL and send the structured circle filter in JSON.
    const placesResponse = await fetch(placesUrl.toString(), {
      method: 'POST',
      headers: {
        'Accept': 'application/geo+json, application/json',
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
      },
      body: JSON.stringify({
        categories: [category],
        filter: { type: 'circle', lon: longitude, lat: latitude, radius },
        limit: Math.min(100, Math.max(1, Number(options.limit) || 20)),
        lang: options.language || 'en',
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!placesResponse.ok) {
      throw new Error(`Geoapify Places search failed with HTTP ${placesResponse.status}`);
    }

    const data = await placesResponse.json() as any;
    const features = Array.isArray(data?.features) ? data.features : [];
    const detailsByPlaceId = new Map<string, { status: string; properties: any | null }>();
    // Fetch details for at most eight candidates per search. Place Details
    // returns public contact fields when present in OpenStreetMap source data.
    for (const feature of features.slice(0, 8)) {
      const placeId = String(feature?.properties?.place_id || '');
      if (!placeId) continue;
      const details = await this.fetchPlaceDetails(placeId);
      detailsByPlaceId.set(placeId, details);
      if (details.status === 'quota_limited' || details.status === 'unavailable' || details.status === 'request_failed') break;
    }
    return this.parseResults(features, options, detailsByPlaceId);
  }

  private async fetchPlaceDetails(placeId: string): Promise<{ status: string; properties: any | null }> {
    const url = new URL('/v2/place-details', this.baseUrl);
    url.searchParams.set('id', placeId);
    url.searchParams.set('features', 'details');
    // Geoapify Place Details documents apiKey query authentication. This
    // outbound URL is never returned to clients or written to app logs.
    url.searchParams.set('apiKey', this.apiKey);
    try {
      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: { 'Accept': 'application/json' },
        signal: AbortSignal.timeout(3000),
        redirect: 'error',
      });
      if (!response.ok) return { status: response.status === 429 ? 'quota_limited' : 'unavailable', properties: null };
      const data = await response.json() as any;
      const detailsFeature = Array.isArray(data?.features)
        ? data.features.find((item: any) => item?.properties?.feature_type === 'details')
        : undefined;
      return detailsFeature?.properties
        ? { status: 'retrieved', properties: detailsFeature.properties }
        : { status: 'no_details_record', properties: null };
    } catch {
      return { status: 'request_failed', properties: null };
    }
  }

  private parseResults(features: any[], options: SearchOptions, detailsByPlaceId: Map<string, { status: string; properties: any | null }>): DiscoveryResult[] {
    return features.map((feature, index) => {
      const props = feature?.properties ?? {};
      const raw = props.datasource?.raw ?? props.raw ?? {};
      const categories = Array.isArray(props.categories) ? props.categories.filter((item: unknown) => typeof item === 'string') : [];
      const coordinates = feature?.geometry?.coordinates ?? [];
      const name = String(props.name || props.address_line1 || raw.name || '').trim();
      const latitude = validCoordinate(coordinates[1] ?? props.lat, -90, 90);
      const longitude = validCoordinate(coordinates[0] ?? props.lon, -180, 180);
      const detailsResult = detailsByPlaceId.get(String(props.place_id || ''));
      const details = detailsResult?.properties || {};
      const contact = details.contact || props.contact || {};
      const ownerDetails = details.owner_details || {};
      const email = String(contact.email || props.email || raw.email || raw['contact:email'] || '').trim();
      const phone = String(contact.phone || props.phone || raw.phone || raw['contact:phone'] || '').trim();
      const website = safeHttpUrl(ownerDetails.website || details.website || contact.website || props.website || props.url || raw.website || raw['contact:website']);
      const address = String(props.formatted || [props.address_line1, props.address_line2, props.city, props.state, props.country].filter(Boolean).join(', ') || '').trim();
      const osmType = String(raw.osm_type || props.datasource?.raw?.osm_type || '');
      const osmId = String(raw.osm_id || props.datasource?.raw?.osm_id || '');
      const sourceUrl = ['node', 'way', 'relation'].includes(osmType) && /^\\d+$/.test(osmId)
        ? `https://www.openstreetmap.org/${osmType}/${osmId}`
        : undefined;
      const socialFields: Record<string, unknown> = {
        facebook: contact.facebook || raw['contact:facebook'] || raw.facebook,
        instagram: contact.instagram || raw['contact:instagram'] || raw.instagram,
        linkedin: contact.linkedin || raw['contact:linkedin'],
        twitter: contact.twitter || raw['contact:twitter'] || raw.twitter,
        youtube: contact.youtube || raw['contact:youtube'],
        tiktok: contact.tiktok || raw['contact:tiktok'],
        whatsapp: contact.whatsapp || raw['contact:whatsapp'],
        telegram: contact.telegram || raw['contact:telegram'],
      };
      const socialProfiles = Object.entries(socialFields)
        .map(([platform, value]) => ({ platform, url: safeHttpUrl(value), status: 'unverified_candidate', source: 'geoapify_place_details_or_osm_tags' }))
        .filter((item: any) => Boolean(item.url));

      return {
        id: `geoapify-${String(props.place_id || props.datasource?.raw?.osm_id || index)}`,
        name,
        email: email || undefined,
        phone: phone || undefined,
        website,
        address: address || undefined,
        latitude,
        longitude,
        category: categories[0] || String(props.category || options.category || 'business'),
        description: categories.join(', ') || undefined,
        source: this.name,
        metadata: {
          placeId: props.place_id,
          sourceUrl,
          sourceEvidence: sourceUrl ? 'openstreetmap_object_link_from_geoapify_record' : 'geoapify_place_record_only',
          detailsApiStatus: detailsResult?.status || 'not_requested',
          contactSource: detailsResult?.status === 'retrieved' ? 'geoapify_place_details' : 'geoapify_places_or_osm_tags',
          contactVerificationStatus: 'unverified_candidate',
          socialProfiles,
          categories,
          datasource: props.datasource?.sourcename || props.datasource?.name,
          attribution: 'Geoapify and OpenStreetMap contributors attribution; confirm current provider terms before enabling',
          websiteStatus: website ? 'candidate_url_unverified' : 'unknown_not_checked',
          contactEvidence: {
            email: email ? 'provider_record_candidate' : 'not_found',
            phone: phone ? 'provider_record_candidate' : 'not_found',
            website: website ? 'provider_record_candidate' : 'not_found',
          },
        },
      };
    }).filter(result => Boolean(result.name));
  }

  getQuotaInfo(): ProviderQuotaInfo {
    return { ...this.quota };
  }

  incrementUsage(): void {
    this.quota.usedToday++;
    this.quota.remaining--;
    getDatabase().incrementProviderUsage(this.name, 'local_search_attempt');
  }

  private loadQuota(): void {
    const today = new Date().toISOString().split('T')[0];
    const usage = getDatabase().getProviderUsage(this.name, today);
    this.quota.usedToday = usage;
    this.quota.remaining = Math.max(0, this.quota.dailyLimit - usage);
    this.quota.resetsAt = new Date(new Date().setUTCHours(24, 0, 0, 0));
  }

  isAvailable(): boolean {
    return Boolean(this.apiKey) && this.quota.dailyLimit > 0 && this.quota.remaining > 0;
  }
}
