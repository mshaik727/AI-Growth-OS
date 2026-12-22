import { DiscoveryProvider, DiscoveryResult, SearchOptions, ProviderQuotaInfo } from './index';
import { getDatabase } from '../db';

export class TavilyProvider implements DiscoveryProvider {
  name = 'tavily';
  private apiKey: string;
  private baseUrl = 'https://api.tavily.com';
  private quota: ProviderQuotaInfo = {
    // Tavily free credits are monthly and shared by keys in the workspace.
    // Keep blocked until monthly credit accounting and free-plan account status are verified.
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
    if (!this.apiKey) throw new Error('Tavily API key not configured');
    if (!this.isAvailable()) throw new Error('Tavily blocked: monthly free-credit hard-stop is not implemented');

    const contextualQuery = [query, options.category, options.location].filter(Boolean).join(' ');
    const response = await fetch(`${this.baseUrl}/search`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        query: contextualQuery,
        search_depth: 'basic',
        topic: 'general',
        max_results: Math.min(20, Math.max(1, Number(options.limit) || 10)),
        include_images: false,
        include_raw_content: false,
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (!response.ok) throw new Error(`Tavily web search failed with HTTP ${response.status}`);
    const data = await response.json() as any;
    this.incrementUsage();
    return this.parseResults(Array.isArray(data?.results) ? data.results : [], options);
  }

  private parseResults(results: any[], options: SearchOptions): DiscoveryResult[] {
    return results.slice(0, options.limit || 10).map((item, index) => {
      const sourceUrl = typeof item.url === 'string' ? item.url : '';
      const safeUrl = (() => {
        try {
          const parsed = new URL(sourceUrl);
          return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : undefined;
        } catch {
          return undefined;
        }
      })();
      const title = String(item.title || '').trim();
      return {
        id: `tavily-${index}-${safeUrl || 'result'}`,
        name: title,
        description: String(item.content || item.snippet || '').trim() || undefined,
        website: safeUrl,
        category: options.category || 'web_search_candidate',
        source: this.name,
        metadata: {
          sourceUrl: safeUrl,
          sourceTitle: title,
          sourceType: 'web_search_result_not_verified_business_listing',
          score: item.score,
          publishedDate: item.published_date,
          websiteStatus: 'candidate_url_unverified',
          contactEvidence: { email: 'not_found', phone: 'not_found' },
        },
      };
    }).filter(item => Boolean(item.name && item.website));
  }

  getQuotaInfo(): ProviderQuotaInfo { return { ...this.quota }; }

  incrementUsage(): void {
    this.quota.usedToday++;
    getDatabase().incrementProviderUsage(this.name, 'local_search_attempt');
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
