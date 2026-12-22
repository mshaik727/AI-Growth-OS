import { DiscoveryProvider, DiscoveryResult, ProviderRegistry, SearchOptions } from './index';
import { GooglePlacesProvider } from './GooglePlacesProvider';
import { GeoapifyProvider } from './GeoapifyProvider';
import { OpenStreetMapProvider } from './OpenStreetMapProvider';
import { BrightDataSerpProvider } from './BrightDataSerpProvider';
import { BrightDataWebScraperProvider } from './BrightDataWebScraperProvider';
import { LangSearchProvider } from './LangSearchProvider';
import { LocationIqProvider } from './LocationIqProvider';
import { TavilyProvider } from './TavilyProvider';
import { SerpApiProvider } from './SerpApiProvider';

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
  const productionProviders = [
    new GooglePlacesProvider('test-key'),
    new GeoapifyProvider('test-key'),
    new OpenStreetMapProvider(),
    new BrightDataSerpProvider('test-key'),
    new BrightDataWebScraperProvider('test-key'),
    new LangSearchProvider('test-key'),
    new LocationIqProvider('test-key'),
    new TavilyProvider('test-key'),
    new SerpApiProvider('test-key'),
  ];
  for (const item of productionProviders) {
    assert(!item.isAvailable(), `${item.name} must remain disabled even when a key is present`);
    assert(item.getQuotaInfo().dailyLimit === 0, `${item.name} must not advertise an unverified local quota`);
    assert(item.getQuotaInfo().remaining === 0, `${item.name} must report zero remaining while disabled`);
  }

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

  const identityRegistry = new ProviderRegistry();
  identityRegistry.register(provider('source-a', { results: [
    { id: 'a-1', name: 'Same Name Business', category: 'service', source: 'source-a', metadata: {}, website: 'https://one.example', latitude: 12.91, longitude: 77.61 },
    { id: 'a-2', name: 'Same Name Business', category: 'service', source: 'source-a', metadata: {}, website: 'https://two.example', latitude: 12.92, longitude: 77.62 },
    { id: 'a-3', name: 'Shared Address Business', address: '10 Main Road, Bengaluru', category: 'service', source: 'source-a', metadata: {} },
  ] }));
  identityRegistry.register(provider('source-b', { results: [
    { id: 'b-1', name: 'Shared Address Business', address: '10 Main Road, Bengaluru', category: 'service', source: 'source-b', metadata: {} },
  ] }));
  const identityResults = await identityRegistry.searchAll('business', {}, ['source-a', 'source-b']);
  assert(identityResults.filter(item => item.name === 'Same Name Business').length === 2,
    'same-name businesses at different coordinates must both be preserved');
  assert(identityResults.filter(item => item.name === 'Shared Address Business').length === 1,
    'exact name/address matches across providers should be deduplicated');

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
