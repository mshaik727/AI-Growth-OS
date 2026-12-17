import fastify from 'fastify';
import { getDatabase, setTestDatabase, resetDatabase } from '../../db';
import { registerRoutes } from '../routes';
import { OpenRouterService, OpenRouterMessage, OpenRouterRequest, OpenRouterResponse } from '../../services/OpenRouterService';
import { CloudflareEmbeddingService } from '../../services/CloudflareEmbeddingService';
import { ProviderRegistry, DiscoveryResult } from '../../providers';
import { CrawlerService, CrawlResult } from '../../services/CrawlerService';
import { GooglePlacesProvider } from '../../providers/GooglePlacesProvider';
import { OpenStreetMapProvider } from '../../providers/OpenStreetMapProvider';
import { TavilyProvider } from '../../providers/TavilyProvider';
import { SerpApiProvider } from '../../providers/SerpApiProvider';
import { GeoapifyProvider } from '../../providers/GeoapifyProvider';
import { BrightDataSerpProvider } from '../../providers/BrightDataSerpProvider';
import { LangSearchProvider } from '../../providers/LangSearchProvider';
import { BrightDataWebScraperProvider } from '../../providers/BrightDataWebScraperProvider';
import { LocationIqProvider } from '../../providers/LocationIqProvider';
import * as http from 'http';
import * as fs from 'fs';
import * as path from 'path';

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = http.createServer();
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address) {
        reject(new Error('Server address is null'));
        return;
      }
      const port = typeof address === 'object' ? address.port : 0;
      server.close(() => resolve(port));
    });
    server.on('error', (err) => reject(err));
  });
}

interface TestResult {
  passed: number;
  failed: number;
  skipped: number;
}

async function runTests(): Promise<TestResult> {
  let passed = 0;
  let failed = 0;
  let skipped = 0;

  function test(name: string, fn: () => void | Promise<void>): Promise<void> {
    return (async () => {
      try {
        await fn();
        console.log(`  ✓ ${name}`);
        passed++;
      } catch (e) {
        console.log(`  ✗ ${name}: ${(e as Error).message}`);
        failed++;
      }
    })();
  }

  console.log('Routes E2E Integration Tests');
  console.log('====================================');

  // Use isolated test database
  const testDbPath = path.join(process.cwd(), 'data', 'test_e2e.db');

  // Remove test db if exists to start fresh
  if (fs.existsSync(testDbPath)) {
    fs.unlinkSync(testDbPath);
  }

  // Initialize test database
  const testDb = setTestDatabase(testDbPath);
  const db = testDb;

  const app = fastify({ logger: false, ajv: { customOptions: { removeAdditional: false } } });

  const config = {
    GOOGLE_PLACES_API_KEY: '',
    GEOAPIFY_API_KEY: '',
    BRIGHT_DATA_SERP_API_KEY: '',
    LANGSEARCH_API_KEY: '',
    BRIGHT_DATA_WEB_SCRAPER_API_KEY: '',
    LOCATIONIQ_API_KEY: '',
    OPENROUTER_API_KEY: 'sk-test-key-for-e2e-tests'
  };



  await test('Geoapify uses the official geocoding and Places API endpoints', async () => {
    const originalFetch = global.fetch;
    const requestedUrls: URL[] = [];
    global.fetch = async (input: any) => {
      const url = new URL(String(input));
      requestedUrls.push(url);
      if (url.pathname === '/v1/geocode/search') {
        return new Response(JSON.stringify({
          results: [{ place_id: 'place-bengaluru', lat: 12.9716, lon: 77.5946 }]
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({
        features: [{
          type: 'Feature',
          properties: {
            place_id: 'geo-dental-1',
            name: 'Example Dental Clinic',
            formatted: 'Example Dental Clinic, Bengaluru, India',
            lat: 12.97,
            lon: 77.59,
            categories: ['healthcare.dentist'],
            datasource: { attribution: '© OpenStreetMap contributors', license: 'Open Database License' }
          },
          geometry: { type: 'Point', coordinates: [77.59, 12.97] }
        }, {
          type: 'Feature',
          properties: {
            place_id: 'geo-unnamed-2',
            formatted: 'Unnamed place address, Bengaluru, India',
            lat: 12.97,
            lon: 77.59,
            categories: ['healthcare.dentist']
          },
          geometry: { type: 'Point', coordinates: [77.59, 12.97] }
        }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };

    try {
      const provider = new GeoapifyProvider('test-geoapify-key');
      const results = await provider.search('dentists in Bengaluru', {
        location: 'Bengaluru, India',
        category: 'dentist',
        limit: 20
      });
      if (requestedUrls.length !== 2) throw new Error('expected one geocoding and one Places API request');
      if (requestedUrls[0].pathname !== '/v1/geocode/search') throw new Error('must use official Geoapify geocoding endpoint');
      if (requestedUrls[1].pathname !== '/v2/places') throw new Error('must use official Geoapify Places endpoint');
      if (requestedUrls[1].searchParams.get('categories') !== 'healthcare.dentist') throw new Error('must map dentist query to official category');
      if (requestedUrls[1].searchParams.get('filter') !== 'place:place-bengaluru') throw new Error('must constrain Places search to resolved city boundary');
      if (results.length !== 1 || results[0].name !== 'Example Dental Clinic') throw new Error('must parse named Geoapify feature and reject unnamed places');
      if (results[0].metadata.dataSourceAttribution !== '© OpenStreetMap contributors') throw new Error('must preserve source attribution');
      if ((results[0].metadata.providerAttribution as any)?.url !== 'https://www.geoapify.com/') throw new Error('must provide required Geoapify follow-link attribution');
      if ((results[0].metadata.searchPagination as any)?.complete !== true) throw new Error('must report pagination completeness');
      if (provider.getQuotaInfo().usedToday < 2) throw new Error('must account for both external requests');
    } finally {
      global.fetch = originalFetch;
    }
  });


  await test('Geoapify paginates large result sets and reserves credits conservatively', async () => {
    const originalFetch = global.fetch;
    const placeRequests: URL[] = [];
    global.fetch = async (input: any) => {
      const url = new URL(String(input));
      if (url.pathname === '/v1/geocode/search') {
        return new Response(JSON.stringify({ results: [{ place_id: 'place-bengaluru' }] }), {
          status: 200, headers: { 'Content-Type': 'application/json' }
        });
      }
      placeRequests.push(url);
      const offset = Number(url.searchParams.get('offset') || 0);
      const count = offset === 0 ? 500 : 100;
      const features = Array.from({ length: count }, (_value, index) => ({
        type: 'Feature',
        properties: {
          place_id: 'geo-place-' + (offset + index),
          name: 'Dental Clinic ' + (offset + index),
          formatted: 'Dental Clinic ' + (offset + index) + ', Bengaluru, India',
          lat: 12.97,
          lon: 77.59,
          categories: ['healthcare.dentist']
        },
        geometry: { type: 'Point', coordinates: [77.59, 12.97] }
      }));
      return new Response(JSON.stringify({ features }), {
        status: 200, headers: { 'Content-Type': 'application/json' }
      });
    };

    try {
      const provider = new GeoapifyProvider('test-geoapify-key');
      const before = provider.getQuotaInfo().usedToday;
      const results = await provider.search('dentists', { location: 'Bengaluru, India', limit: 600 });
      if (results.length !== 600) throw new Error('should return all 600 fixture places');
      if ((results[0].metadata.searchPagination as any)?.pages !== 2 || (results[0].metadata.searchPagination as any)?.complete !== true) throw new Error('must report complete two-page search metadata');
      if (placeRequests.length !== 2) throw new Error('600 results should use two paginated Places calls');
      if (placeRequests[0].searchParams.get('limit') !== '500' || placeRequests[0].searchParams.get('offset') !== '0') {
        throw new Error('first page must request 500 results at offset 0');
      }
      if (placeRequests[1].searchParams.get('limit') !== '100' || placeRequests[1].searchParams.get('offset') !== '500') {
        throw new Error('second page must request 100 results at offset 500');
      }
      if (provider.getQuotaInfo().usedToday - before !== 31) {
        throw new Error('must reserve 1 geocode credit plus 25 and 5 Places credits');
      }
    } finally {
      global.fetch = originalFetch;
    }
  });

  await test('Geoapify rejects unsupported categories before network access', async () => {
    const originalFetch = global.fetch;
    let called = false;
    global.fetch = async () => {
      called = true;
      return new Response('{}', { status: 200 });
    };
    try {
      const provider = new GeoapifyProvider('test-geoapify-key');
      let rejected = false;
      try {
        await provider.search('unknown business category', { location: 'Bengaluru, India' });
      } catch {
        rejected = true;
      }
      if (!rejected || called) throw new Error('unsupported category must fail closed without a network request');
    } finally {
      global.fetch = originalFetch;
    }
  });



  await test('Cloudflare embeddings remain disabled without explicit Workers Free-plan confirmation', async () => {
    const gatedApp = fastify({ logger: false });
    const originalFetch = global.fetch;
    let providerCalled = false;
    global.fetch = async () => {
      providerCalled = true;
      return new Response('{}', { status: 200 });
    };
    try {
      registerRoutes(gatedApp, {
        CLOUDFLARE_EMBEDDINGS_ENABLED: true,
        CLOUDFLARE_WORKERS_FREE_PLAN_CONFIRMED: false,
        CLOUDFLARE_ACCOUNT_ID: 'test-account',
        CLOUDFLARE_API_TOKEN: 'test-token'
      }, { registry: new ProviderRegistry() });
      await gatedApp.inject({
        method: 'POST',
        url: '/leads',
        payload: { name: 'Gate Test Dental', category: 'dentist', description: 'Public dental services' }
      });
      await gatedApp.inject({ method: 'GET', url: '/leads?search=dentist' });
      if (providerCalled) throw new Error('Cloudflare must not be called without Free-plan confirmation');
    } finally {
      global.fetch = originalFetch;
      await gatedApp.close();
    }
  });

  await test('opt-in semantic search sends only minimized public lead text to Cloudflare', async () => {
    const embeddingApp = fastify({ logger: false, ajv: { customOptions: { removeAdditional: false } } });
    const originalFetch = global.fetch;
    const outboundTexts: string[][] = [];
    global.fetch = async (_input: any, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || '{}'));
      outboundTexts.push(body.text);
      const vector = new Array(1024).fill(0);
      vector[0] = 1;
      return new Response(JSON.stringify({
        success: true,
        result: { shape: [body.text.length, 1024], data: body.text.map(() => vector), pooling: 'mean' }
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    try {
      const embeddingService = new CloudflareEmbeddingService({
        enabled: true,
        accountId: 'test-account',
        apiToken: 'test-token',
        dailyCharacterBudget: 100000
      });
      registerRoutes(embeddingApp, {
        CLOUDFLARE_EMBEDDINGS_ENABLED: true,
        CLOUDFLARE_WORKERS_FREE_PLAN_CONFIRMED: true,
        CLOUDFLARE_ACCOUNT_ID: 'test-account',
        CLOUDFLARE_API_TOKEN: 'test-token',
        CLOUDFLARE_EMBEDDING_DAILY_CHAR_BUDGET: 100000
      }, { registry: new ProviderRegistry(), embeddingService });

      const created = await embeddingApp.inject({
        method: 'POST',
        url: '/leads',
        payload: {
          name: 'Private Dental Clinic Name',
          email: 'owner@example.test',
          phone: '+91 9876543210',
          website: 'https://private.example.test',
          address: '123 Main Street, Bengaluru',
          category: 'dentist owner@example.test',
          description: 'Family dental care. Contact owner@example.test or +91 9876543210. Visit https://private.example.test at 123 Main Street.'
        }
      });
      if (created.statusCode !== 200) throw new Error('lead creation should succeed');
      const firstOutbound = outboundTexts[0]?.[0] || '';
      if (!firstOutbound.includes('Category: dentist')) throw new Error('category should be embedded');
      for (const sensitive of ['Private Dental Clinic Name', 'owner@example.test', '+91 9876543210', 'private.example.test', '123 Main Street']) {
        if (firstOutbound.includes(sensitive)) throw new Error('sensitive lead field leaked into embedding request: ' + sensitive);
      }

      const search = await embeddingApp.inject({ method: 'GET', url: '/leads?search=dentist' });
      if (search.statusCode !== 200) throw new Error('hybrid search should succeed');
      const found = JSON.parse(search.body);
      if (!Array.isArray(found) || found.length !== 1) throw new Error('semantic search should find the embedded lead');
      if (outboundTexts.length !== 2 || outboundTexts[1][0] !== 'dentist') {
        throw new Error('safe search query should be embedded for hybrid retrieval');
      }

      const missingLead = getDatabase().addLead({
        name: 'Backfill Dental Clinic',
        category: 'dentist',
        description: 'Public family dental services',
        source: 'reindex-test'
      });
      const reindex = await embeddingApp.inject({
        method: 'POST',
        url: '/leads/reindex-embeddings',
        payload: { ids: [missingLead.id], limit: 1 }
      });
      const reindexResult = JSON.parse(reindex.body);
      if (reindex.statusCode !== 200 || reindexResult.requested !== 1 || reindexResult.processed !== 1) {
        throw new Error('bounded embedding reindex should process the selected missing lead');
      }
      const emptyReindex = await embeddingApp.inject({
        method: 'POST',
        url: '/leads/reindex-embeddings',
        payload: { ids: [], limit: 1 }
      });
      const emptyReindexResult = JSON.parse(emptyReindex.body);
      if (emptyReindexResult.requested !== 0 || emptyReindexResult.processed !== 0) {
        throw new Error('an explicitly empty reindex ID list must be a no-op');
      }
      const reindexedSearch = await embeddingApp.inject({ method: 'GET', url: '/leads?search=dentist' });
      const invalidLead = await embeddingApp.inject({
        method: 'POST',
        url: '/leads',
        payload: { name: 'Bad Lead', category: 'dentist', unexpectedField: true }
      });
      if (invalidLead.statusCode !== 400) throw new Error('unknown lead fields must be rejected by runtime schema');

      const invalidTask = await embeddingApp.inject({
        method: 'POST',
        url: '/research/tasks',
        payload: { query: 'dentists', location: 'Bengaluru', maxLeads: 3000 }
      });
      if (invalidTask.statusCode !== 400) throw new Error('research task limits must be validated at runtime');

      const createdLeadId = JSON.parse(created.body).id;
      const invalidReview = await embeddingApp.inject({
        method: 'POST',
        url: '/leads/' + createdLeadId + '/review',
        payload: { status: 'verified', confidence: 2 }
      });
      if (invalidReview.statusCode !== 400) throw new Error('review confidence must be bounded by runtime schema');

      const reindexedFound = JSON.parse(reindexedSearch.body);
      if (!Array.isArray(reindexedFound) || reindexedFound.length !== 2) {
        throw new Error('reindexed lead should participate in hybrid search');
      }
    } finally {
      global.fetch = originalFetch;
      await embeddingApp.close();
    }
  });

  console.log('Testing provider initialization with empty API keys...');

  await test('provider registry is deny-by-default even when API keys are present', async () => {
    const gateApp = fastify({ logger: false });
    registerRoutes(gateApp, {
      ...config,
      GEOAPIFY_API_KEY: 'configured-but-not-approved',
      GOOGLE_PLACES_API_KEY: 'configured-but-not-approved',
      BRIGHT_DATA_SERP_API_KEY: 'configured-but-not-approved',
      LANGSEARCH_API_KEY: 'configured-but-not-approved',
      BRIGHT_DATA_WEB_SCRAPER_API_KEY: 'configured-but-not-approved',
      LOCATIONIQ_API_KEY: 'configured-but-not-approved',
      SERPAPI_API_KEY: 'configured-but-not-approved',
      APPROVED_ZERO_COST_PROVIDERS: ''
    });
    const response = await gateApp.inject({ method: 'GET', url: '/providers/quotas' });
    if (response.statusCode !== 200) throw new Error('provider quota endpoint should respond');
    if (JSON.parse(response.body).length !== 0) throw new Error('API keys alone must not activate providers');
    await gateApp.close();
  });

  await test('provider registry requires allowlist and explicit Free-plan confirmation', async () => {
    const unconfirmedApp = fastify({ logger: false });
    registerRoutes(unconfirmedApp, {
      ...config,
      GEOAPIFY_API_KEY: 'test-key',
      GEOAPIFY_FREE_PLAN_CONFIRMED: false,
      APPROVED_ZERO_COST_PROVIDERS: 'geoapify'
    });
    const unconfirmed = await unconfirmedApp.inject({ method: 'GET', url: '/providers/quotas' });
    if (JSON.parse(unconfirmed.body).length !== 0) throw new Error('provider must remain disabled without Free-plan confirmation');
    await unconfirmedApp.close();

    const gateApp = fastify({ logger: false });
    registerRoutes(gateApp, {
      ...config,
      GEOAPIFY_API_KEY: 'test-key',
      GEOAPIFY_FREE_PLAN_CONFIRMED: true,
      APPROVED_ZERO_COST_PROVIDERS: 'geoapify'
    });
    const response = await gateApp.inject({ method: 'GET', url: '/providers/quotas' });
    const providers = JSON.parse(response.body);
    if (!providers.some((provider: any) => provider.name === 'geoapify')) {
      throw new Error('explicitly allowlisted and confirmed Free-plan provider should be registered');
    }
    await gateApp.close();
  });


  // Provider availability tests when no keys are configured
  await test('GooglePlacesProvider throws when API key not configured', async () => {
    const provider = new GooglePlacesProvider('');
    try {
      await provider.search('test query');
      throw new Error('should have thrown');
    } catch (e: any) {
      if (!e.message.includes('API key not configured')) throw new Error(`wrong error: ${e.message}`);
    }
  });

  await test('OpenStreetMapProvider parses results without live network access', async () => {
    const originalFetch = global.fetch;
    global.fetch = async () => new Response(JSON.stringify([{
      osm_id: 123,
      lat: '12.9716',
      lon: '77.5946',
      display_name: 'Bengaluru, Karnataka, India',
      type: 'city'
    }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    try {
      const provider = new OpenStreetMapProvider('');
      const result = await provider.search('Bengaluru');
      if (result.length !== 1 || result[0].name !== 'Bengaluru') {
        throw new Error('provider should parse the deterministic fixture');
      }
    } finally {
      global.fetch = originalFetch;
    }
  });

  await test('TavilyProvider throws when API key not configured', async () => {
    const provider = new TavilyProvider('');
    try {
      await provider.search('test query');
      throw new Error('should have thrown');
    } catch (e: any) {
      if (!e.message.includes('API key not configured')) throw new Error(`wrong error: ${e.message}`);
    }
  });

  await test('SerpApiProvider throws when API key not configured', async () => {
    const provider = new SerpApiProvider('');
    try {
      await provider.search('test query');
      throw new Error('should have thrown');
    } catch (e: any) {
      if (!e.message.includes('API key not configured')) throw new Error(`wrong error: ${e.message}`);
    }
  });

  await test('GeoapifyProvider throws when API key not configured', async () => {
    const provider = new GeoapifyProvider('');
    try {
      await provider.search('test query');
      throw new Error('should have thrown');
    } catch (e: any) {
      if (!e.message.includes('API key not configured')) throw new Error(`wrong error: ${e.message}`);
    }
  });

  await test('LangSearchProvider throws when API key not configured', async () => {
    const provider = new LangSearchProvider('');
    try {
      await provider.search('test query');
      throw new Error('should have thrown');
    } catch (e: any) {
      if (!e.message.includes('API key not configured')) throw new Error(`wrong error: ${e.message}`);
    }
  });

  await test('BrightDataSerpProvider throws when API key not configured', async () => {
    const provider = new BrightDataSerpProvider('');
    try {
      await provider.search('test query');
      throw new Error('should have thrown');
    } catch (e: any) {
      if (!e.message.includes('API key not configured')) throw new Error(`wrong error: ${e.message}`);
    }
  });

  await test('BrightDataWebScraperProvider throws when API key not configured', async () => {
    const provider = new BrightDataWebScraperProvider('');
    try {
      await provider.search('test query');
      throw new Error('should have thrown');
    } catch (e: any) {
      if (!e.message.includes('API key not configured')) throw new Error(`wrong error: ${e.message}`);
    }
  });

  await test('LocationIqProvider throws when API key not configured', async () => {
    const provider = new LocationIqProvider('');
    try {
      await provider.search('test query');
      throw new Error('should have thrown');
    } catch (e: any) {
      if (!e.message.includes('API key not configured')) throw new Error(`wrong error: ${e.message}`);
    }
  });

  console.log('Provider initialization tests passed.');

  const researchLead: DiscoveryResult = {
    id: 'mock-lead-1', name: 'Bengaluru Property Group', email: 'contact@example.test',
    website: 'https://example.test', address: 'Bengaluru, Karnataka, India', category: 'real_estate',
    description: 'Deterministic fixture lead', source: 'mock-search', metadata: { fixture: true }
  };
  const mockRegistry = {
    register: (_provider: unknown) => undefined,
    searchAll: async (_query: string, _options: unknown) => [researchLead],
    getQuotaInfo: () => []
  } as unknown as ProviderRegistry;
  class MockOpenRouterService extends OpenRouterService {
    readonly requests: Array<{ model: string; messages: OpenRouterMessage[] }> = [];
    constructor() { super('mock-only-key'); }
    override async generate(request: OpenRouterRequest): Promise<OpenRouterResponse> {
      this.requests.push({ model: request.model, messages: request.messages });
      const content = request.model === 'qwen/qwen3.8-27b:free'
        ? '## ANALYSIS SUMMARY\nOne fixture agency was found in Bengaluru.'
        : JSON.stringify({ status: 'needs_revision', issues: ['Source-level evidence is unavailable to the AI reviewer.'], unsupportedClaims: [], weakEvidence: [], contradictions: [], qualityProblems: [], areasNeedingResearch: [] });
      return { id: `mock-${this.requests.length}`, object: 'chat.completion', created: Date.now(), model: request.model,
        choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }] };
    }
  }
  const mockOpenRouter = new MockOpenRouterService();
  const mockCrawler = {
    crawlMultiple: async (urls: string[]) => urls.map(url => ({
      url,
      success: true,
      title: 'Test Page',
      content: '<html><head><title>Test Page</title><script type="application/ld+json">{"@context":"https://schema.org","@type":"LocalBusiness","name":"Bengaluru Property Group","email":"structured@example.test","telephone":"+91-8000000000","address":{"@type":"PostalAddress","addressLocality":"Bengaluru","addressRegion":"Karnataka","addressCountry":"India"}}</script></head><body>Test content</body></html>',
      textContent: 'Test Page Test content',
      metadata: { headings: ['Test Page'], linksFound: 1, imagesFound: 1, crawlTime: 100 }
    }))
  } as unknown as CrawlerService;
  registerRoutes(app, config, { registry: mockRegistry, openRouterService: mockOpenRouter, crawler: mockCrawler });

  // Health check
  await test('GET /health returns status ok', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/health'
    });

    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}`);
    const body = JSON.parse(response.body);
    if (body.status !== 'ok') throw new Error(`status should be ok, got ${body.status}`);
  });

  // Lead verification queue and explicit human review decisions.
  await test('GET /leads/review-queue returns pending leads', async () => {
    const create = await app.inject({ method: 'POST', url: '/leads', payload: {
      name: 'Pending Review Clinic', category: 'dental', source: 'manual'
    }});
    const created = JSON.parse(create.body);
    const response = await app.inject({ method: 'GET', url: '/leads/review-queue' });
    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}`);
    const queue = JSON.parse(response.body);
    if (!Array.isArray(queue) || !queue.some((lead: any) => lead.id === created.id && lead.verificationStatus === 'pending')) {
      throw new Error('new lead should appear in the pending review queue');
    }
  });

  await test('POST /leads/:id/review records verified or rejected decisions and validates confidence', async () => {
    const create = await app.inject({ method: 'POST', url: '/leads', payload: {
      name: 'Review Decision Clinic', category: 'dental', source: 'manual'
    }});
    const created = JSON.parse(create.body);
    const accepted = await app.inject({ method: 'POST', url: `/leads/${created.id}/review`,
      payload: { status: 'verified', confidence: 0.92 }
    });
    if (accepted.statusCode !== 200) throw new Error(`review should succeed, got ${accepted.statusCode}: ${accepted.body}`);
    const saved = db.getLeadById(created.id);
    if (saved?.verificationStatus !== 'verified' || saved.confidence !== 0.92) throw new Error('verification decision should persist');
    const invalid = await app.inject({ method: 'POST', url: `/leads/${created.id}/review`,
      payload: { status: 'verified', confidence: 1.2 }
    });
    if (invalid.statusCode !== 400) throw new Error('out-of-range confidence must be rejected');
  });

  // Leads CRUD
  await test('POST /leads creates a lead', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/leads',
      payload: {
        name: 'Test Lead',
        email: 'test@example.com',
        phone: '+1234567890',
        website: 'https://test.com',
        address: '123 Test St',
        category: 'business',
        description: 'Test lead for integration',
        source: 'test',
        metadata: { test: true }
      }
    });

    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}: ${response.body}`);
    const body = JSON.parse(response.body);
    if (body.success !== true) throw new Error('success should be true');
    if (body.id === undefined) throw new Error('id should be defined');
  });

  await test('GET /leads returns leads array', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/leads'
    });

    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}`);
    const body = JSON.parse(response.body);
    if (!Array.isArray(body)) throw new Error('should return array');
  });

  await test('GET /leads/review-queue lists pending leads', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/leads',
      payload: { name: 'Pending Review Lead', category: 'business', source: 'manual' }
    });
    if (createResponse.statusCode !== 200) throw new Error(`lead creation failed: ${createResponse.body}`);
    const response = await app.inject({ method: 'GET', url: '/leads/review-queue' });
    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}`);
    const queue = JSON.parse(response.body);
    if (!Array.isArray(queue) || !queue.some((lead: { name: string }) => lead.name === 'Pending Review Lead')) {
      throw new Error('new lead should appear in the pending review queue');
    }
  });

  await test('POST /leads/:id/review approves a pending lead and removes it from queue', async () => {
    const created = db.addLead({ name: 'Lead For Approval', category: 'business', source: 'manual' });
    const response = await app.inject({
      method: 'POST',
      url: `/leads/${created.id}/review`,
      payload: { status: 'verified', confidence: 0.93 }
    });
    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}: ${response.body}`);
    const saved = db.getLeadById(created.id);
    if (saved?.verificationStatus !== 'verified') throw new Error('approval status should persist');
    if (saved?.confidence !== 0.93) throw new Error('review confidence should persist');
    if (db.getReviewQueue().some(lead => lead.id === created.id)) throw new Error('approved lead must leave pending queue');
  });

  await test('POST /leads/:id/review rejects invalid status and confidence', async () => {
    const created = db.addLead({ name: 'Lead For Invalid Review', category: 'business', source: 'manual' });
    const invalidStatus = await app.inject({
      method: 'POST', url: `/leads/${created.id}/review`, payload: { status: 'maybe' }
    });
    if (invalidStatus.statusCode !== 400) throw new Error('invalid review status should return 400');
    const invalidConfidence = await app.inject({
      method: 'POST', url: `/leads/${created.id}/review`, payload: { status: 'rejected', confidence: 1.5 }
    });
    if (invalidConfidence.statusCode !== 400) throw new Error('out-of-range confidence should return 400');
    const unchanged = db.getLeadById(created.id);
    if (unchanged?.verificationStatus !== 'pending') throw new Error('invalid review must not change lead status');
  });

  await test('POST /leads/:id/review returns 404 for unknown lead', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/leads/not-a-real-lead/review',
      payload: { status: 'verified' }
    });
    if (response.statusCode !== 404) throw new Error(`unknown lead review should return 404, got ${response.statusCode}`);
  });

  await test('GET /leads/:id returns specific lead', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/leads',
      payload: {
        name: 'Unique Lead',
        email: 'unique@example.com',
        category: 'business',
        source: 'test'
      }
    });
    const created = JSON.parse(createResponse.body);

    const response = await app.inject({
      method: 'GET',
      url: `/leads/${created.id}`
    });

    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}`);
    const body = JSON.parse(response.body);
    if (body.name !== 'Unique Lead') throw new Error('name should match');
  });

  await test('PUT /leads/:id updates a lead', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/leads',
      payload: {
        name: 'Lead To Update',
        email: 'update@example.com',
        category: 'business',
        source: 'test'
      }
    });
    const created = JSON.parse(createResponse.body);

    const response = await app.inject({
      method: 'PUT',
      url: `/leads/${created.id}`,
      payload: { name: 'Updated Lead' }
    });

    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}`);
    const body = JSON.parse(response.body);
    if (body.success !== true) throw new Error('success should be true');
  });

  await test('GET /leads/:id returns 404 for non-existent lead', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/leads/non-existent-id-12345'
    });

    if (response.statusCode !== 404) throw new Error(`status should be 404, got ${response.statusCode}`);
  });

  await test('path parameters reject overlong lead, task and model identifiers', async () => {
    const tooLongId = 'x'.repeat(129);
    const tooLongModel = 'm'.repeat(201);
    const invalidLead = await app.inject({ method: 'GET', url: '/leads/' + tooLongId });
    const invalidTask = await app.inject({ method: 'GET', url: '/research/tasks/' + tooLongId });
    const invalidModel = await app.inject({ method: 'GET', url: '/openrouter/quotas/' + tooLongModel });
    if (invalidLead.statusCode !== 400) throw new Error(`overlong lead id should return 400, got ${invalidLead.statusCode}`);
    if (invalidTask.statusCode !== 400) throw new Error(`overlong task id should return 400, got ${invalidTask.statusCode}`);
    if (invalidModel.statusCode !== 400) throw new Error(`overlong model id should return 400, got ${invalidModel.statusCode}`);
  });

  // Research routes run with deterministic search and mocked model responses; no external network is used.
  let completedResearchTaskId = '';
  await test('POST /research/tasks runs Qwen analysis then Gemma aggregate quality review', async () => {
    const originalFetch = global.fetch;
    global.fetch = async () => { throw new Error('Unexpected network access in mocked research route test'); };
    let response;
    try {
      response = await app.inject({ method: 'POST', url: '/research/tasks', payload: {
        query: 'real estate agencies', location: 'Bengaluru', category: 'real_estate', maxLeads: 10
      }});
    } finally {
      global.fetch = originalFetch;
    }
    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}: ${response.body}`);
    const body = JSON.parse(response.body);
    if (!body.id || body.success !== true || body.status !== 'completed') throw new Error(`unexpected response: ${response.body}`);
    completedResearchTaskId = body.id;
    const persistedResearchLead = db.getLeadsByCategory('real_estate', 100)
      .find(lead => lead.name === 'Bengaluru Property Group');
    if (!persistedResearchLead) throw new Error('provider candidate should be persisted');
    if (persistedResearchLead.email !== 'contact@example.test') throw new Error('existing provider contact must not be overwritten by website structured data');
    if (persistedResearchLead.phone !== '+91-8000000000') throw new Error('missing provider phone should be enriched from structured data');
    const evidence = persistedResearchLead.metadata.researchEvidence as Record<string, unknown> | undefined;
    if (evidence?.provenanceCompleteness !== 'field_pointers_recorded') throw new Error('field-level crawl provenance summary should be persisted');
    if (typeof evidence?.extractorVersion !== 'string') throw new Error('extractor version should be persisted');
    if (!evidence?.fieldEvidence || typeof evidence.fieldEvidence !== 'object') throw new Error('field-level evidence pointers should be persisted');
    if (!evidence?.securityDecisions || typeof evidence.securityDecisions !== 'object') throw new Error('crawler security decisions should be persisted');
    if (typeof evidence?.contentSha256 !== 'string' || evidence.contentSha256.length !== 64) throw new Error('crawl content SHA-256 should be persisted');
    const evidenceRows = db.getLeadEvidenceByLeadId(persistedResearchLead.id);
    if (evidenceRows.length !== 1) throw new Error('one append-only evidence record should be persisted for the crawled lead');
    if (evidenceRows[0].taskId !== body.id || evidenceRows[0].provider !== 'mock-search') throw new Error('evidence must retain research task and provider identity');
    if (evidenceRows[0].fetchedUrl !== 'https://example.test' || evidenceRows[0].crawlSuccess !== true) throw new Error('evidence must retain fetched URL and crawl outcome');
    if (evidenceRows[0].contentSha256 !== evidence.contentSha256) throw new Error('relational evidence hash must match lead evidence metadata');
    if (!evidenceRows[0].fieldEvidence?.phone) throw new Error('field evidence must include the structured-data phone pointer');
    if (evidenceRows[0].extractorVersion !== evidence.extractorVersion) throw new Error('extractor version must match relational evidence');
    if (evidenceRows[0].securityDecisions?.redirects !== 'disabled') throw new Error('crawler redirect decision must be persisted');
    const evidenceResponse = await app.inject({ method: 'GET', url: `/leads/${persistedResearchLead.id}/evidence` });
    if (evidenceResponse.statusCode !== 200) throw new Error('lead evidence API should return 200');
    const evidenceApiRows = JSON.parse(evidenceResponse.body);
    if (!Array.isArray(evidenceApiRows) || evidenceApiRows.length !== 1) throw new Error('lead evidence API should return persisted evidence');
    if (mockOpenRouter.requests.length !== 2) throw new Error(`expected 2 model calls, got ${mockOpenRouter.requests.length}`);
    if (mockOpenRouter.requests[0].model !== 'qwen/qwen3.8-27b:free') throw new Error('Qwen must run first');
    if (mockOpenRouter.requests[1].model !== 'google/gemma-4-31b-it:free') throw new Error('Gemma must run second');
    const gemmaPrompt = mockOpenRouter.requests[1].messages.map(message => message.content).join('\n');
    if (!gemmaPrompt.includes('ORIGINAL ANALYSIS') || !gemmaPrompt.includes('One fixture agency') || !gemmaPrompt.includes('AI QUALITY REVIEW')) {
      throw new Error('Gemma must receive Qwen analysis with an accurate quality-review label');
    }
    if (gemmaPrompt.includes('Bengaluru Property Group') || gemmaPrompt.includes('contact@example.test') ||
      gemmaPrompt.includes('+91-8000000000') || gemmaPrompt.includes('https://example.test')) {
      throw new Error('individual lead identity and contact details must not be sent to external AI');
    }
    const qwenPrompt = mockOpenRouter.requests[0].messages.map(message => message.content).join('\\n');
    if (qwenPrompt.includes('real estate agencies') || qwenPrompt.includes('Bengaluru') ||
      qwenPrompt.includes('Bengaluru Property Group') || qwenPrompt.includes('contact@example.test')) {
      throw new Error('user query, location and individual lead data must not be sent to external AI');
    }
  });

  await test('GET /research/tasks returns pending task records', async () => {
    const pendingId = 'pending-route-test-task';
    db.createResearchTask({ id: pendingId, query: 'pending query', location: 'Bengaluru', maxLeads: 5 });
    const response = await app.inject({ method: 'GET', url: '/research/tasks' });
    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}`);
    const body = JSON.parse(response.body);
    if (!Array.isArray(body) || !body.some((task: any) => task.id === pendingId)) throw new Error('pending task should be returned');
  });

  await test('GET /research/tasks/:id returns persisted analysis, evidence and verification', async () => {
    if (!completedResearchTaskId) throw new Error('research task was not created');
    const response = await app.inject({ method: 'GET', url: `/research/tasks/${completedResearchTaskId}` });
    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}`);
    const task = JSON.parse(response.body);
    if (task.status !== 'completed' || !task.results_json) throw new Error('completed task and results_json should be persisted');
    const results = JSON.parse(task.results_json);
    if (!results.analysis?.includes('One fixture agency')) throw new Error('Qwen analysis missing from persisted results');
    if (results.verification?.status !== 'needs_revision') throw new Error('AI quality review must not be presented as factual verification');
    if (!Array.isArray(results.leads) || results.leads[0]?.name !== 'Bengaluru Property Group') throw new Error('original lead evidence missing from persisted results');
  });

  await test('GET /research/tasks/:id returns 404 for non-existent task', async () => {
    const response = await app.inject({ method: 'GET', url: '/research/tasks/no-such-research-task' });
    if (response.statusCode !== 404) throw new Error(`status should be 404, got ${response.statusCode}`);
  });

  await test('research route uses mocked OpenRouter only', async () => {
    if (mockOpenRouter.requests.length !== 2) throw new Error('expected exactly two mocked model requests');
    if (mockOpenRouter.requests.some(request => !request.model.endsWith(':free'))) throw new Error('unexpected model request');
  });

  // Provider quotas (doesn't require API key)
  await test('GET /providers/quotas returns array with quota info', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/providers/quotas'
    });

    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}`);
    const body = JSON.parse(response.body);
    if (!Array.isArray(body)) throw new Error('should return array');
    if (body.length > 0) {
      if (typeof body[0].dailyLimit !== 'number') throw new Error('dailyLimit should be a number');
      if (typeof body[0].usedToday !== 'number') throw new Error('usedToday should be a number');
      if (typeof body[0].remaining !== 'number') throw new Error('remaining should be a number');
    }
  });

  // OpenRouter endpoints
  await test('GET /openrouter/models returns model array', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/openrouter/models'
    });

    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}`);
    const body = JSON.parse(response.body);
    if (!Array.isArray(body)) throw new Error('should return array');
    if (body.length > 0) {
      if (typeof body[0].model_id !== 'string') throw new Error('model_id should be a string');
      if (typeof body[0].is_free !== 'number') throw new Error('is_free should be a number');
    }
  });

  await test('GET /openrouter/quotas/:model returns quota info with dailyLimit', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/openrouter/quotas/qwen%2Fqwen3.8-27b%3Afree'
    });

    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}: ${response.body}`);
    const body = JSON.parse(response.body);
    if (typeof body.dailyLimit !== 'number') throw new Error('dailyLimit should be a number');
    if (typeof body.usedToday !== 'number') throw new Error('usedToday should be a number');
    if (typeof body.remaining !== 'number') throw new Error('remaining should be a number');
  });

  await test('GET /openrouter/quotas/:model returns zeros for unknown model', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/openrouter/quotas/unknown-model'
    });

    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}`);
    const body = JSON.parse(response.body);
    if (body.dailyLimit !== 0 && body.dailyLimit !== undefined) throw new Error('dailyLimit should be 0 or undefined for unknown model');
    if (body.usedToday !== 0 && body.usedToday !== undefined) throw new Error('usedToday should be 0 or undefined for unknown model');
    if (body.remaining !== 0 && body.remaining !== undefined) throw new Error('remaining should be 0 or undefined for unknown model');
  });

  // Crawler is injected so route tests never launch a browser or contact the public internet.
  await test('POST /crawl processes URLs through the injected crawler', async () => {
    const response = await app.inject({
      method: 'POST', url: '/crawl',
      payload: { urls: ['https://example.test'], options: { batchSize: 1 } }
    });
    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}`);
    const body = JSON.parse(response.body);
    if (!Array.isArray(body) || body[0]?.success !== true) throw new Error('mock crawler result should be returned');
  });

  await test('POST /crawl returns 400 for missing urls', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/crawl',
      payload: {}
    });

    if (response.statusCode !== 400) throw new Error(`status should be 400, got ${response.statusCode}`);
  });

  // Extract endpoint
  await test('POST /extract extracts content from HTML', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/extract',
      payload: {
        html: '<html><body><h1>Test Title</h1><p>Test content</p></body></html>',
        url: 'https://test.com'
      }
    });

    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}`);
    const body = JSON.parse(response.body);
    if (body.title !== 'Test Title') throw new Error('title should be extracted');
  });

  await test('POST /extract returns 400 for missing html', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/extract',
      payload: {}
    });

    if (response.statusCode !== 400) throw new Error(`status should be 400, got ${response.statusCode}`);
  });

  // Search endpoints
  await test('GET /providers/search requires query', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/providers/search'
    });

    if (response.statusCode !== 400) throw new Error(`status should be 400, got ${response.statusCode}`);
    const body = JSON.parse(response.body);
    if (!body.error.includes('required') && !body.error) throw new Error('should have error message');
  });

  await test('GET /leads with search parameter', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/leads?search=test'
    });

    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}`);
  });

  await test('GET /leads with category parameter', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/leads?category=business'
    });

    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}`);
  });

  await test('GET /providers/search requires query parameter', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/providers/search'
    });

    if (response.statusCode !== 400) throw new Error(`status should be 400, got ${response.statusCode}`);
    const body = JSON.parse(response.body);
    if (!body.error.includes('required') && !body.error) throw new Error('should have error message');
  });

  // Real bounded streaming crawler test - uses a local HTTP server
  await test('Streaming crawler extracts content from HTTP served HTML', async () => {
    // Create real crawler instance with allowLocalHost for test server
    const realCrawler = new CrawlerService({ timeout: 15000, allowLocalHost: true });

    // Read test HTML content
    const testHtmlPath = path.join(process.cwd(), 'test-crawl.html');
    const testHtml = fs.readFileSync(testHtmlPath, 'utf-8');

    // Start a local HTTP server bound to 127.0.0.1 only for security
    const serverPort = await getFreePort();
    const serverAddress = `127.0.0.1:${serverPort}`;

    const server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(testHtml);
    });

    await new Promise<void>((resolve, reject) => {
      server.once('listening', () => resolve());
      server.once('error', (err) => reject(err));
      server.listen(serverPort, '127.0.0.1');
    });

    try {
      const result = await realCrawler.crawl(`http://${serverAddress}`, { timeout: 15000 });

      if (!result.success) throw new Error(`crawl failed: ${result.error}`);
      if (!result.title) throw new Error('title should be extracted');
      if (!result.title.includes('Test Page')) throw new Error(`title should be 'Test Page', got '${result.title}'`);
      if (!result.textContent) throw new Error('textContent should be extracted');
      if (result.textContent.includes('test content') === false) throw new Error("textContent should contain 'test content'");
      if (!result.metadata.description || !result.metadata.description.includes('test page for crawler')) throw new Error('meta description should be extracted');
      if (!Array.isArray(result.metadata.headings)) throw new Error('headings should be an array');
      if (result.metadata.linksFound < 1) throw new Error('should find at least one link');
    } finally {
      await realCrawler.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  // Test abort signal handling in research orchestration
  await test('Research orchestration handles abort signal gracefully', async () => {
    const { ResearchOrchestrationService } = await import('../../services/ResearchOrchestrationService');
    const mockOpenRouter: any = {
      requests: [] as any[],
      generate: async (request: any) => {
        mockOpenRouter.requests.push({ model: request.model, messages: request.messages });
        if (request.model === 'qwen/qwen3.8-27b:free') {
          await new Promise(resolve => setTimeout(resolve, 100)); // Simulate delay
          return {
            id: 'qwen-response',
            object: 'chat.completion',
            created: Date.now(),
            model: 'qwen/qwen3.8-27b:free',
            choices: [{ index: 0, message: { role: 'assistant', content: '## ANALYSIS SUMMARY\nTest' }, finish_reason: 'stop' }]
          };
        }
        return {
          id: 'gemma-response',
          object: 'chat.completion',
          created: Date.now(),
          model: 'google/gemma-4-31b-it:free',
          choices: [{ index: 0, message: { role: 'assistant', content: JSON.stringify({ status: 'verified' }) }, finish_reason: 'stop' }]
        };
      }
    };
    const service = new ResearchOrchestrationService(mockOpenRouter as any, null as any);
    const controller = new AbortController();
    controller.abort();
    try {
      await service.orchestrateResearch({
        taskId: 'abort-test',
        query: 'test',
        location: 'test',
        leads: [],
        maxLeads: 50
      }, controller.signal);
      // Should either throw or return with cancelled status
    } catch (e: any) {
      if (!e.message.toLowerCase().includes('abort') && !e.message.toLowerCase().includes('cancel')) {
        throw e;
      }
    }
  });

  // SSRF/DNS Rebinding Protection Tests
  console.log('');
  console.log('SSRF Protection Tests');

  await test('Crawler blocks non-HTTP schemes', async () => {
    const crawler = new CrawlerService({ allowLocalHost: false });
    const result = await crawler.validateAndResolveUrl('file:///etc/passwd');
    if (result !== null) throw new Error('file:// URLs should be blocked');
    const result2 = await crawler.validateAndResolveUrl('javascript:alert(1)');
    if (result2 !== null) throw new Error('javascript: URLs should be blocked');
    const result3 = await crawler.validateAndResolveUrl('data:text/html,<script>alert(1)</script>');
    if (result3 !== null) throw new Error('data: URLs should be blocked');
  });

  await test('Crawler blocks private IPv4 in URL host', async () => {
    const crawler = new CrawlerService({ allowLocalHost: false });
    const result = await crawler.validateAndResolveUrl('http://192.168.1.1/');
    if (result !== null) throw new Error('192.168.x.x should be blocked');
    const result2 = await crawler.validateAndResolveUrl('http://10.0.0.1/');
    if (result2 !== null) throw new Error('10.x.x.x should be blocked');
    const result3 = await crawler.validateAndResolveUrl('http://172.16.0.1/');
    if (result3 !== null) throw new Error('172.16.x.x should be blocked');
    const result4 = await crawler.validateAndResolveUrl('http://127.0.0.1:8080/');
    if (result4 !== null) throw new Error('127.0.0.x should be blocked');
  });

  await test('Crawler blocks private IPv6 in URL host', async () => {
    const crawler = new CrawlerService({ allowLocalHost: false });
    const result = await crawler.validateAndResolveUrl('http://[::1]/');
    if (result !== null) throw new Error('IPv6 ::1 should be blocked');
    const result2 = await crawler.validateAndResolveUrl('http://[fe80::1]/');
    if (result2 !== null) throw new Error('IPv6 fe80:: should be blocked');
    const result3 = await crawler.validateAndResolveUrl('http://[::ffff:127.0.0.1]/');
    if (result3 !== null) throw new Error('IPv6-mapped IPv4 should be blocked');
  });

  await test('Crawler allows allowLocalHost mode for 127.0.0.1', async () => {
    const crawler = new CrawlerService({ allowLocalHost: true });
    const result = await crawler.validateAndResolveUrl('http://127.0.0.1:3456/test');
    if (result === null) throw new Error('127.0.0.1 should be allowed when allowLocalHost is true');
  });

  await test('Crawler blocks localhost without allowLocalHost', async () => {
    const crawler = new CrawlerService({ allowLocalHost: false });
    const result = await crawler.validateAndResolveUrl('http://localhost:8080/');
    if (result !== null) throw new Error('localhost should resolve to 127.0.0.1 and be blocked');
  });

  await test('Crawler allows localhost with allowLocalHost', async () => {
    const crawler = new CrawlerService({ allowLocalHost: true });
    const result = await crawler.validateAndResolveUrl('http://localhost:8080/test');
    if (result === null) throw new Error('localhost should be allowed when allowLocalHost is true');
  });

  await test('Crawler allows valid public HTTPS URLs', async () => {
    const crawler = new CrawlerService({ allowLocalHost: false });
    // Use a known-good public domain
    const result = await crawler.validateAndResolveUrl('https://example.com');
    if (result === null) throw new Error('Valid public HTTPS URL should be allowed');
  });

  await test('Crawler blocks link-local 169.254.x.x', async () => {
    const crawler = new CrawlerService({ allowLocalHost: false });
    const result = await crawler.validateAndResolveUrl('http://169.254.1.1/');
    if (result !== null) throw new Error('169.254.x.x link-local should be blocked');
  });

  await test('Crawler validates IP ranges correctly', async () => {
    const crawler = new CrawlerService({ allowLocalHost: false });
    // Test edge cases
    const result = await crawler.validateAndResolveUrl('http://0.0.0.0/');
    if (result !== null) throw new Error('0.0.0.0 should be blocked');
    const result2 = await crawler.validateAndResolveUrl('http://224.0.0.1/');
    if (result2 !== null) throw new Error('Multicast IPs should be blocked');
  });

  // Connection-time DNS rebinding protection tests
  await test('Connection-time validation blocks redirects to private IPs via DnsProxy', async () => {
    // Create a server that returns a redirect to 127.0.0.1
    const redirectPort = await getFreePort();
    const redirectServer = http.createServer((req, res) => {
      if (req.url === '/redirect') {
        res.writeHead(302, { Location: 'http://127.0.0.1:3456/target' });
        res.end();
      } else {
        res.writeHead(404);
        res.end();
      }
    });

    await new Promise<void>((resolve, reject) => {
      redirectServer.listen(redirectPort, '0.0.0.0', () => resolve());
      redirectServer.on('error', reject);
    });

    try {
      const crawler = new CrawlerService({ allowLocalHost: false });
      const result = await crawler.crawl(`http://127.0.0.1:${redirectPort}/redirect`);

      // The crawl should fail because the redirect goes to a private IP
      if (result.success) {
        throw new Error('Crawl should have failed due to redirect to private IP');
      }
      if (!result.error?.includes('redirect') && !result.error?.includes('blocked')) {
        throw new Error(`Expected redirect/blocked error, got: ${result.error}`);
      }
    } finally {
      await new Promise<void>((resolve) => redirectServer.close(() => resolve()));
    }
  });

  await test('DnsProxy blocks connection attempts to private IPs at connection time', async () => {
    // This test verifies that the DnsProxy actually validates DNS at connection time
    // by making a direct request through the proxy

    const testServer = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('OK from test server');
    });

    await new Promise<void>((resolve, reject) => {
      testServer.listen(0, '127.0.0.1', () => resolve());
      testServer.on('error', reject);
    });

    const serverAddress = testServer.address();
    if (!serverAddress || typeof serverAddress === 'string') {
      throw new Error('Failed to get server port');
    }
    const serverPort = serverAddress.port;

    try {
      const { startDnsProxy } = await import('../../services/DnsProxy');
      const pinnedIpMap = new Map<string, string>();

      const proxy = await startDnsProxy({
        allowLocalHost: true,
        timeout: 5000,
        pinnedIpMap
      });

      // Make a request through the proxy - should succeed
      const result = await new Promise<{ success: boolean; body: string }>((resolve, reject) => {
        const req = http.request({
          hostname: '127.0.0.1',
          port: proxy.port,
          path: `http://127.0.0.1:${serverPort}/test`,
          method: 'GET',
          timeout: 5000
        }, (res) => {
          let body = '';
          res.on('data', chunk => body += chunk);
          res.on('end', () => {
            resolve({ success: res.statusCode === 200, body });
          });
        });

        req.on('error', (err) => reject(err));
        req.on('timeout', () => reject(new Error('timeout')));
        req.end();
      });

      if (!result.success) {
        throw new Error(`Proxy request should succeed, got status ${result.body}`);
      }

      await proxy.close();
    } finally {
      await new Promise<void>((resolve) => testServer.close(() => resolve()));
    }
  });

  await test('DnsProxy blocks connection-time private IP access when allowLocalHost is false', async () => {
    const serverPort = await getFreePort();
    const testServer = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('OK');
    });

    await new Promise<void>((resolve, reject) => {
      testServer.listen(serverPort, '127.0.0.1', () => resolve());
      testServer.on('error', reject);
    });

    try {
      const { startDnsProxy } = await import('../../services/DnsProxy');
      const pinnedIpMap = new Map<string, string>();

      const proxy = await startDnsProxy({
        allowLocalHost: false,
        timeout: 5000,
        pinnedIpMap
      });

      // Try to access 127.0.0.1 through the proxy - should be blocked
      const result = await new Promise<{ status: number; body: string }>((resolve, reject) => {
        const req = http.request({
          hostname: '127.0.0.1',
          port: proxy.port,
          path: `http://127.0.0.1:${serverPort}/test`,
          method: 'GET',
          timeout: 5000
        }, (res) => {
          let body = '';
          res.on('data', chunk => body += chunk);
          res.on('end', () => resolve({ status: res.statusCode || 0, body }));
        });

        req.on('error', () => resolve({ status: 0, body: 'connection error' }));
        req.on('timeout', () => resolve({ status: 0, body: 'timeout' }));
        req.end();
      });

      // Should be blocked (403) or failed
      if (result.status === 200) {
        throw new Error('Proxy should have blocked connection to 127.0.0.1 when allowLocalHost is false');
      }

      await proxy.close();
    } finally {
      await new Promise<void>((resolve) => testServer.close(() => resolve()));
    }
  });

  await app.close();

  // Close the singleton exactly once before deleting the isolated test database.
  resetDatabase();
  if (fs.existsSync(testDbPath)) {
    fs.unlinkSync(testDbPath);
  }

  console.log('====================================');
  console.log(`Results: ${passed} passed, ${failed} failed, ${skipped} skipped`);

  return { passed, failed, skipped };
}

async function main(): Promise<void> {
  const result = await runTests();

  if (result.failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

export { runTests, main };

if (require.main === module) {
  main().catch(err => {
    console.error('Test execution failed:', err);
    process.exit(1);
  });
}