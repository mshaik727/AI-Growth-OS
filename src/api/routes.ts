import { FastifyInstance, FastifyRequest } from 'fastify';
import { getDatabase, LeadDatabase } from '../db';
import { ProviderRegistry, DiscoveryResult } from '../providers';
import { GooglePlacesProvider } from '../providers/GooglePlacesProvider';
import { GeoapifyProvider } from '../providers/GeoapifyProvider';
import { OpenStreetMapProvider } from '../providers/OpenStreetMapProvider';
import { BrightDataSerpProvider } from '../providers/BrightDataSerpProvider';
import { LangSearchProvider } from '../providers/LangSearchProvider';
import { BrightDataWebScraperProvider } from '../providers/BrightDataWebScraperProvider';
import { LocationIqProvider } from '../providers/LocationIqProvider';
import { TavilyProvider } from '../providers/TavilyProvider';
import { SerpApiProvider } from '../providers/SerpApiProvider';
import { CrawlerService } from '../services/CrawlerService';
import { ContentExtractor } from '../services/ContentExtractor';
import { OpenRouterService } from '../services/OpenRouterService';
import { ResearchOrchestrationService, ResearchResult } from '../services/ResearchOrchestrationService';
import { Lead, LeadInput, LeadModel, normalizeLeadSource, MetadataValidationError } from '../models/Lead';
import { randomUUID } from 'crypto';
import { dashboardHtml } from '../dashboard/dashboardHtml';

export interface RouteDependencies {
  registry?: ProviderRegistry;
  openRouterService?: OpenRouterService;
  crawler?: CrawlerService;
  extractor?: ContentExtractor;
  // Explicit dependency injection for deterministic tests only. Production startup
  // does not supply this and therefore remains default-deny.
  zeroCostPolicy?: {
    verified: boolean;
    eligibleProviders: string[];
    modelsVerified: boolean;
    eligibleModels: string[];
    reason?: string;
  };
}

export function registerRoutes(app: FastifyInstance, config: any = {}, dependencies: RouteDependencies = {}) {
  const db = getDatabase();
  const registry = dependencies.registry || new ProviderRegistry();
  const crawler = dependencies.crawler || new CrawlerService();
  const extractor = dependencies.extractor || new ContentExtractor();
  const openRouterService = dependencies.openRouterService || new OpenRouterService(config.OPENROUTER_API_KEY, config.OPENROUTER_BASE_URL);

  // Production defaults are registered only when a registry is not injected.
  // Tests can provide a deterministic registry without constructing live providers.
  // Only register keyed providers when their API keys are actually configured.
  if (!dependencies.registry) {
    // Key-free provider: OpenStreetMap always available
    registry.register(new OpenStreetMapProvider());

    // Keyed providers: only register when API key is actually configured
    if (config.GOOGLE_PLACES_API_KEY) {
      registry.register(new GooglePlacesProvider(config.GOOGLE_PLACES_API_KEY));
    }
    if (config.GEOAPIFY_API_KEY) {
      registry.register(new GeoapifyProvider(config.GEOAPIFY_API_KEY));
    }
    if (config.BRIGHT_DATA_SERP_API_KEY) {
      registry.register(new BrightDataSerpProvider(config.BRIGHT_DATA_SERP_API_KEY));
    }
    if (config.LANGSEARCH_API_KEY) {
      registry.register(new LangSearchProvider(config.LANGSEARCH_API_KEY));
    }
    if (config.BRIGHT_DATA_WEB_SCRAPER_API_KEY) {
      registry.register(new BrightDataWebScraperProvider(config.BRIGHT_DATA_WEB_SCRAPER_API_KEY));
    }
    if (config.LOCATIONIQ_API_KEY) {
      registry.register(new LocationIqProvider(config.LOCATIONIQ_API_KEY));
    }
    if (config.TAVILY_API_KEY) {
      registry.register(new TavilyProvider(config.TAVILY_API_KEY));
    }
    if (config.SERPAPI_API_KEY) {
      registry.register(new SerpApiProvider(config.SERPAPI_API_KEY));
    }
  }

  app.get('/health', async (request, reply) => {
    return { status: 'ok', timestamp: new Date().toISOString() };
  });

  app.get('/dashboard', async (request, reply) => {
    return reply.type('text/html; charset=utf-8').send(dashboardHtml);
  });

  app.get('/leads', async (request, reply) => {
    const { category, search, limit = 50, offset = 0 } = request.query as any;
    const safeLimit = Math.min(500, Math.max(1, parseInt(String(limit), 10) || 50));
    const safeOffset = Math.max(0, parseInt(String(offset), 10) || 0);

    if (search) return db.searchLeads(String(search), safeLimit, safeOffset);
    if (category) return db.getLeadsByCategory(String(category), safeLimit);
    return db.getAllLeads(safeLimit, safeOffset);
  });

  app.get('/dashboard/stats', async (request, reply) => {
    return db.getLeadStats();
  });

  app.get('/leads/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const lead = db.getLeadById(id);

    if (!lead) {
      return reply.status(404).send({ error: 'Lead not found' });
    }

    return lead;
  });

  app.post('/leads', async (request, reply) => {
    const data = request.body as {
      name?: string;
      email?: string;
      phone?: string;
      website?: string;
      address?: string;
      latitude?: number;
      longitude?: number;
      category?: string;
      description?: string;
      source?: string;
      metadata?: Record<string, unknown>;
    };

    if (!data.name?.trim()) {
      return reply.status(400).send({ error: 'Name is required' });
    }

    try {
      const leadInput: LeadInput = {
        name: data.name,
        email: data.email,
        phone: data.phone,
        website: data.website,
        address: data.address,
        latitude: data.latitude,
        longitude: data.longitude,
        category: data.category ?? 'business',
        description: data.description,
        source: data.source ?? 'manual',
        metadata: data.metadata,
      };

      const savedLead = db.addLead(leadInput);
      return { id: savedLead.id, success: true, lead: savedLead };
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Unknown error';
      return reply.status(400).send({ error: message });
    }
  });

  app.put('/leads/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const data = request.body as any;

    const success = db.updateLead(id, data);

    if (!success) {
      return reply.status(404).send({ error: 'Lead not found' });
    }

    return { id, success: true };
  });

  app.delete('/leads/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const success = db.deleteLead(id);

    if (!success) {
      return reply.status(404).send({ error: 'Lead not found' });
    }

    return { id, success: true };
  });

  app.get('/research/tasks', async (request, reply) => {
    const tasks = db.getPendingResearchTasks(50);
    return tasks;
  });

  app.get('/research/tasks/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const task = db.getResearchTask(id);

    if (!task) {
      return reply.status(404).send({ error: 'Research task not found' });
    }

    return task;
  });

  app.post('/research/tasks', async (request, reply) => {
    if (zeroCostPolicy.verified !== true || zeroCostPolicy.eligibleProviders.length === 0 || zeroCostPolicy.modelsVerified !== true || zeroCostPolicy.eligibleModels.length === 0) {
      return reply.status(503).send({ error: 'Blocked by zero-cost policy: discovery providers and AI models are not verified and allowlisted.', type: 'zero_cost_gate_blocked' });
    }
    const data = request.body as any;
    const id = randomUUID();

    const success = db.createResearchTask({
      id,
      query: data.query,
      location: data.location,
      category: data.category,
      maxLeads: data.maxLeads || 50
    });

    if (!success) {
      return reply.status(500).send({ error: 'Failed to create research task' });
    }

    try {
      await processResearchTask(id, db, registry, openRouterService, extractor, zeroCostPolicy.eligibleProviders);
    } catch (error) {
      console.error('Research task processing error:', error);
    }

    const task = db.getResearchTask(id);
    return { id, success: true, status: task?.status || 'processing' };
  });

  // Zero-cost is a hard policy, not a provider preference. No provider or model is
  // approved until its free terms, card requirement, billing exposure, quota, reset,
  // and hard-stop behavior have been verified and explicitly allowlisted.
  const zeroCostPolicy = dependencies.zeroCostPolicy ?? {
    verified: false,
    eligibleProviders: [] as string[],
    modelsVerified: true,
    eligibleModels: ['qwen/qwen3.8-27b:free', 'google/gemma-4-31b-it:free'],
    reason: 'The two exact OpenRouter :free model variants are verified at $0. Provider discovery remains blocked until its own zero-cost verification is complete.',
    rules: {
      cardRequired: false,
      paidFallback: false,
      stopBeforeQuotaExhaustion: true,
      unknownTermsAreBlocked: true,
    },
  };

  app.get('/providers/quotas', async (request, reply) => {
    const providerQuotas = registry.getQuotaInfo();
    return {
      quotas: providerQuotas,
      quotaAuthority: 'local_adapter_counters_only_not_provider_confirmed_quota',
      providerAvailability: registry.getAllProviders().map(provider => ({
        name: provider.name,
        locallyAvailable: provider.isAvailable(),
        enabledByZeroCostAllowlist: zeroCostPolicy.eligibleProviders.some(name => name.toLowerCase() === provider.name.toLowerCase()),
        quotaAuthority: 'local_throttle_not_provider_confirmed_quota',
      })),
      zeroCostGate: zeroCostPolicy,
    };
  });

  app.get('/providers/search', async (request, reply) => {
    const { query, location, category, limit = 20 } = request.query as any;

    if (!query) {
      return reply.status(400).send({ error: 'Query parameter required' });
    }
    if (zeroCostPolicy.verified !== true || zeroCostPolicy.eligibleProviders.length === 0) {
      return reply.status(503).send({ error: 'Blocked by zero-cost policy: no discovery provider is currently verified and allowlisted.', type: 'zero_cost_gate_blocked' });
    }

    const outcome = await registry.searchAllDetailed(query, {
      location,
      category,
      limit: parseInt(limit)
    }, zeroCostPolicy.eligibleProviders);

    return {
      results: outcome.results,
      providers: outcome.providers,
      quotaAuthority: 'local_adapter_counters_only_not_provider_confirmed_quota',
    };
  });

  app.post('/crawl', async (request, reply) => {
    const data = request.body as { urls: string[]; options?: any };

    if (!data.urls || !Array.isArray(data.urls)) {
      return reply.status(400).send({ error: 'urls array required' });
    }

    const results = await crawler.crawlMultiple(data.urls, data.options || {});

    return results;
  });

  app.post('/extract', async (request, reply) => {
    const data = request.body as { html: string; url?: string };

    if (!data.html) {
      return reply.status(400).send({ error: 'html content required' });
    }

    const result = extractor.extract(data.html, data.url);

    return result;
  });

  app.get('/openrouter/models', async (request, reply) => {
    return openRouterService.getAvailableModels();
  });

  app.get('/openrouter/quotas/:model', async (request, reply) => {
    const { model } = request.params as { model: string };
    const quotaInfo = openRouterService.getQuotaInfo(model);
    return quotaInfo;
  });

  app.post('/openrouter/generate', async (request, reply) => {
    if (zeroCostPolicy.modelsVerified !== true || zeroCostPolicy.eligibleModels.length === 0) {
      return reply.status(503).send({ error: 'Blocked by zero-cost policy: no AI model is currently verified and allowlisted as genuinely free.', type: 'zero_cost_gate_blocked' });
    }
    const data = request.body as {
      model: string;
      messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
      max_tokens?: number;
      temperature?: number;
      top_p?: number;
    };

    if (!data.model) {
      return reply.status(400).send({ error: 'model parameter required' });
    }

    if (!data.messages || !Array.isArray(data.messages)) {
      return reply.status(400).send({ error: 'messages array required' });
    }
    if (!zeroCostPolicy.eligibleModels.includes(data.model)) {
      return reply.status(403).send({ error: 'Requested model is not on the exact verified zero-cost allowlist.', type: 'model_not_allowlisted' });
    }

    try {
      const response = await openRouterService.generate({
        model: data.model,
        messages: data.messages,
        max_tokens: data.max_tokens,
        temperature: data.temperature,
        top_p: data.top_p,
      });
      return response;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      if (message.includes('operator-reset') || message.includes('Quota reservation failed')) {
        return reply.status(503).send({ error: message, type: 'service_unavailable' });
      }
      return reply.status(500).send({ error: message });
    }
  });
}

async function processResearchTask(
  id: string,
  db: LeadDatabase,
  registry: ProviderRegistry,
  openRouterService: OpenRouterService,
  extractor: ContentExtractor,
  allowedProviderNames: string[]
) {
  db.updateResearchTaskStatus(id, 'processing');

  try {
    const task = db.getResearchTask(id);
    if (!task) {
      console.error(`Research task ${id} not found`);
      db.updateResearchTaskStatus(id, 'failed');
      return;
    }

    // Step 1: Search for leads using provider registry
    const searchResult = await registry.searchAll(task.query, {
      location: task.location,
      category: task.category ?? undefined,
      limit: task.max_leads
    }, allowedProviderNames);

    // Step 2: Create orchestration service and run AI analysis
    const orchestrator = new ResearchOrchestrationService(openRouterService, db);

    let researchResult: ResearchResult | null = null;
    let quotaError = false;

    try {
      const abortController = new AbortController();
      const timeout = setTimeout(() => abortController.abort(), 60000);

      try {
        researchResult = await orchestrator.orchestrateResearch({
          taskId: id,
          query: task.query,
          location: task.location,
          leads: searchResult,
          maxLeads: task.max_leads
        }, abortController.signal);
      } finally {
        clearTimeout(timeout);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('Quota reservation failed') || message.includes('Rate limited')) {
        quotaError = true;
        console.warn(`Research task ${id} hit quota limits, falling back to raw search results`);
      } else {
        console.error(`Research task ${id} orchestration error:`, error);
      }
    }

    // Step 3: Add leads to database
    for (const result of searchResult) {
      const { source, legacySource } = normalizeLeadSource(
        result.source ?? 'manual'
      );

      const leadInput: LeadInput = {
        name: result.name,
        email: result.email ?? undefined,
        phone: result.phone ?? undefined,
        website: result.website ?? undefined,
        address: result.address ?? undefined,
        latitude: result.latitude ?? undefined,
        longitude: result.longitude ?? undefined,
        category: result.category ?? task.category ?? 'business',
        description: result.description ?? undefined,
        source,
        metadata: {
          ...result.metadata,
          ...(legacySource ? { _legacySource: legacySource } : {}),
        } as Record<string, unknown>,
      };

      db.addLead(leadInput);
    }

    // Step 4: Update task with completion status and results
    const finalResults = {
      leads: searchResult,
      analysis: researchResult?.analysis ?? null,
      verification: researchResult?.verification ?? null,
      sources: researchResult?.sources ?? Array.from(new Set(searchResult.map((lead) => lead.source).filter(Boolean))),
      researchStatus: researchResult ? 'verified_analysis' : (quotaError ? 'quota_limited_raw_results' : 'analysis_unavailable')
    };

    db.updateResearchTaskStatus(id, 'completed', finalResults);

  } catch (error) {
    console.error('Research task error:', error);
    db.updateResearchTaskStatus(id, 'failed');
  }
}