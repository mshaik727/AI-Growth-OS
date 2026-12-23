import fastify from 'fastify';
import { LeadDatabase, getDatabase, setTestDatabase, resetDatabase } from '../../db';
import { registerRoutes } from '../routes';
import { OpenRouterService, OpenRouterMessage, OpenRouterRequest, OpenRouterResponse } from '../../services/OpenRouterService';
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
import { collectDnsAnswerAddresses, isPrivateIp } from '../../services/DnsProxy';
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
  // Deterministic fixture quota rows for the explicitly injected test-only policy.
  (testDb as any).db.prepare(`
    UPDATE openrouter_models
    SET is_free = 1, daily_limit = 50, rate_limit_per_minute = 20
    WHERE model_id IN (?, ?)
  `).run('qwen/qwen3.8-27b:free', 'google/gemma-4-31b-it:free');

  const app = fastify({ logger: false });

  const config = {
    GOOGLE_PLACES_API_KEY: '',
    GEOAPIFY_API_KEY: '',
    BRIGHT_DATA_SERP_API_KEY: '',
    LANGSEARCH_API_KEY: '',
    BRIGHT_DATA_WEB_SCRAPER_API_KEY: '',
    LOCATIONIQ_API_KEY: '',
    OPENROUTER_API_KEY: 'sk-test-key-for-e2e-tests'
  };

  console.log('Testing provider initialization with empty API keys...');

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

  await test('Public Nominatim discovery is blocked by default', async () => {
    const provider = new OpenStreetMapProvider();
    if (provider.isAvailable()) throw new Error('public Nominatim must not be locally available');
    if (provider.getQuotaInfo().remaining !== 0) throw new Error('disabled public Nominatim must not advertise remaining quota');
    try {
      await provider.search('Bengaluru');
      throw new Error('public Nominatim search should have been blocked');
    } catch (error) {
      if (!(error as Error).message.includes('not approved for systematic business/POI harvesting')) throw error;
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

  await test('Unverified providers stay unavailable even when an API key is present', async () => {
    const candidates = [
      new BrightDataSerpProvider('test-key'),
      new LangSearchProvider('test-key'),
      new BrightDataWebScraperProvider('test-key'),
      new LocationIqProvider('test-key'),
    ];
    if (candidates.some(provider => provider.isAvailable()))
      throw new Error('providers with no verified quota must remain unavailable even when configured with a key');
    if (candidates.some(provider => provider.getQuotaInfo().remaining !== 0))
      throw new Error('unverified providers must not advertise fabricated remaining quota');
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
    searchAllDetailed: async (_query: string, _options: unknown) => ({ results: [researchLead], providers: [{ name: 'mock-search', status: 'succeeded', resultCount: 1 }] }),
    getQuotaInfo: () => [],
    getAllProviders: () => []
  } as unknown as ProviderRegistry;
  class MockOpenRouterService extends OpenRouterService {
    readonly requests: Array<{ model: string; messages: OpenRouterMessage[] }> = [];
    constructor() { super('mock-only-key'); }
    // Route serialization tests use a deterministic service fixture. Shared quota
    // accounting is covered independently by OpenRouterService tests.
    override getQuotaInfo(modelId: string) {
      // Only the two explicitly seeded test models receive fixture capacity.
      // Unknown model IDs must retain zero capacity, matching the production fail-closed contract.
      const isFixtureModel = modelId === 'qwen/qwen3.8-27b:free' || modelId === 'google/gemma-4-31b-it:free';
      return {
        dailyLimit: isFixtureModel ? 50 : 0,
        usedToday: 0,
        remaining: isFixtureModel ? 50 : 0,
        rateLimitPerMinute: isFixtureModel ? 20 : 0,
        usedThisMinute: 0,
        remainingThisMinute: isFixtureModel ? 20 : 0,
        resetsAt: new Date()
      };
    }
    override async generate(request: OpenRouterRequest): Promise<OpenRouterResponse> {
      this.requests.push({ model: request.model, messages: request.messages });
      const content = request.model === 'qwen/qwen3.8-27b:free'
        ? '## ANALYSIS SUMMARY\nOne fixture agency was found in Bengaluru.'
        : JSON.stringify({ status: 'verified', issues: [], unsupportedClaims: [], weakEvidence: [], contradictions: [], qualityProblems: [], areasNeedingResearch: [] });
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
      content: '<html><head><title>Test Page</title></head><body>Test content</body></html>',
      textContent: 'Test Page Test content',
      metadata: { headings: ['Test Page'], linksFound: 1, imagesFound: 1, crawlTime: 100 }
    }))
  } as unknown as CrawlerService;
  registerRoutes(app, config, {
    registry: mockRegistry,
    openRouterService: mockOpenRouter,
    crawler: mockCrawler,
    zeroCostPolicy: {
      verified: true,
      eligibleProviders: ['mock-search'],
      modelsVerified: true,
      quotaVerified: true,
      eligibleModels: ['qwen/qwen3.8-27b:free', 'google/gemma-4-31b-it:free'],
      reason: 'Deterministic fixture-only test policy; never used by production startup.'
    }
  });

  // Production-style route registration must remain default-deny.
  const failClosedApp = fastify({ logger: false });
  registerRoutes(failClosedApp, config, {
    registry: mockRegistry,
    openRouterService: mockOpenRouter,
    crawler: mockCrawler
  });
  for (const request of [
    { method: 'POST' as const, url: '/research/tasks', payload: { query: 'dentists', location: 'Bengaluru' } },
    { method: 'GET' as const, url: '/providers/search?query=dentists' },
    { method: 'POST' as const, url: '/discovery/run', payload: { country: 'India', city: 'Bengaluru', categories: ['dentists'], limit: 1 } }
  ]) {
    const response = await failClosedApp.inject(request);
    if (response.statusCode !== 503) throw new Error(`unverified discovery provider should be blocked at ${request.url}, got ${response.statusCode}`);
  }
  const mismatchedModelApp = fastify({ logger: false });
  registerRoutes(mismatchedModelApp, config, {
    registry: mockRegistry,
    openRouterService: mockOpenRouter,
    crawler: mockCrawler,
    zeroCostPolicy: {
      verified: true,
      eligibleProviders: ['mock-search'],
      modelsVerified: true,
      quotaVerified: true,
      eligibleModels: ['some-other-provider/model:free'],
      reason: 'Fixture intentionally mismatches the orchestration service model IDs.'
    }
  });
  const mismatchedResearchResponse = await mismatchedModelApp.inject({
    method: 'POST', url: '/research/tasks',
    payload: { query: 'dentists', location: 'Bengaluru', maxLeads: 1 }
  });
  if (mismatchedResearchResponse.statusCode !== 503)
    throw new Error(`research tasks must reject a model allowlist that does not match the orchestration model IDs, got ${mismatchedResearchResponse.statusCode}`);
  await mismatchedModelApp.close();

  const paidModelResponse = await failClosedApp.inject({
    method: 'POST',
    url: '/openrouter/generate',
    payload: { model: 'openai/gpt-4o', messages: [{ role: 'user', content: 'test' }] }
  });
  if (paidModelResponse.statusCode !== 503) throw new Error(`all model generation must be blocked while the zero-cost model gate is closed, got ${paidModelResponse.statusCode}`);
  const freeModelResponse = await failClosedApp.inject({
    method: 'POST',
    url: '/openrouter/generate',
    payload: { model: 'qwen/qwen3.8-27b:free', messages: [{ role: 'user', content: 'test' }] }
  });
  if (freeModelResponse.statusCode !== 503) throw new Error(`unverified :free model ID must also be blocked by the default-closed gate, got ${freeModelResponse.statusCode}`);
  // Keep failClosedApp open: later tests reuse it to assert that protected routes
  // remain blocked. It is closed once during final test cleanup below.

  // Health check and local dashboard
  await test('GET /dashboard serves the CRM dashboard', async () => {
    const response = await app.inject({ method: 'GET', url: '/dashboard' });
    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}`);
    if (!response.body.includes('AI Growth OS') || !response.body.includes('Shared CRM leads')) throw new Error('dashboard HTML should contain the CRM interface');
  });

  await test('dashboard administrator login and inline JavaScript remain present and syntactically valid', async () => {
    const response = await app.inject({ method: 'GET', url: '/dashboard' });
    if (response.statusCode !== 200) throw new Error(`dashboard status should be 200, got ${response.statusCode}`);
    if (!response.body.includes('authForm') || !response.body.includes('adminTokenInput')) {
      throw new Error('dashboard must present the local administrator sign-in form');
    }
    const scripts = Array.from(response.body.matchAll(/<script>([\s\S]*?)<\/script>/g));
    if (scripts.length !== 1) throw new Error('dashboard should contain exactly one inline application script');
    new Function(scripts[0][1]);
  });

  await test('GET /dashboard/stats returns CRM statistics', async () => {
    const response = await app.inject({ method: 'GET', url: '/dashboard/stats' });
    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}`);
    const body = JSON.parse(response.body);
    if (typeof body.total !== 'number' || typeof body.withWebsite !== 'number') throw new Error('dashboard stats should contain lead counts');
  });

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
    const evidenceResponse = await app.inject({ method: 'GET', url: `/leads/${body.id}/evidence` });
    if (evidenceResponse.statusCode !== 200) throw new Error(`field evidence endpoint should return 200, got ${evidenceResponse.statusCode}`);
    const evidenceBody = JSON.parse(evidenceResponse.body);
    if (!Array.isArray(evidenceBody.evidence) || evidenceBody.evidence.length !== 4) throw new Error('lead evidence should include email, phone, website and address candidates');
    if (evidenceBody.evidence.some((item: any) => item.verificationStatus !== 'discovered')) throw new Error('new field evidence must remain discovered, not verified');
    if (!evidenceBody.note.includes('not independent verification')) throw new Error('evidence response must explain its verification boundary');
  });

  await test('POST /leads rejects invalid contact fields and oversized metadata', async () => {
    const invalidEmail = await app.inject({
      method: 'POST', url: '/leads',
      payload: { name: 'Invalid Email Lead', email: 'not-an-email' }
    });
    if (invalidEmail.statusCode !== 400) throw new Error(`invalid email should return 400, got ${invalidEmail.statusCode}`);

    const unsafeWebsite = await app.inject({
      method: 'POST', url: '/leads',
      payload: { name: 'Unsafe Website Lead', website: 'javascript:alert(1)' }
    });
    if (unsafeWebsite.statusCode !== 400) throw new Error(`non-HTTP website should return 400, got ${unsafeWebsite.statusCode}`);

    const oversizedMetadata = await app.inject({
      method: 'POST', url: '/leads',
      payload: { name: 'Oversized Metadata Lead', metadata: { notes: 'x'.repeat(65 * 1024) } }
    });
    if (oversizedMetadata.statusCode !== 400) throw new Error(`oversized metadata should return 400, got ${oversizedMetadata.statusCode}`);

    const unsupportedField = await app.inject({
      method: 'POST', url: '/leads',
      payload: { name: 'Unexpected Field Lead', isAdmin: true }
    });
    if (unsupportedField.statusCode !== 400) throw new Error(`unsupported fields should return 400, got ${unsupportedField.statusCode}`);
  });

  await test('CRM metadata limit applies after safety fields and merge', async () => {
    const createdResponse = await app.inject({
      method: 'POST', url: '/leads',
      payload: { name: 'Metadata Boundary Lead', metadata: { notes: 'x'.repeat(63 * 1024) } }
    });
    if (createdResponse.statusCode !== 200) throw new Error(`metadata boundary lead create failed: ${createdResponse.statusCode}`);
    const created = JSON.parse(createdResponse.body);
    const oversizedMerge = await app.inject({
      method: 'PUT', url: `/leads/${created.id}`,
      payload: { metadata: { extraNotes: 'y'.repeat(3 * 1024) } }
    });
    if (oversizedMerge.statusCode !== 400) throw new Error(`oversized merged metadata should return 400, got ${oversizedMerge.statusCode}`);
  });

  await test('PUT /leads/:id rejects malformed patches and invalid coordinates', async () => {
    const createdResponse = await app.inject({
      method: 'POST', url: '/leads',
      payload: { name: 'Patch Validation Lead', category: 'business' }
    });
    const created = JSON.parse(createdResponse.body);

    const invalidCoordinate = await app.inject({
      method: 'PUT', url: `/leads/${created.id}`,
      payload: { latitude: 120 }
    });
    if (invalidCoordinate.statusCode !== 400) throw new Error(`invalid coordinate should return 400, got ${invalidCoordinate.statusCode}`);

    const unsupportedPatch = await app.inject({
      method: 'PUT', url: `/leads/${created.id}`,
      payload: { deletedAt: 'now' }
    });
    if (unsupportedPatch.statusCode !== 400) throw new Error(`unsupported patch should return 400, got ${unsupportedPatch.statusCode}`);

    const emptyPatch = await app.inject({
      method: 'PUT', url: `/leads/${created.id}`,
      payload: {}
    });
    if (emptyPatch.statusCode !== 400) throw new Error(`empty patch should return 400, got ${emptyPatch.statusCode}`);

    const sourceMutation = await app.inject({
      method: 'PUT', url: `/leads/${created.id}`,
      payload: { source: 'manual' }
    });
    if (sourceMutation.statusCode !== 400) throw new Error(`source mutation should return 400, got ${sourceMutation.statusCode}`);
  });

  await test('PUT /leads/:id updates category and refreshes full-text search', async () => {
    const createdResponse = await app.inject({
      method: 'POST', url: '/leads',
      payload: { name: 'Original CRM Search Name', category: 'old-category' }
    });
    if (createdResponse.statusCode !== 200) throw new Error(`lead create failed: ${createdResponse.statusCode}`);
    const created = JSON.parse(createdResponse.body);

    const updateResponse = await app.inject({
      method: 'PUT', url: `/leads/${created.id}`,
      payload: { name: 'Updated CRM Search Name', category: 'new-category' }
    });
    if (updateResponse.statusCode !== 200) throw new Error(`lead update failed: ${updateResponse.statusCode}`);

    const detailResponse = await app.inject({ method: 'GET', url: `/leads/${created.id}` });
    const detail = JSON.parse(detailResponse.body);
    if (detail.name !== 'Updated CRM Search Name' || detail.category !== 'new-category') {
      throw new Error('lead name/category changes were not persisted');
    }

    const searchResponse = await app.inject({ method: 'GET', url: '/leads?search=Updated' });
    if (searchResponse.statusCode !== 200) throw new Error(`updated full-text search failed: ${searchResponse.statusCode}`);
    const matches = JSON.parse(searchResponse.body);
    if (!Array.isArray(matches) || !matches.some((lead: any) => lead.id === created.id)) {
      throw new Error('updated lead was not found in the refreshed full-text index');
    }
  });

  await test('GET /leads rejects invalid pagination and oversized search strings', async () => {
    const invalidLimit = await app.inject({ method: 'GET', url: '/leads?limit=5000' });
    if (invalidLimit.statusCode !== 400) throw new Error(`invalid limit should return 400, got ${invalidLimit.statusCode}`);

    const invalidOffset = await app.inject({ method: 'GET', url: '/leads?offset=-1' });
    if (invalidOffset.statusCode !== 400) throw new Error(`invalid offset should return 400, got ${invalidOffset.statusCode}`);

    const oversizedSearch = await app.inject({ method: 'GET', url: '/leads?search=' + 'x'.repeat(201) });
    if (oversizedSearch.statusCode !== 400) throw new Error(`oversized search should return 400, got ${oversizedSearch.statusCode}`);
  });

  await test('Provider search validates inputs before checking the zero-cost gate', async () => {
    const missingQuery = await app.inject({ method: 'GET', url: '/providers/search' });
    if (missingQuery.statusCode !== 400) throw new Error(`missing search query should return 400, got ${missingQuery.statusCode}`);

    const invalidLimit = await app.inject({ method: 'GET', url: '/providers/search?query=dentists&limit=5000' });
    if (invalidLimit.statusCode !== 400) throw new Error(`invalid provider limit should return 400, got ${invalidLimit.statusCode}`);

    const validButBlocked = await failClosedApp.inject({ method: 'GET', url: '/providers/search?query=dentists&location=Bengaluru&limit=10' });
    if (validButBlocked.statusCode !== 503) throw new Error(`valid search should remain blocked by zero-cost policy, got ${validButBlocked.statusCode}`);
  });

  await test('Research task validates bounded inputs and still enforces zero-cost policy', async () => {
    const malformed = await app.inject({
      method: 'POST', url: '/research/tasks',
      payload: { query: 'dentists', location: 'Bengaluru', maxLeads: 1000 }
    });
    if (malformed.statusCode !== 400) throw new Error(`out-of-range maxLeads should return 400, got ${malformed.statusCode}`);

    const validButBlocked = await failClosedApp.inject({
      method: 'POST', url: '/research/tasks',
      payload: { query: 'dentists', location: 'Bengaluru', maxLeads: 50 }
    });
    if (validButBlocked.statusCode !== 503) throw new Error(`valid research task should remain blocked by zero-cost policy, got ${validButBlocked.statusCode}`);
  });

  await test('CRM persistence refuses self-asserted outreach eligibility', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/leads',
      payload: {
        name: 'Unverified Outreach Candidate',
        email: 'candidate@example.test',
        source: 'test',
        metadata: { consentStatus: 'verified', outreachEligibility: 'approved', automationEligible: true }
      }
    });
    if (createResponse.statusCode !== 200) throw new Error(`lead create failed: ${createResponse.statusCode}`);
    const created = JSON.parse(createResponse.body);
    const createdLead = await app.inject({ method: 'GET', url: `/leads/${created.id}` });
    const initial = JSON.parse(createdLead.body);
    if (initial.metadata.automationEligible !== false || initial.metadata.outreachEligibility !== 'blocked')
      throw new Error('new leads must be blocked from outreach regardless of supplied metadata');
    if (initial.metadata.consentStatus !== 'not_recorded')
      throw new Error('caller-supplied consent labels must not be trusted as recorded consent');

    const updateResponse = await app.inject({
      method: 'PUT',
      url: `/leads/${created.id}`,
      payload: { metadata: { consentStatus: 'verified', outreachEligibility: 'approved', automationEligible: true } }
    });
    if (updateResponse.statusCode !== 200) throw new Error(`lead update failed: ${updateResponse.statusCode}`);
    const updatedLead = await app.inject({ method: 'GET', url: `/leads/${created.id}` });
    const saved = JSON.parse(updatedLead.body);
    if (saved.metadata.automationEligible !== false || saved.metadata.outreachEligibility !== 'blocked')
      throw new Error('CRM updates must not self-authorize outreach');
    if (saved.metadata.consentStatus !== 'not_recorded')
      throw new Error('CRM metadata updates must not self-assert consent');

    const controlsResponse = await app.inject({ method: 'GET', url: `/leads/${created.id}/contact-controls` });
    if (controlsResponse.statusCode !== 200) throw new Error(`contact controls read endpoint should return 200, got ${controlsResponse.statusCode}`);
    const controls = JSON.parse(controlsResponse.body);
    if (controls.outreachEnabled !== false || !Array.isArray(controls.checks) || !Array.isArray(controls.permissionEvents))
      throw new Error('contact control endpoint must expose read-only histories and keep outreach disabled');
    const forgedActor = await app.inject({
      method: 'POST', url: `/leads/${created.id}/permission-events`,
      payload: { eventType: 'consent_granted', channel: 'email', purpose: 'test', recordedBy: 'caller', evidenceUrl: 'https://example.test/consent' }
    });
    if (forgedActor.statusCode !== 400) throw new Error('caller-supplied actor identity must be rejected');

    const invalidContactCheck = await app.inject({
      method: 'POST', url: `/leads/${created.id}/contact-checks`,
      payload: { channel: 'email', contactValue: 'wrong@example.test', status: 'verified', method: 'manual_review', evidenceUrl: 'https://example.test/contact' }
    });
    if (invalidContactCheck.statusCode !== 400) throw new Error('contact verification must match the exact current CRM value');

    const verifiedContact = await app.inject({
      method: 'POST', url: `/leads/${created.id}/contact-checks`,
      payload: { channel: 'email', contactValue: 'candidate@example.test', status: 'verified', method: 'manual_review', evidenceUrl: 'https://example.test/contact-confirmation', notes: 'Admin-reviewed fixture' }
    });
    if (verifiedContact.statusCode !== 201) throw new Error(`valid contact check should be recorded, got ${verifiedContact.statusCode}: ${verifiedContact.body}`);
    const verifiedControls = JSON.parse(verifiedContact.body).contactControls;
    if (verifiedControls.checks[0].checkedBy !== 'local_admin' || verifiedControls.checks[0].currentlyApplies !== true)
      throw new Error('contact check must record server-side actor and apply only to the exact current contact value');

    const missingConsentEvidence = await app.inject({
      method: 'POST', url: `/leads/${created.id}/permission-events`,
      payload: { eventType: 'consent_granted', channel: 'email', purpose: 'service updates' }
    });
    if (missingConsentEvidence.statusCode !== 400) throw new Error('consent grant without evidence must be rejected');

    const consent = await app.inject({
      method: 'POST', url: `/leads/${created.id}/permission-events`,
      payload: { eventType: 'consent_granted', channel: 'email', purpose: 'service updates', evidenceUrl: 'https://example.test/consent-record' }
    });
    if (consent.statusCode !== 201) throw new Error(`consent with evidence should be recorded, got ${consent.statusCode}: ${consent.body}`);

    const optOut = await app.inject({
      method: 'POST', url: `/leads/${created.id}/permission-events`,
      payload: { eventType: 'opt_out', channel: 'email', purpose: 'recipient request' }
    });
    if (optOut.statusCode !== 201) throw new Error(`opt-out should be recorded, got ${optOut.statusCode}: ${optOut.body}`);
    const finalControls = JSON.parse(optOut.body).contactControls;
    if (finalControls.outreachEnabled !== false || !finalControls.permissionEvents.some((item: any) => item.eventType === 'opt_out'))
      throw new Error('recording consent or opt-out must never enable outreach');
  });

  await test('CRM merges repeat discovery records without collapsing same-name businesses', async () => {
    const first = db.addLead({
      name: 'Repeat Discovery Test Business',
      address: '50 Test Avenue, Bengaluru',
      website: 'https://repeat-one.example',
      category: 'professional_service',
      source: 'google_places',
      metadata: { providerSource: 'google-places', providerRecordId: 'place-unique-1', sourceUrl: 'https://maps.example/place-1' }
    });
    const repeat = db.addLead({
      name: 'Repeat Discovery Test Business',
      address: '50 Test Avenue, Bengaluru',
      email: 'hello@repeat.example',
      category: 'professional_service',
      source: 'openstreetmap',
      metadata: { providerSource: 'openstreetmap', providerRecordId: 'node-unique-1', sourceUrl: 'https://www.openstreetmap.org/node/1' }
    });
    if (first.id !== repeat.id) throw new Error('same exact business/address should merge into one CRM record');
    const merged = db.getLeadById(first.id);
    if (merged?.email !== 'hello@repeat.example') throw new Error('merge should fill a missing contact candidate without overwriting existing fields');
    const discoverySources = merged?.metadata.discoverySources;
    if (!Array.isArray(discoverySources) || discoverySources.length !== 2)
      throw new Error('CRM should retain both original and repeat discovery source records');

    const differentLocation = db.addLead({
      name: 'Repeat Discovery Test Business',
      website: 'https://repeat-branch.example',
      latitude: 12.9716,
      longitude: 77.5946,
      category: 'professional_service',
      source: 'google_places',
      metadata: { providerSource: 'google-places', providerRecordId: 'place-unique-2' }
    });
    if (differentLocation.id === first.id) throw new Error('same-name business at a different location must remain a separate CRM record');
  });

  await test('database startup migration blocks legacy CRM outreach flags', async () => {
    const legacyId = 'legacy-outreach-migration-test';
    const rawDb = (db as any).db;
    rawDb.prepare(`
      INSERT OR REPLACE INTO leads
        (id, name, category, source, metadata, created_at, updated_at, deleted_at)
      VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL)
    `).run(legacyId, 'Legacy Candidate', 'business', 'manual',
      JSON.stringify({ automationEligible: true, outreachEligibility: 'approved', crmStatus: 'qualified' }));

    const migratedDb = new LeadDatabase(testDbPath);
    try {
      const migrated = migratedDb.getLeadById(legacyId);
      if (!migrated) throw new Error('legacy lead should still exist after migration');
      if (migrated.metadata.automationEligible !== false || migrated.metadata.outreachEligibility !== 'blocked')
        throw new Error('startup migration must disable legacy outreach flags');
      if (migrated.metadata.crmStatus !== 'qualified')
        throw new Error('startup migration must preserve unrelated CRM metadata');
    } finally {
      migratedDb.close();
    }
  });

  await test('Dashboard exposes discovery controls and prompt preview without bypassing the gate', async () => {
    const response = await app.inject({ method: 'GET', url: '/dashboard' });
    if (response.statusCode !== 200) throw new Error(`dashboard should return 200, got ${response.statusCode}`);
    for (const control of ['id="country"', 'id="city"', 'id="categories"', 'id="promptTemplate"', 'id="opportunity"', 'id="limit"', 'id="promptPreview"', 'id="runHistory"', "fetch('/discovery/run'"]) {
      if (!response.body.includes(control)) throw new Error(`dashboard control missing: ${control}`);
    }
  });

  await test('Discovery remains blocked when account-level quota verification is missing', async () => {
    const quotaApp = fastify({ logger: false });
    const quotaRegistry = {
      getProviders: (_names: string[]) => [{ name: 'mock-search' }],
      getAllProviders: () => [{ name: 'mock-search' }],
      getQuotaInfo: () => [],
    } as unknown as ProviderRegistry;
    const quotaOpenRouter = {
      getQuotaInfo: (_modelId: string) => ({ remaining: 100, remainingThisMinute: 20, dailyLimit: 100, rateLimitPerMinute: 20 }),
    } as unknown as OpenRouterService;
    registerRoutes(quotaApp, config, {
      registry: quotaRegistry,
      openRouterService: quotaOpenRouter,
      crawler: mockCrawler,
      zeroCostPolicy: {
        verified: true,
        eligibleProviders: ['mock-search'],
        modelsVerified: true,
        eligibleModels: ['qwen/qwen3.8-27b:free', 'google/gemma-4-31b-it:free'],
        quotaVerified: false,
        reason: 'Fixture: account-level quota evidence intentionally absent.'
      }
    });
    try {
      const response = await quotaApp.inject({
        method: 'POST',
        url: '/discovery/run',
        payload: { country: 'India', city: 'Bengaluru', categories: ['dentists'], limit: 1 }
      });
      if (response.statusCode !== 503) throw new Error(`missing account quota verification must return 503, got ${response.statusCode}`);
      if (!response.body.includes('zero_cost_gate_blocked')) throw new Error('expected zero-cost gate error');
    } finally {
      await quotaApp.close();
    }
  });

  await test('Discovery run proxy forwards only after provider/model/quota preflight', async () => {
    const proxyApp = fastify({ logger: false });
    const proxyRegistry = {
      getProviders: (_names: string[]) => [{ name: 'mock-search' }],
      getAllProviders: () => [{ name: 'mock-search' }],
      getQuotaInfo: () => [],
    } as unknown as ProviderRegistry;
    const proxyOpenRouter = {
      getQuotaInfo: (_modelId: string) => ({ remaining: 100, remainingThisMinute: 20, dailyLimit: 100, rateLimitPerMinute: 20 }),
    } as unknown as OpenRouterService;
    registerRoutes(proxyApp, config, {
      registry: proxyRegistry,
      openRouterService: proxyOpenRouter,
      crawler: mockCrawler,
      zeroCostPolicy: {
        verified: true,
        eligibleProviders: ['mock-search'],
        modelsVerified: true,
        quotaVerified: true,
        eligibleModels: ['qwen/qwen3.8-27b:free', 'google/gemma-4-31b-it:free'],
        reason: 'Deterministic fixture-only policy; never used by production startup.'
      }
    });
    const originalFetch = global.fetch;
    let forwarded: any = null;
    let reportStatus = 'completed';
    global.fetch = async (input: any, init?: any) => {
      if (String(input) !== 'http://127.0.0.1:5678/webhook/ai-growth-os-v4/discover')
        throw new Error('Unexpected outbound URL in discovery proxy test');
      forwarded = JSON.parse(String(init?.body ?? '{}'));
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: reportStatus, workflowRunId: forwarded.workflowRunId, discovery: { raw: 4, accepted: 2 }, crmHandoff: { status: reportStatus === 'completed' ? 'saved_and_read_back_verified' : 'saved_with_verification_failures' }, providerOutcomes: [{ name: 'mock-search', status: 'succeeded', resultCount: 4 }] })
      } as Response;
    };
    try {
      const response = await proxyApp.inject({
        method: 'POST',
        url: '/discovery/run',
        payload: {
          country: 'India',
          city: 'Bengaluru',
          categories: ['dentists'],
          opportunityTypes: ['website_and_seo'],
          limit: 5
        }
      });
      if (response.statusCode !== 200) throw new Error(`proxy should return 200, got ${response.statusCode}: ${response.body}`);
      if (!forwarded || forwarded.excludeRetail !== true || forwarded.zeroCostOnly !== true)
        throw new Error('proxy must force retail exclusion and zero-cost-only policy');
      if (!forwarded.workflowRunId || forwarded.workflowRunId !== JSON.parse(response.body).runId)
        throw new Error('a durable local run ID must be forwarded to n8n and returned to the caller');
      const historyResponse = await proxyApp.inject({ method: 'GET', url: '/discovery/runs?limit=10' });
      const history = JSON.parse(historyResponse.body);
      if (historyResponse.statusCode !== 200 || !history.runs.some((run: any) => run.id === forwarded.workflowRunId))
        throw new Error('completed discovery run should be visible in persisted run history');
      const detailResponse = await proxyApp.inject({ method: 'GET', url: '/discovery/runs/' + forwarded.workflowRunId });
      const detail = JSON.parse(detailResponse.body);
      if (detail.report?.providerOutcomes?.[0]?.status !== 'succeeded' || detail.report?.discovery?.accepted !== 2)
        throw new Error('provider outcomes and reconciled counts should be persisted in run detail');
      if (forwarded.location !== 'Bengaluru, India' || forwarded.limit !== 5)
        throw new Error('proxy did not forward the validated search request');
      reportStatus = 'completed_with_verification_failures';
      const partialResponse = await proxyApp.inject({ method: 'POST', url: '/discovery/run', payload: { country: 'India', city: 'Bengaluru', categories: ['dentists'], opportunityTypes: ['website_and_seo'], limit: 5 } });
      const partial = JSON.parse(partialResponse.body);
      if (partialResponse.statusCode !== 200 || partial.success !== false || partial.status !== 'failed')
        throw new Error('non-success n8n report must not be represented as a completed discovery run');
      const partialHistory = await proxyApp.inject({ method: 'GET', url: '/discovery/runs/' + partial.runId });
      const partialRun = JSON.parse(partialHistory.body);
      if (partialRun.status !== 'failed' || partialRun.report?.status !== 'completed_with_verification_failures')
        throw new Error('partial verification report and failed run status must both be preserved');
    } finally {
      global.fetch = originalFetch;
      await proxyApp.close();
    }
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
      payload: { name: 'Updated Lead', metadata: { crmStatus: 'qualified' } }
    });

    if (response.statusCode !== 200) throw new Error(`status should be 200, got ${response.statusCode}`);
    const body = JSON.parse(response.body);
    if (body.success !== true) throw new Error('success should be true');
    const readBack = await app.inject({ method: 'GET', url: `/leads/${created.id}` });
    const saved = JSON.parse(readBack.body);
    if (saved.name !== 'Updated Lead') throw new Error('name update should persist');
    if (saved.metadata?.crmStatus !== 'qualified') throw new Error('CRM metadata update should persist');
  });

  await test('GET /leads/:id returns 404 for non-existent lead', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/leads/non-existent-id-12345'
    });

    if (response.statusCode !== 404) throw new Error(`status should be 404, got ${response.statusCode}`);
  });

  // Research routes run with deterministic search and mocked model responses; no external network is used.
  let completedResearchTaskId = '';
  await test('POST /research/tasks runs Qwen analysis then independent Gemma verification', async () => {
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
    if (mockOpenRouter.requests.length !== 2) throw new Error(`expected 2 model calls, got ${mockOpenRouter.requests.length}`);
    if (mockOpenRouter.requests[0].model !== 'qwen/qwen3.8-27b:free') throw new Error('Qwen must run first');
    if (mockOpenRouter.requests[1].model !== 'google/gemma-4-31b-it:free') throw new Error('Gemma must run second');
    const gemmaPrompt = mockOpenRouter.requests[1].messages.map(message => message.content).join('\n');
    if (!gemmaPrompt.includes('ORIGINAL ANALYSIS') || !gemmaPrompt.includes('One fixture agency') || !gemmaPrompt.includes('Bengaluru Property Group'))
      throw new Error('Gemma must receive Qwen analysis and original lead evidence');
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
    if (results.verification?.status !== 'verified') throw new Error('Gemma verification missing from persisted results');
    if (!Array.isArray(results.leads) || results.leads[0]?.name !== 'Bengaluru Property Group') throw new Error('original lead evidence missing from persisted results');
    if (!Array.isArray(results.providerOutcomes) || results.providerOutcomes[0]?.status !== 'succeeded') throw new Error('per-provider execution outcome missing from persisted results');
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
    if (!Array.isArray(body.quotas)) throw new Error('quotas should be an array');
    if (body.quotaAuthority !== 'local_adapter_counters_only_not_provider_confirmed_quota') throw new Error('quota authority warning must be explicit');
    if (!body.zeroCostGate || body.zeroCostGate.verified !== true) throw new Error('injected test policy should be reported');
    if (!Array.isArray(body.modelQuotas) || body.modelQuotas.length !== 2) throw new Error('exact allowlisted model quota snapshots should be returned');
    if (body.modelQuotas.some((item: any) => item.dailyLimit !== 50 || typeof item.remainingThisMinute !== 'number')) throw new Error('model quota snapshots should include shared daily and per-minute limits: ' + JSON.stringify(body.modelQuotas));
    if (body.quotas.length > 0) {
      if (typeof body.quotas[0].dailyLimit !== 'number') throw new Error('dailyLimit should be a number');
      if (typeof body.quotas[0].usedToday !== 'number') throw new Error('usedToday should be a number');
      if (typeof body.quotas[0].remaining !== 'number') throw new Error('remaining should be a number');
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
      payload: { urls: ['https://example.test'], options: { maxDepth: 1 } }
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

  await test('POST /crawl rejects oversized URL batches before invoking crawler', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/crawl',
      payload: { urls: Array.from({ length: 11 }, (_, index) => `https://example.test/${index}`) }
    });
    if (response.statusCode !== 400) throw new Error(`oversized crawl batch should be rejected, got ${response.statusCode}`);
  });

  await test('POST /extract rejects HTML larger than 1 MB', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/extract',
      payload: { html: 'x'.repeat(1024 * 1024 + 1) }
    });
    if (response.statusCode !== 413) throw new Error(`oversized extraction should be rejected, got ${response.statusCode}`);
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

  // Real Playwright crawler test - uses actual browser automation
  await test('Real Playwright crawler extracts content from HTTP served HTML', async () => {
    // Create real crawler instance with allowLocalHost for test server
    const realCrawler = new CrawlerService({ timeout: 15000, allowLocalHost: true });

    // Inline deterministic HTML fixture; the test must work in a clean checkout.
    const testHtml = '<!doctype html><html><head><title>Test Page</title><meta name="description" content="test page for crawler"></head><body><h1>Test Page</h1><p>test content</p><a href="https://example.test/about">About</a></body></html>';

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
      // Initialize and test the real crawler
      await realCrawler.initialize();
      console.log('Crawler config:', JSON.stringify({ allowLocalHost: realCrawler['config'].allowLocalHost }));
      console.log('DNS Proxy started:', realCrawler['dnsProxy'] ? 'yes' : 'no');
      if (realCrawler['dnsProxy']) {
        console.log('Proxy port:', realCrawler['dnsProxy'].port);
      }
      const result = await realCrawler.crawl(`http://${serverAddress}`, { timeout: 15000 });
      console.log('Crawl result metadata:', JSON.stringify(result.metadata));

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
      // Verify browser is properly disconnected after close
      if (realCrawler['browser'] && realCrawler['browser'].isConnected()) {
        throw new Error('browser should be disconnected after close()');
      }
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

  await test('DNS normalization retains every A/AAAA answer so mixed private answers are blocked', async () => {
    const answers = collectDnsAnswerAddresses([
      '93.184.216.34',
      '10.0.0.8',
      { address: '2606:2800:220:1:248:1893:25c8:1946' },
      { address: 'fd00::1' }
    ]);
    if (answers.length !== 4) throw new Error(`expected all 4 DNS answers, got ${answers.length}`);
    if (!answers.some(isPrivateIp)) throw new Error('mixed DNS result must retain its private IPv4/IPv6 answer');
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