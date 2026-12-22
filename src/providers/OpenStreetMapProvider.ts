import { DiscoveryProvider, DiscoveryResult, SearchOptions, ProviderQuotaInfo } from './index';
import { getDatabase } from '../db';

/**
 * OpenStreetMap data is not a single unrestricted business-search API.
 * The public Nominatim endpoint is intentionally disabled for systematic
 * business/POI discovery. A future implementation must use an explicitly
 * permitted source/service and pass the same account, quota and billing gates
 * as every other provider. No key or local counter can enable this adapter.
 */
export class OpenStreetMapProvider implements DiscoveryProvider {
  name = 'openstreetmap';
  private quota: ProviderQuotaInfo = {
    dailyLimit: 0,
    usedToday: 0,
    remaining: 0,
    resetsAt: new Date(new Date().setUTCHours(24, 0, 0, 0))
  };

  constructor() {
    this.loadQuota();
  }

  async search(_query: string, _options: SearchOptions = {}): Promise<DiscoveryResult[]> {
    throw new Error(
      'OpenStreetMap discovery is blocked: the public Nominatim service is not approved for systematic business/POI harvesting. Configure a separately approved, policy-compliant source before implementation.'
    );
  }

  getQuotaInfo(): ProviderQuotaInfo {
    return { ...this.quota };
  }

  incrementUsage(): void {
    // Deliberately unavailable: blocked calls must not reserve a pretend quota.
  }

  private loadQuota(): void {
    const today = new Date().toISOString().split('T')[0];
    this.quota.usedToday = getDatabase().getProviderUsage(this.name, today);
    this.quota.remaining = 0;
    this.quota.resetsAt = new Date(new Date().setUTCHours(24, 0, 0, 0));
  }

  isAvailable(): boolean {
    return false;
  }
}
