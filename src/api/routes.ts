import { FastifyInstance, FastifyRequest } from 'fastify';
import { getDatabase, LeadDatabase, type LeadEvidenceInput } from '../db';
import { ProviderRegistry, DiscoveryResult } from '../providers';
import { GeoapifyProvider } from '../providers/GeoapifyProvider';
import { CrawlerService } from '../services/CrawlerService';
import { ContentExtractor, CONTENT_EXTRACTOR_VERSION } from '../services/ContentExtractor';
import { OpenRouterService } from '../services/OpenRouterService';
import { ResearchOrchestrationService, ResearchResult } from '../services/ResearchOrchestrationService';
import { CloudflareEmbeddingService } from '../services/CloudflareEmbeddingService';
import { Lead, LeadInput, LeadModel, normalizeLeadSource, MetadataValidationError } from '../models/Lead';
import { createHash, randomUUID } from 'crypto';

export interface RouteDependencies {
  registry?: ProviderRegistry;
  openRouterService?: OpenRouterService;
  crawler?: CrawlerService;
  extractor?: ContentExtractor;
  embeddingService?: CloudflareEmbeddingService;
  startResearchWorker?: boolean;
}


const leadIdParamsSchema = {
  type: 'object',
  required: ['id'],
  additionalProperties: false,
  properties: { id: { type: 'string', minLength: 1, maxLength: 128, pattern: '^[A-Za-z0-9._-]+
  name: { type: 'string', minLength: 1, maxLength: 200 },
  email: { type: 'string', maxLength: 320 },
  phone: { type: 'string', maxLength: 50 },
  website: { type: 'string', maxLength: 2048 },
  address: { type: 'string', maxLength: 1000 },
  latitude: { type: 'number', minimum: -90, maximum: 90 },
  longitude: { type: 'number', minimum: -180, maximum: 180 },
  category: { type: 'string', minLength: 1, maxLength: 100 },
  description: { type: 'string', maxLength: 20000 },
  source: { type: 'string', maxLength: 100 },
  metadata: { type: 'object', maxProperties: 100, additionalProperties: true }
} as const;

const leadCreateSchema = {
  type: 'object',
  required: ['name'],
  additionalProperties: false,
  properties: leadBodyProperties
} as const;

const leadUpdateSchema = {
  type: 'object',
  minProperties: 1,
  additionalProperties: false,
  properties: leadBodyProperties
} as const;

const reviewSchema = {
  type: 'object',
  required: ['status'],
  additionalProperties: false,
  properties: {
    status: { type: 'string', enum: ['verified', 'rejected'] },
    confidence: { type: 'number', minimum: 0, maximum: 1 }
  }
} as const;

const researchTaskSchema = {
  type: 'object',
  required: ['query', 'location'],
  additionalProperties: false,
  properties: {
    query: { type: 'string', minLength: 1, maxLength: 500 },
    location: { type: 'string', minLength: 1, maxLength: 200 },
    category: { type: 'string', maxLength: 100 },
    maxLeads: { type: 'integer', minimum: 1, maximum: 2500 }
  }
} as const;

const reindexSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    limit: { type: 'integer', minimum: 1, maximum: 64 },
    ids: { type: 'array', maxItems: 64, items: { type: 'string', minLength: 1, maxLength: 128 } }
  }
} as const;

const crawlSchema = {
  type: 'object',
  required: ['urls'],
  additionalProperties: false,
  properties: {
    urls: { type: 'array', minItems: 1, maxItems: 20, items: { type: 'string', minLength: 1, maxLength: 2048 } },
    options: {
      type: 'object',
      maxProperties: 4,
      additionalProperties: false,
      properties: {
        timeout: { type: 'integer', minimum: 1000, maximum: 120000 },
        batchSize: { type: 'integer', minimum: 1, maximum: 5 },
        delay: { type: 'integer', minimum: 0, maximum: 5000 },
        maxResponseSize: { type: 'integer', minimum: 1024, maximum: 10485760 }
      }
    }
  }
} as const;

const extractSchema = {
  type: 'object',
  required: ['html'],
  additionalProperties: false,
  properties: {
    html: { type: 'string', minLength: 1, maxLength: 1000000 },
    url: { type: 'string', maxLength: 2048 }
  }
} as const;

const openRouterGenerateSchema = {
  type: 'object',
  required: ['model', 'messages'],
  additionalProperties: false,
  properties: {
    model: { type: 'string', minLength: 1, maxLength: 200 },
    messages: {
      type: 'array',
      minItems: 1,
      maxItems: 30,
      items: {
        type: 'object',
        required: ['role', 'content'],
        additionalProperties: false,
        properties: {
          role: { type: 'string', enum: ['system', 'user', 'assistant'] },
          content: { type: 'string', maxLength: 10000 }
        }
      }
    },
    max_tokens: { type: 'integer', minimum: 1, maximum: 4096 },
    temperature: { type: 'number', minimum: 0, maximum: 2 },
    top_p: { type: 'number', minimum: 0, maximum: 1 }
  }
} as const;

const leadsQuerySchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    search: { type: 'string', maxLength: 500 },
    category: { type: 'string', maxLength: 100 },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    offset: { type: 'integer', minimum: 0, maximum: 1000000 }
  }
} as const;

const providerSearchQuerySchema = {
  type: 'object',
  required: ['query', 'location'],
  additionalProperties: false,
  properties: {
    query: { type: 'string', minLength: 1, maxLength: 500 },
    location: { type: 'string', minLength: 1, maxLength: 200 },
    category: { type: 'string', maxLength: 100 },
    limit: { type: 'integer', minimum: 1, maximum: 2500 },
    offset: { type: 'integer', minimum: 0, maximum: 1000000 }
  }
} as const;

export function registerRoutes(app: FastifyInstance, config: any = {}, dependencies: RouteDependencies = {}) {
  const db = getDatabase();
  const registry = dependencies.registry || new ProviderRegistry();
  const crawler = dependencies.crawler || new CrawlerService();
  const extractor = dependencies.extractor || new ContentExtractor();
  const openRouterService = dependencies.openRouterService || new OpenRouterService(config.OPENROUTER_API_KEY, config.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1');
  const startResearchWorker = dependencies.startResearchWorker === true;
  const embeddingService = dependencies.embeddingService || new CloudflareEmbeddingService({
    enabled: (config.CLOUDFLARE_EMBEDDINGS_ENABLED === true || config.CLOUDFLARE_EMBEDDINGS_ENABLED === 'true') && config.CLOUDFLARE_WORKERS_FREE_PLAN_CONFIRMED === true,
    accountId: config.CLOUDFLARE_ACCOUNT_ID,
    apiToken: config.CLOUDFLARE_API_TOKEN,
    dailyCharacterBudget: config.CLOUDFLARE_EMBEDDING_DAILY_CHAR_BUDGET
  });

  // Provider activation is deny-by-default. An API key alone must never enable
  // a service because it may incur charges. Only explicitly approved provider
  // IDs from APPROVED_ZERO_COST_PROVIDERS are eligible for registration.
  if (!dependencies.registry) {
    const approvedProviders = new Set(
      String(config.APPROVED_ZERO_COST_PROVIDERS || '')
        .split(',')
        .map((provider: string) => provider.trim().toLowerCase())
        .filter(Boolean)
    );
    const isApproved = (provider: string) => approvedProviders.has(provider);

    if (isApproved('geoapify') && config.GEOAPIFY_FREE_PLAN_CONFIRMED === true && config.GEOAPIFY_API_KEY) {
      registry.register(new GeoapifyProvider(config.GEOAPIFY_API_KEY));
    }
  }


  let researchWorkerTimer: ReturnType<typeof setInterval> | undefined;
  let researchRecoveryTimer: ReturnType<typeof setInterval> | undefined;
  let researchLeaseHeartbeat: ReturnType<typeof setInterval> | undefined;
  let researchWorkerRunning = false;
  let activeResearchTask: Promise<void> | undefined;

  const runNextResearchTask = async (): Promise<void> => {
    if (!startResearchWorker || researchWorkerRunning) return;
    const claimed = db.claimNextResearchTask(120);
    if (!claimed) return;

    researchWorkerRunning = true;
    researchLeaseHeartbeat = setInterval(() => {
      db.renewResearchTaskLease(claimed.id, 120);
    }, 30000);

    const processing = processResearchTask(
      claimed.id, db, registry, openRouterService, crawler, extractor, embeddingService, app
    );
    activeResearchTask = processing;
    try {
      await processing;
    } catch (error) {
      const errorType = error instanceof Error ? error.name : 'UnknownError';
      db.updateResearchTaskStatus(claimed.id, 'failed', undefined, 'Research task failed (' + errorType + ')');
      app.log.error({ taskId: claimed.id, errorType }, 'Research task worker failed');
    } finally {
      if (researchLeaseHeartbeat) clearInterval(researchLeaseHeartbeat);
      researchLeaseHeartbeat = undefined;
      activeResearchTask = undefined;
      researchWorkerRunning = false;
    }
  };

  if (startResearchWorker) {
    app.addHook('onReady', async () => {
      db.recoverExpiredResearchTasks(3);
      researchWorkerTimer = setInterval(() => {
        void runNextResearchTask().catch(error => {
          app.log.error({ error: error instanceof Error ? error.message : 'Unknown worker error' }, 'Research worker poll failed');
        });
      }, 1000);
      researchRecoveryTimer = setInterval(() => {
        db.recoverExpiredResearchTasks(3);
      }, 30000);
      void runNextResearchTask();
    });

    app.addHook('onClose', async () => {
      if (researchWorkerTimer) clearInterval(researchWorkerTimer);
      if (researchRecoveryTimer) clearInterval(researchRecoveryTimer);
      if (researchLeaseHeartbeat) clearInterval(researchLeaseHeartbeat);
      if (activeResearchTask) {
        await Promise.race([
          activeResearchTask,
          new Promise(resolve => setTimeout(resolve, 5000))
        ]);
      }
    });
  }

  app.get('/health', async (request, reply) => {
    return { status: 'ok', timestamp: new Date().toISOString() };
  });

  app.post('/leads/reindex-embeddings', { schema: { body: reindexSchema } }, async (request, reply) => {
    if (!embeddingService.isEnabled()) {
      return reply.code(503).send({ error: 'Semantic embeddings are disabled until a verified Free plan is explicitly enabled' });
    }
    const body = (request.body || {}) as { limit?: number; ids?: string[] };
    const limit = Math.min(64, Math.max(1, Number.parseInt(String(body.limit || 64), 10) || 64));
    const ids = Array.isArray(body.ids) ? body.ids.filter(id => typeof id === 'string').slice(0, 64) : undefined;
    const pending = db.getLeadsMissingEmbeddings(limit, ids);
    const processed = await embedLeadBatchSafely(pending, db, embeddingService, app);
    return {
      requested: pending.length,
      processed,
      remaining: db.countLeadsMissingEmbeddings(),
      model: embeddingService.modelId
    };
  });

  app.get('/leads', { schema: { querystring: leadsQuerySchema } }, async (request, reply) => {
    const { category, search, limit = 50, offset = 0 } = request.query as any;

    if (search) {
      const safeLimit = Math.min(100, Math.max(1, Number.parseInt(String(limit), 10) || 50));
      const safeOffset = Math.max(0, Number.parseInt(String(offset), 10) || 0);
      if (embeddingService.isEnabled() && isSafeSearchForEmbedding(String(search))) {
        try {
          const [queryVector] = await embeddingService.embed([String(search)]);
          if (queryVector) return db.searchLeadsHybrid(String(search), queryVector, embeddingService.modelId, safeLimit, safeOffset);
        } catch (error) {
          app.log.warn({ error: error instanceof Error ? error.message : 'Embedding search unavailable' }, 'Using local FTS5 search');
        }
      }
      return db.searchLeads(String(search), safeLimit, safeOffset);
    }

    if (category) {
      return db.getLeadsByCategory(category, parseInt(limit));
    }

    return db.getLeadsByCategory('general', parseInt(limit));
  });

  app.get('/leads/review-queue', async () => {
    return db.getReviewQueue().map(row => LeadModel.fromDbRow(row));
  });

  app.post('/leads/:id/review', { schema: { params: leadIdParamsSchema, body: reviewSchema } }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const data = request.body as { status?: string; confidence?: number };
    if (data.status !== 'verified' && data.status !== 'rejected') {
      return reply.status(400).send({ error: 'status must be verified or rejected' });
    }
    if (data.confidence !== undefined &&
      (typeof data.confidence !== 'number' || !Number.isFinite(data.confidence) || data.confidence < 0 || data.confidence > 1)) {
      return reply.status(400).send({ error: 'confidence must be a number between 0 and 1' });
    }
    try {
      const updated = db.setLeadVerification(id, data.status, data.confidence);
      if (!updated) return reply.status(404).send({ error: 'Lead not found' });
      return { id, status: data.status, confidence: data.confidence ?? null, success: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid review decision';
      return reply.status(400).send({ error: message });
    }
  });

  app.get('/leads/:id/evidence', { schema: { params: leadIdParamsSchema } }, async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!db.getLeadById(id)) return reply.status(404).send({ error: 'Lead not found' });
    return db.getLeadEvidenceByLeadId(id);
  });

  app.get('/leads/:id', { schema: { params: leadIdParamsSchema } }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const lead = db.getLeadById(id);

    if (!lead) {
      return reply.status(404).send({ error: 'Lead not found' });
    }

    return lead;
  });

  app.post('/leads', { schema: { body: leadCreateSchema } }, async (request, reply) => {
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
      await embedLeadSafely(savedLead, db, embeddingService, app);
      return { id: savedLead.id, success: true, lead: savedLead };
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Unknown error';
      return reply.status(400).send({ error: message });
    }
  });

  app.put('/leads/:id', { schema: { params: leadIdParamsSchema, body: leadUpdateSchema } }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const data = request.body as any;

    const success = db.updateLead(id, data);

    if (!success) {
      return reply.status(404).send({ error: 'Lead not found' });
    }

    const updatedLead = db.getLeadById(id);
    if (updatedLead) await embedLeadSafely(updatedLead, db, embeddingService, app);
    return { id, success: true };
  });

  app.delete('/leads/:id', { schema: { params: leadIdParamsSchema } }, async (request, reply) => {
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

  app.get('/research/tasks/:id', { schema: { params: leadIdParamsSchema } }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const task = db.getResearchTask(id);

    if (!task) {
      return reply.status(404).send({ error: 'Research task not found' });
    }

    return task;
  });

  app.post('/research/tasks', { schema: { body: researchTaskSchema } }, async (request, reply) => {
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

    if (startResearchWorker) {
      return { id, success: true, status: 'pending' };
    }

    try {
      await processResearchTask(id, db, registry, openRouterService, crawler, extractor, embeddingService, app);
    } catch (error) {
      const errorType = error instanceof Error ? error.name : 'UnknownError';
      db.updateResearchTaskStatus(id, 'failed', undefined, 'Research task failed (' + errorType + ')');
      app.log.error({ taskId: id, errorType }, 'Synchronous research task processing failed');
    }

    const task = db.getResearchTask(id);
    return { id, success: true, status: task?.status || 'processing' };
  });

  app.get('/providers/quotas', async (request, reply) => {
    return registry.getQuotaInfo();
  });

  app.get('/providers/search', { schema: { querystring: providerSearchQuerySchema } }, async (request, reply) => {
    const { query, location, category, limit = 20, offset = 0 } = request.query as any;

    if (!query) {
      return reply.status(400).send({ error: 'Query parameter required' });
    }

    const results = await registry.searchAll(query, {
      location,
      category,
      limit: parseInt(limit),
      offset: parseInt(offset)
    });

    return results;
  });

  app.post('/crawl', { schema: { body: crawlSchema } }, async (request, reply) => {
    const data = request.body as { urls: string[]; options?: any };

    if (!data.urls || !Array.isArray(data.urls)) {
      return reply.status(400).send({ error: 'urls array required' });
    }

    const results = await crawler.crawlMultiple(data.urls, data.options || {});

    return results;
  });

  app.post('/extract', { schema: { body: extractSchema } }, async (request, reply) => {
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

  app.get('/openrouter/quotas/:model', { schema: { params: modelParamsSchema } }, async (request, reply) => {
    const { model } = request.params as { model: string };
    const quotaInfo = openRouterService.getQuotaInfo(model);
    return quotaInfo;
  });

  app.post('/openrouter/generate', { schema: { body: openRouterGenerateSchema } }, async (request, reply) => {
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
  crawler: CrawlerService,
  extractor: ContentExtractor,
  embeddingService?: CloudflareEmbeddingService,
  app?: FastifyInstance
) {
  db.updateResearchTaskStatus(id, 'processing');

  try {
    const task = db.getResearchTask(id);
    if (!task) {
      console.error(`Research task ${id} not found`);
      db.updateResearchTaskStatus(id, 'failed', undefined, 'Research task not found');
      return;
    }

    // Step 1: Discover candidate businesses through configured providers.
    const searchResult = await registry.searchAll(task.query, {
      location: task.location,
      category: task.category ?? undefined,
      limit: task.max_leads
    });

    // Step 2: Crawl a bounded number of candidate websites and extract structured data.
    // The crawler applies the existing DNS/IP/redirect protections. Failed crawls
    // remain visible in evidence metadata and do not silently discard provider results.
    const crawlUrls = Array.from(new Set(searchResult
      .map(result => result.website)
      .filter((website): website is string => typeof website === 'string' && /^https?:\/\//i.test(website))))
      .slice(0, Math.min(task.max_leads, 10));
    const crawlResults = crawlUrls.length > 0
      ? await crawler.crawlMultiple(crawlUrls, { maxPages: 1, maxDepth: 0, batchSize: 3, delay: 100 })
      : [];
    const crawlByUrl = new Map(crawlResults.map(result => [normalizeEvidenceUrl(result.url), result]));

    const candidates: DiscoveryResult[] = [];
    const seenCandidates = new Set<string>();
    for (const result of searchResult) {
      const crawl = result.website ? crawlByUrl.get(normalizeEvidenceUrl(result.website)) : undefined;
      const enriched: DiscoveryResult = { ...result, metadata: { ...(result.metadata || {}) } };
      if (crawl) {
        const fetchedAt = new Date().toISOString();
        let extractedItems: ReturnType<ContentExtractor['extract']>['structuredData'] = [];
        let contentHash: string | undefined;
        let fieldEvidence: Record<string, { sourceFormat: 'json-ld' | 'microdata'; pointer: string }> = {};
        if (crawl.success) {
          contentHash = createHash('sha256').update(crawl.content).digest('hex');
          extractedItems = extractor.extract(crawl.content, crawl.url).structuredData;
          const matchingIndex = extractedItems.findIndex(item =>
            isBusinessStructuredType(item.type) &&
            normalizeBusinessName(readStructuredText(item.properties.name)) === normalizeBusinessName(result.name)
          );
          const matching = matchingIndex >= 0 ? extractedItems[matchingIndex] : undefined;
          if (matching) {
            const properties = matching.properties;
            const fieldPropertyMap: Record<string, string> = {
              name: 'name', email: 'email', phone: 'telephone',
              website: 'url', address: 'address', description: 'description'
            };
            for (const [field, property] of Object.entries(fieldPropertyMap)) {
              if (properties[property] !== undefined && properties[property] !== null) {
                fieldEvidence[field] = {
                  sourceFormat: matching.sourceFormat,
                  pointer: `structuredData[${matchingIndex}].properties.${property}`
                };
              }
            }
            enriched.email = enriched.email ?? readStructuredText(properties.email);
            enriched.phone = enriched.phone ?? readStructuredText(properties.telephone);
            enriched.website = enriched.website ?? readStructuredText(properties.url);
            enriched.address = enriched.address ?? readStructuredAddress(properties.address);
            enriched.description = enriched.description ?? readStructuredText(properties.description);
          }
        }
        const structuredSummaries = extractedItems
          .filter(item => isBusinessStructuredType(item.type))
          .slice(0, 20)
          .map(item => ({ type: item.type, name: readStructuredText(item.properties.name) ?? null }));
        enriched.metadata = {
          ...enriched.metadata,
          researchEvidence: {
            provenanceCompleteness: 'field_pointers_recorded',
            provider: result.source,
            fieldEvidence,
            extractorVersion: CONTENT_EXTRACTOR_VERSION,
            securityDecisions: {
              crawlerPolicy: 'bounded-http-v1',
              dnsResolution: 'public-address-validation-and-pinned-connection',
              privateNetworkAccess: 'denied',
              redirects: 'disabled',
              contentEncoding: 'identity-only',
              outcome: crawl.success ? 'fetch-completed' : 'fetch-failed'
            },
            discoveryWebsite: result.website ?? null,
            fetchedUrl: crawl.url,
            fetchedAt,
            crawlSuccess: crawl.success,
            crawlTimeMs: crawl.metadata.crawlTime,
            pageTitle: crawl.title || null,
            contentSha256: contentHash ?? null,
            crawlError: crawl.error ?? crawl.metadata.error ?? null,
            structuredEntities: structuredSummaries,
          },
        };

        if (crawl.success) {
          for (const item of extractedItems) {
            if (!isBusinessStructuredType(item.type)) continue;
            const name = readStructuredText(item.properties.name);
            if (!name) continue;
            const website = readStructuredText(item.properties.url) ?? result.website;
            const address = readStructuredAddress(item.properties.address) ?? result.address;
            const dedupeKey = normalizeBusinessName(name) + '|' + (website || address || '');
            if (seenCandidates.has(dedupeKey) || normalizeBusinessName(name) === normalizeBusinessName(result.name)) continue;
            seenCandidates.add(dedupeKey);
            candidates.push({
              id: `structured-${createHash('sha256').update(dedupeKey).digest('hex').slice(0, 20)}`,
              name,
              email: readStructuredText(item.properties.email),
              phone: readStructuredText(item.properties.telephone),
              website,
              address,
              latitude: readStructuredNumber((item.properties.geo as Record<string, unknown> | undefined)?.latitude),
              longitude: readStructuredNumber((item.properties.geo as Record<string, unknown> | undefined)?.longitude),
              category: result.category || item.type.split(/[\/#]/).pop()!.toLowerCase(),
              description: readStructuredText(item.properties.description),
              source: result.source,
              metadata: {
                ...result.metadata,
                extractedFromStructuredData: true,
                structuredType: item.type,
                researchEvidence: enriched.metadata.researchEvidence,
              },
            });
          }
        }
      }
      const baseKey = normalizeBusinessName(enriched.name) + '|' + (enriched.website || enriched.address || '');
      if (!seenCandidates.has(baseKey)) {
        seenCandidates.add(baseKey);
        candidates.push(enriched);
      }
    }
    const normalizedCandidates = candidates.slice(0, task.max_leads);

    // Step 3: Create orchestration service and run AI analysis over discovered and extracted candidates.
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
          leads: normalizedCandidates,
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

    // Step 4: Persist normalized provider and structured-data candidates.
    // LeadModel/database validation remains the final gate; all new records enter
    // the manual-review queue as pending rather than being marked verified by AI.
    const leadsToEmbed: Lead[] = [];
  for (const result of normalizedCandidates) {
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

      const savedLead = db.addLeadWithEvidence(leadInput, buildLeadEvidence(id, result.source ?? source, result.metadata));
      if (embeddingService && app) leadsToEmbed.push(savedLead);
    }

    // Step 5: Update task with completion status and auditable evidence summaries.
    if (embeddingService && app && leadsToEmbed.length > 0) {
    await embedLeadBatchSafely(leadsToEmbed, db, embeddingService, app);
  }

  const finalResults = {
      leads: normalizedCandidates,
      analysis: researchResult?.analysis ?? null,
      verification: researchResult?.verification ?? null,
      sources: researchResult?.sources ?? Array.from(new Set(normalizedCandidates.map((lead) => lead.source).filter(Boolean))),
      researchStatus: researchResult ? 'ai_analysis_and_quality_review' : (quotaError ? 'quota_limited_raw_results' : 'analysis_unavailable')
    };

    db.updateResearchTaskStatus(id, 'completed', finalResults);

  } catch (error) {
    const errorType = error instanceof Error ? error.name : 'UnknownError';
    app?.log.error({ taskId: id, errorType }, 'Research task execution failed');
    db.updateResearchTaskStatus(id, 'failed', undefined, 'Research task failed (' + errorType + ')');
  }
}
function isSafeSearchForEmbedding(query: string): boolean {
  if (!query.trim() || query.length > 500) return false;
  const hasEmail = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(query);
  const hasUrl = /https?:\/\/|www\./i.test(query);
  const hasPhone = /\+?\d[\d\s().-]{7,}\d/.test(query);
  const hasStreetAddress = /\b\d{1,6}\s+[\p{L}\d .'-]{2,50}\s+(street|st|road|rd|avenue|ave|lane|ln|boulevard|blvd)\b/iu.test(query);
  return !hasEmail && !hasUrl && !hasPhone && !hasStreetAddress;
}

function sanitizeEmbeddingText(value: unknown): string {
  return String(value || '')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, ' ')
    .replace(/https?:\/\/\S+|www\.\S+/gi, ' ')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, ' ')
    .replace(/\b\d{1,6}\s+[\p{L}\d .'-]{2,50}\s+(street|st|road|rd|avenue|ave|lane|ln|boulevard|blvd)\b/giu, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildLeadEmbeddingText(lead: Pick<Lead, 'category' | 'description'>): string {
  const category = sanitizeEmbeddingText(lead.category);
  const description = sanitizeEmbeddingText(lead.description).slice(0, 6000);
  const parts = [category ? 'Category: ' + category : '', description ? 'Description: ' + description : ''].filter(Boolean);
  return parts.join('\n').slice(0, 8000);
}

async function embedLeadSafely(lead: Lead, db: LeadDatabase, embeddingService: CloudflareEmbeddingService, app: FastifyInstance): Promise<void> {
  await embedLeadBatchSafely([lead], db, embeddingService, app);
}

async function embedLeadBatchSafely(leads: Lead[], db: LeadDatabase, embeddingService: CloudflareEmbeddingService, app: FastifyInstance): Promise<number> {
  if (!embeddingService.isEnabled() || leads.length === 0) return 0;
  let processed = 0;
  const items = leads.map(lead => ({ lead, text: buildLeadEmbeddingText(lead) })).filter(item => item.text.length > 0);
  const batchSize = 64;

  for (let index = 0; index < items.length; index += batchSize) {
    const batch = items.slice(index, index + batchSize);
    try {
      const vectors = await embeddingService.embed(batch.map(item => item.text));
      vectors.forEach((vector, vectorIndex) => {
        const lead = batch[vectorIndex]?.lead;
        if (lead && vector) {
          db.storeLeadEmbedding(lead.id, vector, embeddingService.modelId);
          processed++;
        }
      });
    } catch (error) {
      // Never log lead text or contact data. FTS5 remains the local fallback.
      app.log.warn({ error: error instanceof Error ? error.message : 'Embedding unavailable' }, 'Lead embedding batch deferred');
      break;
    }
    if (index + batchSize < items.length) {
      // Keep batch requests below a conservative 4 requests/second.
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }
  return processed;
}

function normalizeEvidenceUrl(value: string): string {
  try {
    const url = new URL(value);
    url.hash = '';
    return url.toString().replace(/\/$/, '').toLowerCase();
  } catch {
    return value.trim().toLowerCase();
  }
}

function normalizeBusinessName(value: string | undefined): string {
  return (value || '').normalize('NFKC').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ');
}

function readStructuredText(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      const result = readStructuredText(item);
      if (result) return result;
    }
  }
  return undefined;
}

function readStructuredNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return undefined;
}

function readStructuredAddress(value: unknown): string | undefined {
  const direct = readStructuredText(value);
  if (direct) return direct;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const address = value as Record<string, unknown>;
  const parts = ['streetAddress', 'addressLocality', 'addressRegion', 'postalCode', 'addressCountry']
    .map(key => readStructuredText(address[key]))
    .filter((part): part is string => Boolean(part));
  return parts.length ? parts.join(', ') : undefined;
}

function isBusinessStructuredType(type: string): boolean {
  return /(?:Organization|LocalBusiness|MedicalBusiness|Dentist|Physician|ProfessionalService|HealthAndBeautyBusiness)$/i.test(type);
}
function buildLeadEvidence(
  taskId: string,
  provider: string,
  metadata: Record<string, unknown>
): Omit<LeadEvidenceInput, 'leadId'> | undefined {
  const evidence = metadata.researchEvidence;
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) return undefined;
  const value = evidence as Record<string, unknown>;
  if (typeof value.fetchedAt !== 'string' || typeof value.crawlSuccess !== 'boolean') return undefined;
  const structuredEntities = Array.isArray(value.structuredEntities)
    ? value.structuredEntities.flatMap(item => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
        const entity = item as Record<string, unknown>;
        if (typeof entity.type !== 'string') return [];
        return [{ type: entity.type, name: typeof entity.name === 'string' ? entity.name : null }];
      })
    : [];
  return {
    taskId,
    provider,
    discoveryUrl: typeof value.discoveryWebsite === 'string' ? value.discoveryWebsite : undefined,
    fetchedUrl: typeof value.fetchedUrl === 'string' ? value.fetchedUrl : undefined,
    fetchedAt: value.fetchedAt,
    crawlSuccess: value.crawlSuccess,
    pageTitle: typeof value.pageTitle === 'string' ? value.pageTitle : undefined,
    contentSha256: typeof value.contentSha256 === 'string' ? value.contentSha256 : undefined,
    structuredEntities,
    fieldEvidence: value.fieldEvidence && typeof value.fieldEvidence === 'object' && !Array.isArray(value.fieldEvidence)
      ? value.fieldEvidence as LeadEvidenceInput['fieldEvidence'] : {},
    extractorVersion: typeof value.extractorVersion === 'string' ? value.extractorVersion : undefined,
    securityDecisions: value.securityDecisions && typeof value.securityDecisions === 'object' && !Array.isArray(value.securityDecisions)
      ? value.securityDecisions as Record<string, unknown> : {},
    crawlError: typeof value.crawlError === 'string' ? value.crawlError : undefined,
  };
}

 } }
} as const;

const modelParamsSchema = {
  type: 'object',
  required: ['model'],
  additionalProperties: false,
  properties: { model: { type: 'string', minLength: 1, maxLength: 200, pattern: '^[A-Za-z0-9._:/+-]+
  name: { type: 'string', minLength: 1, maxLength: 200 },
  email: { type: 'string', maxLength: 320 },
  phone: { type: 'string', maxLength: 50 },
  website: { type: 'string', maxLength: 2048 },
  address: { type: 'string', maxLength: 1000 },
  latitude: { type: 'number', minimum: -90, maximum: 90 },
  longitude: { type: 'number', minimum: -180, maximum: 180 },
  category: { type: 'string', minLength: 1, maxLength: 100 },
  description: { type: 'string', maxLength: 20000 },
  source: { type: 'string', maxLength: 100 },
  metadata: { type: 'object', maxProperties: 100, additionalProperties: true }
} as const;

const leadCreateSchema = {
  type: 'object',
  required: ['name'],
  additionalProperties: false,
  properties: leadBodyProperties
} as const;

const leadUpdateSchema = {
  type: 'object',
  minProperties: 1,
  additionalProperties: false,
  properties: leadBodyProperties
} as const;

const reviewSchema = {
  type: 'object',
  required: ['status'],
  additionalProperties: false,
  properties: {
    status: { type: 'string', enum: ['verified', 'rejected'] },
    confidence: { type: 'number', minimum: 0, maximum: 1 }
  }
} as const;

const researchTaskSchema = {
  type: 'object',
  required: ['query', 'location'],
  additionalProperties: false,
  properties: {
    query: { type: 'string', minLength: 1, maxLength: 500 },
    location: { type: 'string', minLength: 1, maxLength: 200 },
    category: { type: 'string', maxLength: 100 },
    maxLeads: { type: 'integer', minimum: 1, maximum: 2500 }
  }
} as const;

const reindexSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    limit: { type: 'integer', minimum: 1, maximum: 64 },
    ids: { type: 'array', maxItems: 64, items: { type: 'string', minLength: 1, maxLength: 128 } }
  }
} as const;

const crawlSchema = {
  type: 'object',
  required: ['urls'],
  additionalProperties: false,
  properties: {
    urls: { type: 'array', minItems: 1, maxItems: 20, items: { type: 'string', minLength: 1, maxLength: 2048 } },
    options: {
      type: 'object',
      maxProperties: 4,
      additionalProperties: false,
      properties: {
        timeout: { type: 'integer', minimum: 1000, maximum: 120000 },
        batchSize: { type: 'integer', minimum: 1, maximum: 5 },
        delay: { type: 'integer', minimum: 0, maximum: 5000 },
        maxResponseSize: { type: 'integer', minimum: 1024, maximum: 10485760 }
      }
    }
  }
} as const;

const extractSchema = {
  type: 'object',
  required: ['html'],
  additionalProperties: false,
  properties: {
    html: { type: 'string', minLength: 1, maxLength: 1000000 },
    url: { type: 'string', maxLength: 2048 }
  }
} as const;

const openRouterGenerateSchema = {
  type: 'object',
  required: ['model', 'messages'],
  additionalProperties: false,
  properties: {
    model: { type: 'string', minLength: 1, maxLength: 200 },
    messages: {
      type: 'array',
      minItems: 1,
      maxItems: 30,
      items: {
        type: 'object',
        required: ['role', 'content'],
        additionalProperties: false,
        properties: {
          role: { type: 'string', enum: ['system', 'user', 'assistant'] },
          content: { type: 'string', maxLength: 10000 }
        }
      }
    },
    max_tokens: { type: 'integer', minimum: 1, maximum: 4096 },
    temperature: { type: 'number', minimum: 0, maximum: 2 },
    top_p: { type: 'number', minimum: 0, maximum: 1 }
  }
} as const;

const leadsQuerySchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    search: { type: 'string', maxLength: 500 },
    category: { type: 'string', maxLength: 100 },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    offset: { type: 'integer', minimum: 0, maximum: 1000000 }
  }
} as const;

const providerSearchQuerySchema = {
  type: 'object',
  required: ['query', 'location'],
  additionalProperties: false,
  properties: {
    query: { type: 'string', minLength: 1, maxLength: 500 },
    location: { type: 'string', minLength: 1, maxLength: 200 },
    category: { type: 'string', maxLength: 100 },
    limit: { type: 'integer', minimum: 1, maximum: 2500 },
    offset: { type: 'integer', minimum: 0, maximum: 1000000 }
  }
} as const;

export function registerRoutes(app: FastifyInstance, config: any = {}, dependencies: RouteDependencies = {}) {
  const db = getDatabase();
  const registry = dependencies.registry || new ProviderRegistry();
  const crawler = dependencies.crawler || new CrawlerService();
  const extractor = dependencies.extractor || new ContentExtractor();
  const openRouterService = dependencies.openRouterService || new OpenRouterService(config.OPENROUTER_API_KEY, config.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1');
  const startResearchWorker = dependencies.startResearchWorker === true;
  const embeddingService = dependencies.embeddingService || new CloudflareEmbeddingService({
    enabled: (config.CLOUDFLARE_EMBEDDINGS_ENABLED === true || config.CLOUDFLARE_EMBEDDINGS_ENABLED === 'true') && config.CLOUDFLARE_WORKERS_FREE_PLAN_CONFIRMED === true,
    accountId: config.CLOUDFLARE_ACCOUNT_ID,
    apiToken: config.CLOUDFLARE_API_TOKEN,
    dailyCharacterBudget: config.CLOUDFLARE_EMBEDDING_DAILY_CHAR_BUDGET
  });

  // Provider activation is deny-by-default. An API key alone must never enable
  // a service because it may incur charges. Only explicitly approved provider
  // IDs from APPROVED_ZERO_COST_PROVIDERS are eligible for registration.
  if (!dependencies.registry) {
    const approvedProviders = new Set(
      String(config.APPROVED_ZERO_COST_PROVIDERS || '')
        .split(',')
        .map((provider: string) => provider.trim().toLowerCase())
        .filter(Boolean)
    );
    const isApproved = (provider: string) => approvedProviders.has(provider);

    if (isApproved('geoapify') && config.GEOAPIFY_FREE_PLAN_CONFIRMED === true && config.GEOAPIFY_API_KEY) {
      registry.register(new GeoapifyProvider(config.GEOAPIFY_API_KEY));
    }
  }


  let researchWorkerTimer: ReturnType<typeof setInterval> | undefined;
  let researchRecoveryTimer: ReturnType<typeof setInterval> | undefined;
  let researchLeaseHeartbeat: ReturnType<typeof setInterval> | undefined;
  let researchWorkerRunning = false;
  let activeResearchTask: Promise<void> | undefined;

  const runNextResearchTask = async (): Promise<void> => {
    if (!startResearchWorker || researchWorkerRunning) return;
    const claimed = db.claimNextResearchTask(120);
    if (!claimed) return;

    researchWorkerRunning = true;
    researchLeaseHeartbeat = setInterval(() => {
      db.renewResearchTaskLease(claimed.id, 120);
    }, 30000);

    const processing = processResearchTask(
      claimed.id, db, registry, openRouterService, crawler, extractor, embeddingService, app
    );
    activeResearchTask = processing;
    try {
      await processing;
    } catch (error) {
      const errorType = error instanceof Error ? error.name : 'UnknownError';
      db.updateResearchTaskStatus(claimed.id, 'failed', undefined, 'Research task failed (' + errorType + ')');
      app.log.error({ taskId: claimed.id, errorType }, 'Research task worker failed');
    } finally {
      if (researchLeaseHeartbeat) clearInterval(researchLeaseHeartbeat);
      researchLeaseHeartbeat = undefined;
      activeResearchTask = undefined;
      researchWorkerRunning = false;
    }
  };

  if (startResearchWorker) {
    app.addHook('onReady', async () => {
      db.recoverExpiredResearchTasks(3);
      researchWorkerTimer = setInterval(() => {
        void runNextResearchTask().catch(error => {
          app.log.error({ error: error instanceof Error ? error.message : 'Unknown worker error' }, 'Research worker poll failed');
        });
      }, 1000);
      researchRecoveryTimer = setInterval(() => {
        db.recoverExpiredResearchTasks(3);
      }, 30000);
      void runNextResearchTask();
    });

    app.addHook('onClose', async () => {
      if (researchWorkerTimer) clearInterval(researchWorkerTimer);
      if (researchRecoveryTimer) clearInterval(researchRecoveryTimer);
      if (researchLeaseHeartbeat) clearInterval(researchLeaseHeartbeat);
      if (activeResearchTask) {
        await Promise.race([
          activeResearchTask,
          new Promise(resolve => setTimeout(resolve, 5000))
        ]);
      }
    });
  }

  app.get('/health', async (request, reply) => {
    return { status: 'ok', timestamp: new Date().toISOString() };
  });

  app.post('/leads/reindex-embeddings', { schema: { body: reindexSchema } }, async (request, reply) => {
    if (!embeddingService.isEnabled()) {
      return reply.code(503).send({ error: 'Semantic embeddings are disabled until a verified Free plan is explicitly enabled' });
    }
    const body = (request.body || {}) as { limit?: number; ids?: string[] };
    const limit = Math.min(64, Math.max(1, Number.parseInt(String(body.limit || 64), 10) || 64));
    const ids = Array.isArray(body.ids) ? body.ids.filter(id => typeof id === 'string').slice(0, 64) : undefined;
    const pending = db.getLeadsMissingEmbeddings(limit, ids);
    const processed = await embedLeadBatchSafely(pending, db, embeddingService, app);
    return {
      requested: pending.length,
      processed,
      remaining: db.countLeadsMissingEmbeddings(),
      model: embeddingService.modelId
    };
  });

  app.get('/leads', { schema: { querystring: leadsQuerySchema } }, async (request, reply) => {
    const { category, search, limit = 50, offset = 0 } = request.query as any;

    if (search) {
      const safeLimit = Math.min(100, Math.max(1, Number.parseInt(String(limit), 10) || 50));
      const safeOffset = Math.max(0, Number.parseInt(String(offset), 10) || 0);
      if (embeddingService.isEnabled() && isSafeSearchForEmbedding(String(search))) {
        try {
          const [queryVector] = await embeddingService.embed([String(search)]);
          if (queryVector) return db.searchLeadsHybrid(String(search), queryVector, embeddingService.modelId, safeLimit, safeOffset);
        } catch (error) {
          app.log.warn({ error: error instanceof Error ? error.message : 'Embedding search unavailable' }, 'Using local FTS5 search');
        }
      }
      return db.searchLeads(String(search), safeLimit, safeOffset);
    }

    if (category) {
      return db.getLeadsByCategory(category, parseInt(limit));
    }

    return db.getLeadsByCategory('general', parseInt(limit));
  });

  app.get('/leads/review-queue', async () => {
    return db.getReviewQueue().map(row => LeadModel.fromDbRow(row));
  });

  app.post('/leads/:id/review', { schema: { body: reviewSchema } }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const data = request.body as { status?: string; confidence?: number };
    if (data.status !== 'verified' && data.status !== 'rejected') {
      return reply.status(400).send({ error: 'status must be verified or rejected' });
    }
    if (data.confidence !== undefined &&
      (typeof data.confidence !== 'number' || !Number.isFinite(data.confidence) || data.confidence < 0 || data.confidence > 1)) {
      return reply.status(400).send({ error: 'confidence must be a number between 0 and 1' });
    }
    try {
      const updated = db.setLeadVerification(id, data.status, data.confidence);
      if (!updated) return reply.status(404).send({ error: 'Lead not found' });
      return { id, status: data.status, confidence: data.confidence ?? null, success: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid review decision';
      return reply.status(400).send({ error: message });
    }
  });

  app.get('/leads/:id/evidence', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!db.getLeadById(id)) return reply.status(404).send({ error: 'Lead not found' });
    return db.getLeadEvidenceByLeadId(id);
  });

  app.get('/leads/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const lead = db.getLeadById(id);

    if (!lead) {
      return reply.status(404).send({ error: 'Lead not found' });
    }

    return lead;
  });

  app.post('/leads', { schema: { body: leadCreateSchema } }, async (request, reply) => {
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
      await embedLeadSafely(savedLead, db, embeddingService, app);
      return { id: savedLead.id, success: true, lead: savedLead };
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Unknown error';
      return reply.status(400).send({ error: message });
    }
  });

  app.put('/leads/:id', { schema: { body: leadUpdateSchema } }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const data = request.body as any;

    const success = db.updateLead(id, data);

    if (!success) {
      return reply.status(404).send({ error: 'Lead not found' });
    }

    const updatedLead = db.getLeadById(id);
    if (updatedLead) await embedLeadSafely(updatedLead, db, embeddingService, app);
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

  app.post('/research/tasks', { schema: { body: researchTaskSchema } }, async (request, reply) => {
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

    if (startResearchWorker) {
      return { id, success: true, status: 'pending' };
    }

    try {
      await processResearchTask(id, db, registry, openRouterService, crawler, extractor, embeddingService, app);
    } catch (error) {
      const errorType = error instanceof Error ? error.name : 'UnknownError';
      db.updateResearchTaskStatus(id, 'failed', undefined, 'Research task failed (' + errorType + ')');
      app.log.error({ taskId: id, errorType }, 'Synchronous research task processing failed');
    }

    const task = db.getResearchTask(id);
    return { id, success: true, status: task?.status || 'processing' };
  });

  app.get('/providers/quotas', async (request, reply) => {
    return registry.getQuotaInfo();
  });

  app.get('/providers/search', { schema: { querystring: providerSearchQuerySchema } }, async (request, reply) => {
    const { query, location, category, limit = 20, offset = 0 } = request.query as any;

    if (!query) {
      return reply.status(400).send({ error: 'Query parameter required' });
    }

    const results = await registry.searchAll(query, {
      location,
      category,
      limit: parseInt(limit),
      offset: parseInt(offset)
    });

    return results;
  });

  app.post('/crawl', { schema: { body: crawlSchema } }, async (request, reply) => {
    const data = request.body as { urls: string[]; options?: any };

    if (!data.urls || !Array.isArray(data.urls)) {
      return reply.status(400).send({ error: 'urls array required' });
    }

    const results = await crawler.crawlMultiple(data.urls, data.options || {});

    return results;
  });

  app.post('/extract', { schema: { body: extractSchema } }, async (request, reply) => {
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

  app.post('/openrouter/generate', { schema: { body: openRouterGenerateSchema } }, async (request, reply) => {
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
  crawler: CrawlerService,
  extractor: ContentExtractor,
  embeddingService?: CloudflareEmbeddingService,
  app?: FastifyInstance
) {
  db.updateResearchTaskStatus(id, 'processing');

  try {
    const task = db.getResearchTask(id);
    if (!task) {
      console.error(`Research task ${id} not found`);
      db.updateResearchTaskStatus(id, 'failed', undefined, 'Research task not found');
      return;
    }

    // Step 1: Discover candidate businesses through configured providers.
    const searchResult = await registry.searchAll(task.query, {
      location: task.location,
      category: task.category ?? undefined,
      limit: task.max_leads
    });

    // Step 2: Crawl a bounded number of candidate websites and extract structured data.
    // The crawler applies the existing DNS/IP/redirect protections. Failed crawls
    // remain visible in evidence metadata and do not silently discard provider results.
    const crawlUrls = Array.from(new Set(searchResult
      .map(result => result.website)
      .filter((website): website is string => typeof website === 'string' && /^https?:\/\//i.test(website))))
      .slice(0, Math.min(task.max_leads, 10));
    const crawlResults = crawlUrls.length > 0
      ? await crawler.crawlMultiple(crawlUrls, { maxPages: 1, maxDepth: 0, batchSize: 3, delay: 100 })
      : [];
    const crawlByUrl = new Map(crawlResults.map(result => [normalizeEvidenceUrl(result.url), result]));

    const candidates: DiscoveryResult[] = [];
    const seenCandidates = new Set<string>();
    for (const result of searchResult) {
      const crawl = result.website ? crawlByUrl.get(normalizeEvidenceUrl(result.website)) : undefined;
      const enriched: DiscoveryResult = { ...result, metadata: { ...(result.metadata || {}) } };
      if (crawl) {
        const fetchedAt = new Date().toISOString();
        let extractedItems: ReturnType<ContentExtractor['extract']>['structuredData'] = [];
        let contentHash: string | undefined;
        let fieldEvidence: Record<string, { sourceFormat: 'json-ld' | 'microdata'; pointer: string }> = {};
        if (crawl.success) {
          contentHash = createHash('sha256').update(crawl.content).digest('hex');
          extractedItems = extractor.extract(crawl.content, crawl.url).structuredData;
          const matchingIndex = extractedItems.findIndex(item =>
            isBusinessStructuredType(item.type) &&
            normalizeBusinessName(readStructuredText(item.properties.name)) === normalizeBusinessName(result.name)
          );
          const matching = matchingIndex >= 0 ? extractedItems[matchingIndex] : undefined;
          if (matching) {
            const properties = matching.properties;
            const fieldPropertyMap: Record<string, string> = {
              name: 'name', email: 'email', phone: 'telephone',
              website: 'url', address: 'address', description: 'description'
            };
            for (const [field, property] of Object.entries(fieldPropertyMap)) {
              if (properties[property] !== undefined && properties[property] !== null) {
                fieldEvidence[field] = {
                  sourceFormat: matching.sourceFormat,
                  pointer: `structuredData[${matchingIndex}].properties.${property}`
                };
              }
            }
            enriched.email = enriched.email ?? readStructuredText(properties.email);
            enriched.phone = enriched.phone ?? readStructuredText(properties.telephone);
            enriched.website = enriched.website ?? readStructuredText(properties.url);
            enriched.address = enriched.address ?? readStructuredAddress(properties.address);
            enriched.description = enriched.description ?? readStructuredText(properties.description);
          }
        }
        const structuredSummaries = extractedItems
          .filter(item => isBusinessStructuredType(item.type))
          .slice(0, 20)
          .map(item => ({ type: item.type, name: readStructuredText(item.properties.name) ?? null }));
        enriched.metadata = {
          ...enriched.metadata,
          researchEvidence: {
            provenanceCompleteness: 'field_pointers_recorded',
            provider: result.source,
            fieldEvidence,
            extractorVersion: CONTENT_EXTRACTOR_VERSION,
            securityDecisions: {
              crawlerPolicy: 'bounded-http-v1',
              dnsResolution: 'public-address-validation-and-pinned-connection',
              privateNetworkAccess: 'denied',
              redirects: 'disabled',
              contentEncoding: 'identity-only',
              outcome: crawl.success ? 'fetch-completed' : 'fetch-failed'
            },
            discoveryWebsite: result.website ?? null,
            fetchedUrl: crawl.url,
            fetchedAt,
            crawlSuccess: crawl.success,
            crawlTimeMs: crawl.metadata.crawlTime,
            pageTitle: crawl.title || null,
            contentSha256: contentHash ?? null,
            crawlError: crawl.error ?? crawl.metadata.error ?? null,
            structuredEntities: structuredSummaries,
          },
        };

        if (crawl.success) {
          for (const item of extractedItems) {
            if (!isBusinessStructuredType(item.type)) continue;
            const name = readStructuredText(item.properties.name);
            if (!name) continue;
            const website = readStructuredText(item.properties.url) ?? result.website;
            const address = readStructuredAddress(item.properties.address) ?? result.address;
            const dedupeKey = normalizeBusinessName(name) + '|' + (website || address || '');
            if (seenCandidates.has(dedupeKey) || normalizeBusinessName(name) === normalizeBusinessName(result.name)) continue;
            seenCandidates.add(dedupeKey);
            candidates.push({
              id: `structured-${createHash('sha256').update(dedupeKey).digest('hex').slice(0, 20)}`,
              name,
              email: readStructuredText(item.properties.email),
              phone: readStructuredText(item.properties.telephone),
              website,
              address,
              latitude: readStructuredNumber((item.properties.geo as Record<string, unknown> | undefined)?.latitude),
              longitude: readStructuredNumber((item.properties.geo as Record<string, unknown> | undefined)?.longitude),
              category: result.category || item.type.split(/[\/#]/).pop()!.toLowerCase(),
              description: readStructuredText(item.properties.description),
              source: result.source,
              metadata: {
                ...result.metadata,
                extractedFromStructuredData: true,
                structuredType: item.type,
                researchEvidence: enriched.metadata.researchEvidence,
              },
            });
          }
        }
      }
      const baseKey = normalizeBusinessName(enriched.name) + '|' + (enriched.website || enriched.address || '');
      if (!seenCandidates.has(baseKey)) {
        seenCandidates.add(baseKey);
        candidates.push(enriched);
      }
    }
    const normalizedCandidates = candidates.slice(0, task.max_leads);

    // Step 3: Create orchestration service and run AI analysis over discovered and extracted candidates.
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
          leads: normalizedCandidates,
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

    // Step 4: Persist normalized provider and structured-data candidates.
    // LeadModel/database validation remains the final gate; all new records enter
    // the manual-review queue as pending rather than being marked verified by AI.
    const leadsToEmbed: Lead[] = [];
  for (const result of normalizedCandidates) {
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

      const savedLead = db.addLeadWithEvidence(leadInput, buildLeadEvidence(id, result.source ?? source, result.metadata));
      if (embeddingService && app) leadsToEmbed.push(savedLead);
    }

    // Step 5: Update task with completion status and auditable evidence summaries.
    if (embeddingService && app && leadsToEmbed.length > 0) {
    await embedLeadBatchSafely(leadsToEmbed, db, embeddingService, app);
  }

  const finalResults = {
      leads: normalizedCandidates,
      analysis: researchResult?.analysis ?? null,
      verification: researchResult?.verification ?? null,
      sources: researchResult?.sources ?? Array.from(new Set(normalizedCandidates.map((lead) => lead.source).filter(Boolean))),
      researchStatus: researchResult ? 'ai_analysis_and_quality_review' : (quotaError ? 'quota_limited_raw_results' : 'analysis_unavailable')
    };

    db.updateResearchTaskStatus(id, 'completed', finalResults);

  } catch (error) {
    const errorType = error instanceof Error ? error.name : 'UnknownError';
    app?.log.error({ taskId: id, errorType }, 'Research task execution failed');
    db.updateResearchTaskStatus(id, 'failed', undefined, 'Research task failed (' + errorType + ')');
  }
}
function isSafeSearchForEmbedding(query: string): boolean {
  if (!query.trim() || query.length > 500) return false;
  const hasEmail = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(query);
  const hasUrl = /https?:\/\/|www\./i.test(query);
  const hasPhone = /\+?\d[\d\s().-]{7,}\d/.test(query);
  const hasStreetAddress = /\b\d{1,6}\s+[\p{L}\d .'-]{2,50}\s+(street|st|road|rd|avenue|ave|lane|ln|boulevard|blvd)\b/iu.test(query);
  return !hasEmail && !hasUrl && !hasPhone && !hasStreetAddress;
}

function sanitizeEmbeddingText(value: unknown): string {
  return String(value || '')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, ' ')
    .replace(/https?:\/\/\S+|www\.\S+/gi, ' ')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, ' ')
    .replace(/\b\d{1,6}\s+[\p{L}\d .'-]{2,50}\s+(street|st|road|rd|avenue|ave|lane|ln|boulevard|blvd)\b/giu, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildLeadEmbeddingText(lead: Pick<Lead, 'category' | 'description'>): string {
  const category = sanitizeEmbeddingText(lead.category);
  const description = sanitizeEmbeddingText(lead.description).slice(0, 6000);
  const parts = [category ? 'Category: ' + category : '', description ? 'Description: ' + description : ''].filter(Boolean);
  return parts.join('\n').slice(0, 8000);
}

async function embedLeadSafely(lead: Lead, db: LeadDatabase, embeddingService: CloudflareEmbeddingService, app: FastifyInstance): Promise<void> {
  await embedLeadBatchSafely([lead], db, embeddingService, app);
}

async function embedLeadBatchSafely(leads: Lead[], db: LeadDatabase, embeddingService: CloudflareEmbeddingService, app: FastifyInstance): Promise<number> {
  if (!embeddingService.isEnabled() || leads.length === 0) return 0;
  let processed = 0;
  const items = leads.map(lead => ({ lead, text: buildLeadEmbeddingText(lead) })).filter(item => item.text.length > 0);
  const batchSize = 64;

  for (let index = 0; index < items.length; index += batchSize) {
    const batch = items.slice(index, index + batchSize);
    try {
      const vectors = await embeddingService.embed(batch.map(item => item.text));
      vectors.forEach((vector, vectorIndex) => {
        const lead = batch[vectorIndex]?.lead;
        if (lead && vector) {
          db.storeLeadEmbedding(lead.id, vector, embeddingService.modelId);
          processed++;
        }
      });
    } catch (error) {
      // Never log lead text or contact data. FTS5 remains the local fallback.
      app.log.warn({ error: error instanceof Error ? error.message : 'Embedding unavailable' }, 'Lead embedding batch deferred');
      break;
    }
    if (index + batchSize < items.length) {
      // Keep batch requests below a conservative 4 requests/second.
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }
  return processed;
}

function normalizeEvidenceUrl(value: string): string {
  try {
    const url = new URL(value);
    url.hash = '';
    return url.toString().replace(/\/$/, '').toLowerCase();
  } catch {
    return value.trim().toLowerCase();
  }
}

function normalizeBusinessName(value: string | undefined): string {
  return (value || '').normalize('NFKC').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ');
}

function readStructuredText(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      const result = readStructuredText(item);
      if (result) return result;
    }
  }
  return undefined;
}

function readStructuredNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return undefined;
}

function readStructuredAddress(value: unknown): string | undefined {
  const direct = readStructuredText(value);
  if (direct) return direct;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const address = value as Record<string, unknown>;
  const parts = ['streetAddress', 'addressLocality', 'addressRegion', 'postalCode', 'addressCountry']
    .map(key => readStructuredText(address[key]))
    .filter((part): part is string => Boolean(part));
  return parts.length ? parts.join(', ') : undefined;
}

function isBusinessStructuredType(type: string): boolean {
  return /(?:Organization|LocalBusiness|MedicalBusiness|Dentist|Physician|ProfessionalService|HealthAndBeautyBusiness)$/i.test(type);
}
function buildLeadEvidence(
  taskId: string,
  provider: string,
  metadata: Record<string, unknown>
): Omit<LeadEvidenceInput, 'leadId'> | undefined {
  const evidence = metadata.researchEvidence;
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) return undefined;
  const value = evidence as Record<string, unknown>;
  if (typeof value.fetchedAt !== 'string' || typeof value.crawlSuccess !== 'boolean') return undefined;
  const structuredEntities = Array.isArray(value.structuredEntities)
    ? value.structuredEntities.flatMap(item => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
        const entity = item as Record<string, unknown>;
        if (typeof entity.type !== 'string') return [];
        return [{ type: entity.type, name: typeof entity.name === 'string' ? entity.name : null }];
      })
    : [];
  return {
    taskId,
    provider,
    discoveryUrl: typeof value.discoveryWebsite === 'string' ? value.discoveryWebsite : undefined,
    fetchedUrl: typeof value.fetchedUrl === 'string' ? value.fetchedUrl : undefined,
    fetchedAt: value.fetchedAt,
    crawlSuccess: value.crawlSuccess,
    pageTitle: typeof value.pageTitle === 'string' ? value.pageTitle : undefined,
    contentSha256: typeof value.contentSha256 === 'string' ? value.contentSha256 : undefined,
    structuredEntities,
    fieldEvidence: value.fieldEvidence && typeof value.fieldEvidence === 'object' && !Array.isArray(value.fieldEvidence)
      ? value.fieldEvidence as LeadEvidenceInput['fieldEvidence'] : {},
    extractorVersion: typeof value.extractorVersion === 'string' ? value.extractorVersion : undefined,
    securityDecisions: value.securityDecisions && typeof value.securityDecisions === 'object' && !Array.isArray(value.securityDecisions)
      ? value.securityDecisions as Record<string, unknown> : {},
    crawlError: typeof value.crawlError === 'string' ? value.crawlError : undefined,
  };
}

 } }
} as const;

const leadBodyProperties = {
  name: { type: 'string', minLength: 1, maxLength: 200 },
  email: { type: 'string', maxLength: 320 },
  phone: { type: 'string', maxLength: 50 },
  website: { type: 'string', maxLength: 2048 },
  address: { type: 'string', maxLength: 1000 },
  latitude: { type: 'number', minimum: -90, maximum: 90 },
  longitude: { type: 'number', minimum: -180, maximum: 180 },
  category: { type: 'string', minLength: 1, maxLength: 100 },
  description: { type: 'string', maxLength: 20000 },
  source: { type: 'string', maxLength: 100 },
  metadata: { type: 'object', maxProperties: 100, additionalProperties: true }
} as const;

const leadCreateSchema = {
  type: 'object',
  required: ['name'],
  additionalProperties: false,
  properties: leadBodyProperties
} as const;

const leadUpdateSchema = {
  type: 'object',
  minProperties: 1,
  additionalProperties: false,
  properties: leadBodyProperties
} as const;

const reviewSchema = {
  type: 'object',
  required: ['status'],
  additionalProperties: false,
  properties: {
    status: { type: 'string', enum: ['verified', 'rejected'] },
    confidence: { type: 'number', minimum: 0, maximum: 1 }
  }
} as const;

const researchTaskSchema = {
  type: 'object',
  required: ['query', 'location'],
  additionalProperties: false,
  properties: {
    query: { type: 'string', minLength: 1, maxLength: 500 },
    location: { type: 'string', minLength: 1, maxLength: 200 },
    category: { type: 'string', maxLength: 100 },
    maxLeads: { type: 'integer', minimum: 1, maximum: 2500 }
  }
} as const;

const reindexSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    limit: { type: 'integer', minimum: 1, maximum: 64 },
    ids: { type: 'array', maxItems: 64, items: { type: 'string', minLength: 1, maxLength: 128 } }
  }
} as const;

const crawlSchema = {
  type: 'object',
  required: ['urls'],
  additionalProperties: false,
  properties: {
    urls: { type: 'array', minItems: 1, maxItems: 20, items: { type: 'string', minLength: 1, maxLength: 2048 } },
    options: {
      type: 'object',
      maxProperties: 4,
      additionalProperties: false,
      properties: {
        timeout: { type: 'integer', minimum: 1000, maximum: 120000 },
        batchSize: { type: 'integer', minimum: 1, maximum: 5 },
        delay: { type: 'integer', minimum: 0, maximum: 5000 },
        maxResponseSize: { type: 'integer', minimum: 1024, maximum: 10485760 }
      }
    }
  }
} as const;

const extractSchema = {
  type: 'object',
  required: ['html'],
  additionalProperties: false,
  properties: {
    html: { type: 'string', minLength: 1, maxLength: 1000000 },
    url: { type: 'string', maxLength: 2048 }
  }
} as const;

const openRouterGenerateSchema = {
  type: 'object',
  required: ['model', 'messages'],
  additionalProperties: false,
  properties: {
    model: { type: 'string', minLength: 1, maxLength: 200 },
    messages: {
      type: 'array',
      minItems: 1,
      maxItems: 30,
      items: {
        type: 'object',
        required: ['role', 'content'],
        additionalProperties: false,
        properties: {
          role: { type: 'string', enum: ['system', 'user', 'assistant'] },
          content: { type: 'string', maxLength: 10000 }
        }
      }
    },
    max_tokens: { type: 'integer', minimum: 1, maximum: 4096 },
    temperature: { type: 'number', minimum: 0, maximum: 2 },
    top_p: { type: 'number', minimum: 0, maximum: 1 }
  }
} as const;

const leadsQuerySchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    search: { type: 'string', maxLength: 500 },
    category: { type: 'string', maxLength: 100 },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    offset: { type: 'integer', minimum: 0, maximum: 1000000 }
  }
} as const;

const providerSearchQuerySchema = {
  type: 'object',
  required: ['query', 'location'],
  additionalProperties: false,
  properties: {
    query: { type: 'string', minLength: 1, maxLength: 500 },
    location: { type: 'string', minLength: 1, maxLength: 200 },
    category: { type: 'string', maxLength: 100 },
    limit: { type: 'integer', minimum: 1, maximum: 2500 },
    offset: { type: 'integer', minimum: 0, maximum: 1000000 }
  }
} as const;

export function registerRoutes(app: FastifyInstance, config: any = {}, dependencies: RouteDependencies = {}) {
  const db = getDatabase();
  const registry = dependencies.registry || new ProviderRegistry();
  const crawler = dependencies.crawler || new CrawlerService();
  const extractor = dependencies.extractor || new ContentExtractor();
  const openRouterService = dependencies.openRouterService || new OpenRouterService(config.OPENROUTER_API_KEY, config.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1');
  const startResearchWorker = dependencies.startResearchWorker === true;
  const embeddingService = dependencies.embeddingService || new CloudflareEmbeddingService({
    enabled: (config.CLOUDFLARE_EMBEDDINGS_ENABLED === true || config.CLOUDFLARE_EMBEDDINGS_ENABLED === 'true') && config.CLOUDFLARE_WORKERS_FREE_PLAN_CONFIRMED === true,
    accountId: config.CLOUDFLARE_ACCOUNT_ID,
    apiToken: config.CLOUDFLARE_API_TOKEN,
    dailyCharacterBudget: config.CLOUDFLARE_EMBEDDING_DAILY_CHAR_BUDGET
  });

  // Provider activation is deny-by-default. An API key alone must never enable
  // a service because it may incur charges. Only explicitly approved provider
  // IDs from APPROVED_ZERO_COST_PROVIDERS are eligible for registration.
  if (!dependencies.registry) {
    const approvedProviders = new Set(
      String(config.APPROVED_ZERO_COST_PROVIDERS || '')
        .split(',')
        .map((provider: string) => provider.trim().toLowerCase())
        .filter(Boolean)
    );
    const isApproved = (provider: string) => approvedProviders.has(provider);

    if (isApproved('geoapify') && config.GEOAPIFY_FREE_PLAN_CONFIRMED === true && config.GEOAPIFY_API_KEY) {
      registry.register(new GeoapifyProvider(config.GEOAPIFY_API_KEY));
    }
  }


  let researchWorkerTimer: ReturnType<typeof setInterval> | undefined;
  let researchRecoveryTimer: ReturnType<typeof setInterval> | undefined;
  let researchLeaseHeartbeat: ReturnType<typeof setInterval> | undefined;
  let researchWorkerRunning = false;
  let activeResearchTask: Promise<void> | undefined;

  const runNextResearchTask = async (): Promise<void> => {
    if (!startResearchWorker || researchWorkerRunning) return;
    const claimed = db.claimNextResearchTask(120);
    if (!claimed) return;

    researchWorkerRunning = true;
    researchLeaseHeartbeat = setInterval(() => {
      db.renewResearchTaskLease(claimed.id, 120);
    }, 30000);

    const processing = processResearchTask(
      claimed.id, db, registry, openRouterService, crawler, extractor, embeddingService, app
    );
    activeResearchTask = processing;
    try {
      await processing;
    } catch (error) {
      const errorType = error instanceof Error ? error.name : 'UnknownError';
      db.updateResearchTaskStatus(claimed.id, 'failed', undefined, 'Research task failed (' + errorType + ')');
      app.log.error({ taskId: claimed.id, errorType }, 'Research task worker failed');
    } finally {
      if (researchLeaseHeartbeat) clearInterval(researchLeaseHeartbeat);
      researchLeaseHeartbeat = undefined;
      activeResearchTask = undefined;
      researchWorkerRunning = false;
    }
  };

  if (startResearchWorker) {
    app.addHook('onReady', async () => {
      db.recoverExpiredResearchTasks(3);
      researchWorkerTimer = setInterval(() => {
        void runNextResearchTask().catch(error => {
          app.log.error({ error: error instanceof Error ? error.message : 'Unknown worker error' }, 'Research worker poll failed');
        });
      }, 1000);
      researchRecoveryTimer = setInterval(() => {
        db.recoverExpiredResearchTasks(3);
      }, 30000);
      void runNextResearchTask();
    });

    app.addHook('onClose', async () => {
      if (researchWorkerTimer) clearInterval(researchWorkerTimer);
      if (researchRecoveryTimer) clearInterval(researchRecoveryTimer);
      if (researchLeaseHeartbeat) clearInterval(researchLeaseHeartbeat);
      if (activeResearchTask) {
        await Promise.race([
          activeResearchTask,
          new Promise(resolve => setTimeout(resolve, 5000))
        ]);
      }
    });
  }

  app.get('/health', async (request, reply) => {
    return { status: 'ok', timestamp: new Date().toISOString() };
  });

  app.post('/leads/reindex-embeddings', { schema: { body: reindexSchema } }, async (request, reply) => {
    if (!embeddingService.isEnabled()) {
      return reply.code(503).send({ error: 'Semantic embeddings are disabled until a verified Free plan is explicitly enabled' });
    }
    const body = (request.body || {}) as { limit?: number; ids?: string[] };
    const limit = Math.min(64, Math.max(1, Number.parseInt(String(body.limit || 64), 10) || 64));
    const ids = Array.isArray(body.ids) ? body.ids.filter(id => typeof id === 'string').slice(0, 64) : undefined;
    const pending = db.getLeadsMissingEmbeddings(limit, ids);
    const processed = await embedLeadBatchSafely(pending, db, embeddingService, app);
    return {
      requested: pending.length,
      processed,
      remaining: db.countLeadsMissingEmbeddings(),
      model: embeddingService.modelId
    };
  });

  app.get('/leads', { schema: { querystring: leadsQuerySchema } }, async (request, reply) => {
    const { category, search, limit = 50, offset = 0 } = request.query as any;

    if (search) {
      const safeLimit = Math.min(100, Math.max(1, Number.parseInt(String(limit), 10) || 50));
      const safeOffset = Math.max(0, Number.parseInt(String(offset), 10) || 0);
      if (embeddingService.isEnabled() && isSafeSearchForEmbedding(String(search))) {
        try {
          const [queryVector] = await embeddingService.embed([String(search)]);
          if (queryVector) return db.searchLeadsHybrid(String(search), queryVector, embeddingService.modelId, safeLimit, safeOffset);
        } catch (error) {
          app.log.warn({ error: error instanceof Error ? error.message : 'Embedding search unavailable' }, 'Using local FTS5 search');
        }
      }
      return db.searchLeads(String(search), safeLimit, safeOffset);
    }

    if (category) {
      return db.getLeadsByCategory(category, parseInt(limit));
    }

    return db.getLeadsByCategory('general', parseInt(limit));
  });

  app.get('/leads/review-queue', async () => {
    return db.getReviewQueue().map(row => LeadModel.fromDbRow(row));
  });

  app.post('/leads/:id/review', { schema: { body: reviewSchema } }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const data = request.body as { status?: string; confidence?: number };
    if (data.status !== 'verified' && data.status !== 'rejected') {
      return reply.status(400).send({ error: 'status must be verified or rejected' });
    }
    if (data.confidence !== undefined &&
      (typeof data.confidence !== 'number' || !Number.isFinite(data.confidence) || data.confidence < 0 || data.confidence > 1)) {
      return reply.status(400).send({ error: 'confidence must be a number between 0 and 1' });
    }
    try {
      const updated = db.setLeadVerification(id, data.status, data.confidence);
      if (!updated) return reply.status(404).send({ error: 'Lead not found' });
      return { id, status: data.status, confidence: data.confidence ?? null, success: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid review decision';
      return reply.status(400).send({ error: message });
    }
  });

  app.get('/leads/:id/evidence', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!db.getLeadById(id)) return reply.status(404).send({ error: 'Lead not found' });
    return db.getLeadEvidenceByLeadId(id);
  });

  app.get('/leads/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const lead = db.getLeadById(id);

    if (!lead) {
      return reply.status(404).send({ error: 'Lead not found' });
    }

    return lead;
  });

  app.post('/leads', { schema: { body: leadCreateSchema } }, async (request, reply) => {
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
      await embedLeadSafely(savedLead, db, embeddingService, app);
      return { id: savedLead.id, success: true, lead: savedLead };
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Unknown error';
      return reply.status(400).send({ error: message });
    }
  });

  app.put('/leads/:id', { schema: { body: leadUpdateSchema } }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const data = request.body as any;

    const success = db.updateLead(id, data);

    if (!success) {
      return reply.status(404).send({ error: 'Lead not found' });
    }

    const updatedLead = db.getLeadById(id);
    if (updatedLead) await embedLeadSafely(updatedLead, db, embeddingService, app);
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

  app.post('/research/tasks', { schema: { body: researchTaskSchema } }, async (request, reply) => {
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

    if (startResearchWorker) {
      return { id, success: true, status: 'pending' };
    }

    try {
      await processResearchTask(id, db, registry, openRouterService, crawler, extractor, embeddingService, app);
    } catch (error) {
      const errorType = error instanceof Error ? error.name : 'UnknownError';
      db.updateResearchTaskStatus(id, 'failed', undefined, 'Research task failed (' + errorType + ')');
      app.log.error({ taskId: id, errorType }, 'Synchronous research task processing failed');
    }

    const task = db.getResearchTask(id);
    return { id, success: true, status: task?.status || 'processing' };
  });

  app.get('/providers/quotas', async (request, reply) => {
    return registry.getQuotaInfo();
  });

  app.get('/providers/search', { schema: { querystring: providerSearchQuerySchema } }, async (request, reply) => {
    const { query, location, category, limit = 20, offset = 0 } = request.query as any;

    if (!query) {
      return reply.status(400).send({ error: 'Query parameter required' });
    }

    const results = await registry.searchAll(query, {
      location,
      category,
      limit: parseInt(limit),
      offset: parseInt(offset)
    });

    return results;
  });

  app.post('/crawl', { schema: { body: crawlSchema } }, async (request, reply) => {
    const data = request.body as { urls: string[]; options?: any };

    if (!data.urls || !Array.isArray(data.urls)) {
      return reply.status(400).send({ error: 'urls array required' });
    }

    const results = await crawler.crawlMultiple(data.urls, data.options || {});

    return results;
  });

  app.post('/extract', { schema: { body: extractSchema } }, async (request, reply) => {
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

  app.post('/openrouter/generate', { schema: { body: openRouterGenerateSchema } }, async (request, reply) => {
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
  crawler: CrawlerService,
  extractor: ContentExtractor,
  embeddingService?: CloudflareEmbeddingService,
  app?: FastifyInstance
) {
  db.updateResearchTaskStatus(id, 'processing');

  try {
    const task = db.getResearchTask(id);
    if (!task) {
      console.error(`Research task ${id} not found`);
      db.updateResearchTaskStatus(id, 'failed', undefined, 'Research task not found');
      return;
    }

    // Step 1: Discover candidate businesses through configured providers.
    const searchResult = await registry.searchAll(task.query, {
      location: task.location,
      category: task.category ?? undefined,
      limit: task.max_leads
    });

    // Step 2: Crawl a bounded number of candidate websites and extract structured data.
    // The crawler applies the existing DNS/IP/redirect protections. Failed crawls
    // remain visible in evidence metadata and do not silently discard provider results.
    const crawlUrls = Array.from(new Set(searchResult
      .map(result => result.website)
      .filter((website): website is string => typeof website === 'string' && /^https?:\/\//i.test(website))))
      .slice(0, Math.min(task.max_leads, 10));
    const crawlResults = crawlUrls.length > 0
      ? await crawler.crawlMultiple(crawlUrls, { maxPages: 1, maxDepth: 0, batchSize: 3, delay: 100 })
      : [];
    const crawlByUrl = new Map(crawlResults.map(result => [normalizeEvidenceUrl(result.url), result]));

    const candidates: DiscoveryResult[] = [];
    const seenCandidates = new Set<string>();
    for (const result of searchResult) {
      const crawl = result.website ? crawlByUrl.get(normalizeEvidenceUrl(result.website)) : undefined;
      const enriched: DiscoveryResult = { ...result, metadata: { ...(result.metadata || {}) } };
      if (crawl) {
        const fetchedAt = new Date().toISOString();
        let extractedItems: ReturnType<ContentExtractor['extract']>['structuredData'] = [];
        let contentHash: string | undefined;
        let fieldEvidence: Record<string, { sourceFormat: 'json-ld' | 'microdata'; pointer: string }> = {};
        if (crawl.success) {
          contentHash = createHash('sha256').update(crawl.content).digest('hex');
          extractedItems = extractor.extract(crawl.content, crawl.url).structuredData;
          const matchingIndex = extractedItems.findIndex(item =>
            isBusinessStructuredType(item.type) &&
            normalizeBusinessName(readStructuredText(item.properties.name)) === normalizeBusinessName(result.name)
          );
          const matching = matchingIndex >= 0 ? extractedItems[matchingIndex] : undefined;
          if (matching) {
            const properties = matching.properties;
            const fieldPropertyMap: Record<string, string> = {
              name: 'name', email: 'email', phone: 'telephone',
              website: 'url', address: 'address', description: 'description'
            };
            for (const [field, property] of Object.entries(fieldPropertyMap)) {
              if (properties[property] !== undefined && properties[property] !== null) {
                fieldEvidence[field] = {
                  sourceFormat: matching.sourceFormat,
                  pointer: `structuredData[${matchingIndex}].properties.${property}`
                };
              }
            }
            enriched.email = enriched.email ?? readStructuredText(properties.email);
            enriched.phone = enriched.phone ?? readStructuredText(properties.telephone);
            enriched.website = enriched.website ?? readStructuredText(properties.url);
            enriched.address = enriched.address ?? readStructuredAddress(properties.address);
            enriched.description = enriched.description ?? readStructuredText(properties.description);
          }
        }
        const structuredSummaries = extractedItems
          .filter(item => isBusinessStructuredType(item.type))
          .slice(0, 20)
          .map(item => ({ type: item.type, name: readStructuredText(item.properties.name) ?? null }));
        enriched.metadata = {
          ...enriched.metadata,
          researchEvidence: {
            provenanceCompleteness: 'field_pointers_recorded',
            provider: result.source,
            fieldEvidence,
            extractorVersion: CONTENT_EXTRACTOR_VERSION,
            securityDecisions: {
              crawlerPolicy: 'bounded-http-v1',
              dnsResolution: 'public-address-validation-and-pinned-connection',
              privateNetworkAccess: 'denied',
              redirects: 'disabled',
              contentEncoding: 'identity-only',
              outcome: crawl.success ? 'fetch-completed' : 'fetch-failed'
            },
            discoveryWebsite: result.website ?? null,
            fetchedUrl: crawl.url,
            fetchedAt,
            crawlSuccess: crawl.success,
            crawlTimeMs: crawl.metadata.crawlTime,
            pageTitle: crawl.title || null,
            contentSha256: contentHash ?? null,
            crawlError: crawl.error ?? crawl.metadata.error ?? null,
            structuredEntities: structuredSummaries,
          },
        };

        if (crawl.success) {
          for (const item of extractedItems) {
            if (!isBusinessStructuredType(item.type)) continue;
            const name = readStructuredText(item.properties.name);
            if (!name) continue;
            const website = readStructuredText(item.properties.url) ?? result.website;
            const address = readStructuredAddress(item.properties.address) ?? result.address;
            const dedupeKey = normalizeBusinessName(name) + '|' + (website || address || '');
            if (seenCandidates.has(dedupeKey) || normalizeBusinessName(name) === normalizeBusinessName(result.name)) continue;
            seenCandidates.add(dedupeKey);
            candidates.push({
              id: `structured-${createHash('sha256').update(dedupeKey).digest('hex').slice(0, 20)}`,
              name,
              email: readStructuredText(item.properties.email),
              phone: readStructuredText(item.properties.telephone),
              website,
              address,
              latitude: readStructuredNumber((item.properties.geo as Record<string, unknown> | undefined)?.latitude),
              longitude: readStructuredNumber((item.properties.geo as Record<string, unknown> | undefined)?.longitude),
              category: result.category || item.type.split(/[\/#]/).pop()!.toLowerCase(),
              description: readStructuredText(item.properties.description),
              source: result.source,
              metadata: {
                ...result.metadata,
                extractedFromStructuredData: true,
                structuredType: item.type,
                researchEvidence: enriched.metadata.researchEvidence,
              },
            });
          }
        }
      }
      const baseKey = normalizeBusinessName(enriched.name) + '|' + (enriched.website || enriched.address || '');
      if (!seenCandidates.has(baseKey)) {
        seenCandidates.add(baseKey);
        candidates.push(enriched);
      }
    }
    const normalizedCandidates = candidates.slice(0, task.max_leads);

    // Step 3: Create orchestration service and run AI analysis over discovered and extracted candidates.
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
          leads: normalizedCandidates,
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

    // Step 4: Persist normalized provider and structured-data candidates.
    // LeadModel/database validation remains the final gate; all new records enter
    // the manual-review queue as pending rather than being marked verified by AI.
    const leadsToEmbed: Lead[] = [];
  for (const result of normalizedCandidates) {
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

      const savedLead = db.addLeadWithEvidence(leadInput, buildLeadEvidence(id, result.source ?? source, result.metadata));
      if (embeddingService && app) leadsToEmbed.push(savedLead);
    }

    // Step 5: Update task with completion status and auditable evidence summaries.
    if (embeddingService && app && leadsToEmbed.length > 0) {
    await embedLeadBatchSafely(leadsToEmbed, db, embeddingService, app);
  }

  const finalResults = {
      leads: normalizedCandidates,
      analysis: researchResult?.analysis ?? null,
      verification: researchResult?.verification ?? null,
      sources: researchResult?.sources ?? Array.from(new Set(normalizedCandidates.map((lead) => lead.source).filter(Boolean))),
      researchStatus: researchResult ? 'ai_analysis_and_quality_review' : (quotaError ? 'quota_limited_raw_results' : 'analysis_unavailable')
    };

    db.updateResearchTaskStatus(id, 'completed', finalResults);

  } catch (error) {
    const errorType = error instanceof Error ? error.name : 'UnknownError';
    app?.log.error({ taskId: id, errorType }, 'Research task execution failed');
    db.updateResearchTaskStatus(id, 'failed', undefined, 'Research task failed (' + errorType + ')');
  }
}
function isSafeSearchForEmbedding(query: string): boolean {
  if (!query.trim() || query.length > 500) return false;
  const hasEmail = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(query);
  const hasUrl = /https?:\/\/|www\./i.test(query);
  const hasPhone = /\+?\d[\d\s().-]{7,}\d/.test(query);
  const hasStreetAddress = /\b\d{1,6}\s+[\p{L}\d .'-]{2,50}\s+(street|st|road|rd|avenue|ave|lane|ln|boulevard|blvd)\b/iu.test(query);
  return !hasEmail && !hasUrl && !hasPhone && !hasStreetAddress;
}

function sanitizeEmbeddingText(value: unknown): string {
  return String(value || '')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, ' ')
    .replace(/https?:\/\/\S+|www\.\S+/gi, ' ')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, ' ')
    .replace(/\b\d{1,6}\s+[\p{L}\d .'-]{2,50}\s+(street|st|road|rd|avenue|ave|lane|ln|boulevard|blvd)\b/giu, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildLeadEmbeddingText(lead: Pick<Lead, 'category' | 'description'>): string {
  const category = sanitizeEmbeddingText(lead.category);
  const description = sanitizeEmbeddingText(lead.description).slice(0, 6000);
  const parts = [category ? 'Category: ' + category : '', description ? 'Description: ' + description : ''].filter(Boolean);
  return parts.join('\n').slice(0, 8000);
}

async function embedLeadSafely(lead: Lead, db: LeadDatabase, embeddingService: CloudflareEmbeddingService, app: FastifyInstance): Promise<void> {
  await embedLeadBatchSafely([lead], db, embeddingService, app);
}

async function embedLeadBatchSafely(leads: Lead[], db: LeadDatabase, embeddingService: CloudflareEmbeddingService, app: FastifyInstance): Promise<number> {
  if (!embeddingService.isEnabled() || leads.length === 0) return 0;
  let processed = 0;
  const items = leads.map(lead => ({ lead, text: buildLeadEmbeddingText(lead) })).filter(item => item.text.length > 0);
  const batchSize = 64;

  for (let index = 0; index < items.length; index += batchSize) {
    const batch = items.slice(index, index + batchSize);
    try {
      const vectors = await embeddingService.embed(batch.map(item => item.text));
      vectors.forEach((vector, vectorIndex) => {
        const lead = batch[vectorIndex]?.lead;
        if (lead && vector) {
          db.storeLeadEmbedding(lead.id, vector, embeddingService.modelId);
          processed++;
        }
      });
    } catch (error) {
      // Never log lead text or contact data. FTS5 remains the local fallback.
      app.log.warn({ error: error instanceof Error ? error.message : 'Embedding unavailable' }, 'Lead embedding batch deferred');
      break;
    }
    if (index + batchSize < items.length) {
      // Keep batch requests below a conservative 4 requests/second.
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }
  return processed;
}

function normalizeEvidenceUrl(value: string): string {
  try {
    const url = new URL(value);
    url.hash = '';
    return url.toString().replace(/\/$/, '').toLowerCase();
  } catch {
    return value.trim().toLowerCase();
  }
}

function normalizeBusinessName(value: string | undefined): string {
  return (value || '').normalize('NFKC').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ');
}

function readStructuredText(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      const result = readStructuredText(item);
      if (result) return result;
    }
  }
  return undefined;
}

function readStructuredNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return undefined;
}

function readStructuredAddress(value: unknown): string | undefined {
  const direct = readStructuredText(value);
  if (direct) return direct;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const address = value as Record<string, unknown>;
  const parts = ['streetAddress', 'addressLocality', 'addressRegion', 'postalCode', 'addressCountry']
    .map(key => readStructuredText(address[key]))
    .filter((part): part is string => Boolean(part));
  return parts.length ? parts.join(', ') : undefined;
}

function isBusinessStructuredType(type: string): boolean {
  return /(?:Organization|LocalBusiness|MedicalBusiness|Dentist|Physician|ProfessionalService|HealthAndBeautyBusiness)$/i.test(type);
}
function buildLeadEvidence(
  taskId: string,
  provider: string,
  metadata: Record<string, unknown>
): Omit<LeadEvidenceInput, 'leadId'> | undefined {
  const evidence = metadata.researchEvidence;
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) return undefined;
  const value = evidence as Record<string, unknown>;
  if (typeof value.fetchedAt !== 'string' || typeof value.crawlSuccess !== 'boolean') return undefined;
  const structuredEntities = Array.isArray(value.structuredEntities)
    ? value.structuredEntities.flatMap(item => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
        const entity = item as Record<string, unknown>;
        if (typeof entity.type !== 'string') return [];
        return [{ type: entity.type, name: typeof entity.name === 'string' ? entity.name : null }];
      })
    : [];
  return {
    taskId,
    provider,
    discoveryUrl: typeof value.discoveryWebsite === 'string' ? value.discoveryWebsite : undefined,
    fetchedUrl: typeof value.fetchedUrl === 'string' ? value.fetchedUrl : undefined,
    fetchedAt: value.fetchedAt,
    crawlSuccess: value.crawlSuccess,
    pageTitle: typeof value.pageTitle === 'string' ? value.pageTitle : undefined,
    contentSha256: typeof value.contentSha256 === 'string' ? value.contentSha256 : undefined,
    structuredEntities,
    fieldEvidence: value.fieldEvidence && typeof value.fieldEvidence === 'object' && !Array.isArray(value.fieldEvidence)
      ? value.fieldEvidence as LeadEvidenceInput['fieldEvidence'] : {},
    extractorVersion: typeof value.extractorVersion === 'string' ? value.extractorVersion : undefined,
    securityDecisions: value.securityDecisions && typeof value.securityDecisions === 'object' && !Array.isArray(value.securityDecisions)
      ? value.securityDecisions as Record<string, unknown> : {},
    crawlError: typeof value.crawlError === 'string' ? value.crawlError : undefined,
  };
}

