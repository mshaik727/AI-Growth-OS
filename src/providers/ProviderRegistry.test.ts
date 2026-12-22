import { DiscoveryProvider, DiscoveryResult, ProviderRegistry, SearchOptions } from './index';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function provider(name: string, options: {
  available?: boolean;
  results?: DiscoveryResult[];
  fail?: boolean;
} = {}): DiscoveryProvider {
  return {
    name,
    search: async (_query: string, _searchOptions: SearchOptions) => {
      if (options.fail) throw new Error('fixture provider failure');
      return options.results ?? [];
    },
    getQuotaInfo: () => ({ dailyLimit: 0, usedToday: 0, remaining: 0, resetsAt: new Date(0) }),
    incrementUsage: () => undefined,
    isAvailable: () => options.available !== false,
  };
}

async function runTests(): Promise<void> {
  const registry = new ProviderRegistry();
  const fixture: DiscoveryResult = {
    id: 'fixture-1',
    name: 'Example Dental Clinic',
    category: 'dentist',
    source: 'allowed-search',
    metadata: { fixture: true },
  };
  registry.register(provider('allowed-search', { results: [fixture] }));
  registry.register(provider('not-allowlisted', { results: [{ ...fixture, id: 'fixture-2', name: 'Must Not Appear' }] }));
  registry.register(provider('allowed-error', { fail: true }));
  registry.register(provider('allowed-unavailable', { available: false }));

  const result = await registry.searchAllDetailed('dentist', { location: 'Bengaluru' }, ['allowed-search', 'allowed-error', 'allowed-unavailable']);
  assert(result.results.length === 1, 'only allowlisted provider results should be returned');
  assert(result.results[0].name === 'Example Dental Clinic', 'expected allowlisted fixture lead');
  assert(result.providers.find(item => item.name === 'allowed-search')?.status === 'succeeded', 'allowlisted provider should succeed');
  assert(result.providers.find(item => item.name === 'not-allowlisted')?.status === 'blocked', 'non-allowlisted provider should be blocked');
  assert(result.providers.find(item => item.name === 'allowed-error')?.status === 'failed', 'allowlisted provider errors should be reported');
  assert(result.providers.find(item => item.name === 'allowed-unavailable')?.status === 'unavailable', 'allowlisted unavailable providers should be reported');
  assert(result.providers.find(item => item.name === 'not-allowlisted')?.status === 'blocked', 'non-allowlisted provider must be blocked');

  const noAllowlist = await registry.searchAllDetailed('dentist', { location: 'Bengaluru' }, []);
  assert(noAllowlist.results.length === 0, 'empty allowlist must block all providers');
  assert(noAllowlist.providers.every(item => item.status === 'blocked'), 'empty allowlist must report every provider blocked');

  console.log('ProviderRegistry allowlist tests passed.');
}

if (require.main === module) {
  runTests().catch(error => {
    console.error(error);
    process.exit(1);
  });
}

export { runTests };
