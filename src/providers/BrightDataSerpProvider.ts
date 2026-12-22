import { DiscoveryProvider, DiscoveryResult, SearchOptions, ProviderQuotaInfo } from './index';
import { getDatabase } from '../db';

export class BrightDataSerpProvider implements DiscoveryProvider {
  name = 'bright-data-serp';
  private apiKey: string;
  private baseUrl = 'https://brightdata.com/api';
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
    if (!this.apiKey) {
      throw new Error(`Bright Data SERP API key not configured`);
    }

    if (!this.isAvailable()) {
      throw new Error(`Bright Data SERP quota exceeded`);
    }

    const url = new URL(`${this.baseUrl}/v1/serp`);
    url.searchParams.set('query', query);
    url.searchParams.set('format', 'json');

    if (options.location) {
      url.searchParams.set('location', options.location);
    }

    if (options.category) {
      url.searchParams.set('category', options.category);
    }

    url.searchParams.set('device', 'desktop');

    const response = await fetch(url.toString(), {
      method: 'GET',
      signal: AbortSignal.timeout(30000),
      headers: {
        'Authorization': `Bearer ${this.apiKey}`
      }
    });

    if (!response.ok) {
      throw new Error(`Bright Data SERP request failed with HTTP ${response.status}`);
    }

    const data = (await response.json()) as any;
    this.incrementUsage();

    return this.parseResults(data.results || [], options);
  }

  private parseResults(results: any[], options: SearchOptions): DiscoveryResult[] {
    return (Array.isArray(results) ? results : []).slice(0, options.limit || 10).map((item, index) => {
      const sourceUrl = typeof item.link === 'string' ? item.link : '';
      const website = (() => {
        try {
          const parsed = new URL(sourceUrl);
          return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : undefined;
        } catch { return undefined; }
      })();
      const latitude = Number(item.coordinates?.latitude);
      const longitude = Number(item.coordinates?.longitude);
      const title = String(item.title || '').trim();
      const email = typeof item.email === 'string' && /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(item.email) ? item.email : undefined;
      const phone = typeof item.phone === 'string' && item.phone.length <= 80 ? item.phone : undefined;
      return {
        id: `bright-data-serp-${item.position || index}`,
        name: title,
        email: typeof item.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.email) ? item.email : undefined,
        phone,
        website,
        address: typeof item.address === 'string' ? item.address : undefined,
        latitude: Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 ? latitude : undefined,
        longitude: Number.isFinite(longitude) && longitude >= -180 && longitude <= 180 ? longitude : undefined,
        category: options.category || item.category || 'web_search_candidate',
        description: String(item.snippet || item.content || '').trim() || undefined,
        source: this.name,
        metadata: {
          sourceUrl: website,
          sourceTitle: title,
          sourceType: 'web_search_result_not_verified_business_listing',
          position: item.position,
          engine: item.engine,
          search_time: item.search_time,
          websiteStatus: website ? 'candidate_url_unverified' : 'unknown_not_checked',
          contactEvidence: {
            email: email ? 'provider_record_candidate' : 'not_found',
            phone: phone ? 'provider_record_candidate' : 'not_found',
          },
        },
      };
    }).filter(item => Boolean(item.name));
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
    return Boolean(this.apiKey) && this.quota.dailyLimit > 0 && this.quota.remaining > 0;
  }
}