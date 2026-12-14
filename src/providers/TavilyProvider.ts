import { DiscoveryProvider, DiscoveryResult, SearchOptions, ProviderQuotaInfo } from './index';
import { getDatabase } from '../db';

export class TavilyProvider implements DiscoveryProvider {
  name = 'tavily';
  private apiKey: string;
  private baseUrl = 'https://api.tavily.com';
  private quota: ProviderQuotaInfo = {
    dailyLimit: 1000,
    usedToday: 0,
    remaining: 1000,
    resetsAt: new Date(new Date().setHours(24, 0, 0, 0))
  };

  constructor(apiKey?: string) {
    this.apiKey = apiKey || '';
    this.loadQuota();
  }

  async search(query: string, options: SearchOptions = {}): Promise<DiscoveryResult[]> {
    if (!this.apiKey) {
      throw new Error(`Tavily API key not configured`);
    }

    if (!this.isAvailable()) {
      throw new Error(`Tavily API quota exceeded`);
    }

    const response = await fetch(`${this.baseUrl}/search`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        query: `${query}${options.location ? ` in ${options.location}` : ''}`,
        include_images: false,
        include_raw_content: false,
        source_type: ['news', 'web'],
        topic: 'news',
        days: 7
      })
    });

    if (!response.ok) {
      throw new Error(`Tavily API error: ${response.statusText}`);
    }

    const data = (await response.json()) as any;
    this.incrementUsage();

    return this.parseResults(data.results || [], options);
  }

  private parseResults(results: any[], options: SearchOptions): DiscoveryResult[] {
    return results.slice(0, options.limit || 10).map((item, index) => ({
      id: `tavily-${Date.now()}-${index}`,
      name: item.title || '',
      description: item.content || item.snippet || '',
      website: item.url,
      address: item.title || '',
      category: options.category || 'general',
      source: this.name,
      latitude: item.latitude || 0,
      longitude: item.longitude || 0,
      metadata: {
        url: item.url,
        published_date: item.published_date,
        author: item.author,
        source_domain: new URL(item.url).hostname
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
    return this.quota.remaining > 0;
  }
}