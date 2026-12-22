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
    url.searchParams.set('api_key', this.apiKey);
    url.searchParams.set('format', 'json');

    if (options.location) {
      url.searchParams.set('location', options.location);
    }

    url.searchParams.set('country', 'India');
    url.searchParams.set('headless', 'true');

    const response = await fetch(url.toString(), {
      method: 'POST',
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
      const errorText = await response.text();
      throw new Error(`Bright Data Web Scraper API error: ${response.statusText} - ${errorText}`);
    }

    const data = (await response.json()) as any;
    this.incrementUsage();

    return this.parseResults(data.results || [], options);
  }

  private parseResults(results: any[], options: SearchOptions): DiscoveryResult[] {
    return (results || []).slice(0, options.limit || 10).map((item, index) => ({
      id: `bright-data-web-${item.id || index}`,
      name: item.name || '',
      email: item.email,
      phone: item.phone,
      website: item.website || item.url,
      address: item.address || '',
      latitude: item.coordinates ? item.coordinates.latitude : 0,
      longitude: item.coordinates ? item.coordinates.longitude : 0,
      category: options.category || item.category || 'scraped_page',
      description: item.content || item.snippet || '',
      source: this.name,
      metadata: {
        source_url: item.source_url,
        render_time: item.render_time,
        status: item.status
      }
    }));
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