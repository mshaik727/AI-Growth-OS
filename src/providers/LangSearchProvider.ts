import { DiscoveryProvider, DiscoveryResult, SearchOptions, ProviderQuotaInfo } from './index';
import { getDatabase } from '../db';

export class LangSearchProvider implements DiscoveryProvider {
  name = 'langsearch';
  private apiKey: string;
  private baseUrl = 'https://api.langsearch.com/v1/web-search';
  private quota: ProviderQuotaInfo = {
    // Local request throttle only; LangSearch enforces its own token allowance.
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
    if (!this.apiKey) throw new Error('LangSearch API key not configured');
    if (!this.isAvailable()) throw new Error('LangSearch local request throttle reached');

    const location = String(options.location || '').trim();
    const category = String(options.category || '').trim();
    const contextualQuery = [query, category, location].filter(Boolean).join(' ');
    const count = Math.min(50, Math.max(1, Number(options.limit) || 10));

    const response = await fetch(this.baseUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        query: contextualQuery,
        count,
        contents: { text: true },
        freshness: 'noLimit',
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (!response.ok) {
      // Do not include request headers or credentials in error messages.
      throw new Error(`LangSearch web search failed with HTTP ${response.status}`);
    }

    const data = await response.json() as any;
    const sources = data?.data?.webPages?.value;
    this.incrementUsage();
    return this.parseResults(Array.isArray(sources) ? sources : [], options);
  }

  private parseResults(results: any[], options: SearchOptions): DiscoveryResult[] {
    return results.slice(0, options.limit || 10).map((item, index) => {
      const sourceUrl = typeof item.url === 'string' ? item.url : '';
      const title = String(item.name || item.title || '').trim();
      const safeUrl = (() => {
        try {
          const parsed = new URL(sourceUrl);
          return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : undefined;
        } catch {
          return undefined;
        }
      })();

      return {
        id: `langsearch-${String(item.id || index)}`,
        name: title,
        website: safeUrl,
        address: undefined,
        category: options.category || 'web_search_candidate',
        description: String(item.snippet || item.text || '').trim() || undefined,
        source: this.name,
        metadata: {
          sourceUrl: safeUrl,
          sourceTitle: title,
          sourceType: 'web_search_result_not_verified_business_listing',
          websiteStatus: 'candidate_url_unverified',
          websiteSource: 'langsearch_web_search_result',
          datePublished: item.datePublished,
          contactEvidence: { email: 'not_found', phone: 'not_found' },
        },
      };
    }).filter(item => Boolean(item.name && item.website));
  }

  getQuotaInfo(): ProviderQuotaInfo {
    return { ...this.quota };
  }

  incrementUsage(): void {
    this.quota.usedToday++;
    this.quota.remaining--;
    getDatabase().incrementProviderUsage(this.name, 'local_search_request');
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
