import { DiscoveryProvider, DiscoveryResult, SearchOptions, ProviderQuotaInfo } from './index';
import { getDatabase } from '../db';

export class BrightDataWebScraperProvider implements DiscoveryProvider {
  name = 'bright-data-web-scraper';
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
      throw new Error(`Bright Data Web Scraper API key not configured`);
    }

    if (!this.isAvailable()) {
      throw new Error(`Bright Data Web Scraper quota exceeded`);
    }

    const url = new URL(`${this.baseUrl}/v1/web-scraper`);
    url.searchParams.set('query', query);
    url.searchParams.set('format', 'json');

    if (options.location) {
      url.searchParams.set('location', options.location);
    }

    url.searchParams.set('headless', 'true');

    const response = await fetch(url.toString(), {
      method: 'POST',
      signal: AbortSignal.timeout(30000),
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        extract: ['name', 'email', 'phone', 'address', 'website'],
        render_js: true,
        session_proxy: true
      })
    });

    if (!response.ok) {
      throw new Error(`Bright Data Web Scraper request failed with HTTP ${response.status}`);
    }

    const data = (await response.json()) as any;
    this.incrementUsage();

    return this.parseResults(data.results || [], options);
  }

  private parseResults(results: any[], options: SearchOptions): DiscoveryResult[] {
    return (Array.isArray(results) ? results : []).slice(0, options.limit || 10).map((item, index) => {
      const sourceUrlValue = typeof item.source_url === 'string' ? item.source_url : (typeof item.url === 'string' ? item.url : '');
      const sourceUrl = (() => {
        try {
          const parsed = new URL(sourceUrlValue);
          return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : undefined;
        } catch { return undefined; }
      })();
      const websiteValue = typeof item.website === 'string' ? item.website : '';
      const website = (() => {
        try {
          const parsed = new URL(websiteValue);
          return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : undefined;
        } catch { return undefined; }
      })();
      const latitude = Number(item.coordinates?.latitude);
      const longitude = Number(item.coordinates?.longitude);
      const name = String(item.name || '').trim();
      const email = typeof item.email === 'string' && /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(item.email) ? item.email : undefined;
      const phone = typeof item.phone === 'string' && item.phone.length <= 80 ? item.phone : undefined;
      return {
        id: `bright-data-web-${item.id || index}`,
        name,
        email: typeof item.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.email) ? item.email : undefined,
        phone,
        website,
        address: typeof item.address === 'string' ? item.address : undefined,
        latitude: Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 ? latitude : undefined,
        longitude: Number.isFinite(longitude) && longitude >= -180 && longitude <= 180 ? longitude : undefined,
        category: options.category || item.category || 'scraped_page_candidate',
        description: String(item.content || item.snippet || '').trim() || undefined,
        source: this.name,
        metadata: {
          sourceUrl,
          sourceType: 'scraped_page_candidate_not_verified_business',
          websiteStatus: website ? 'candidate_url_unverified' : 'unknown_not_checked',
          contactEvidence: {
            email: email ? 'provider_record_candidate' : 'not_found',
            phone: phone ? 'provider_record_candidate' : 'not_found',
          },
          render_time: item.render_time,
          status: item.status,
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