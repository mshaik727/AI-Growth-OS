import { workflow, node, trigger, ifElse, merge, splitInBatches, nextBatch, expr } from '@n8n/workflow-sdk';

// ──────────────────────────────────────────────────────────────────────
// Node 01 — Webhook Trigger (Receive Business Discovery Request)
// ──────────────────────────────────────────────────────────────────────
const webhookTrigger = trigger({
  type: 'n8n-nodes-base.webhook',
  version: 2.1,
  config: {
    name: 'Receive Business Discovery Request',
    httpMethod: 'POST',
    path: 'discover',
  },
});

// ──────────────────────────────────────────────────────────────────────
// Node 02 — Validate Input
// ──────────────────────────────────────────────────────────────────────
const validateInput = node({
  type: 'n8n-nodes-base.set',
  version: 3.4,
  config: {
    name: 'Validate Input',
    mode: 'manual',
    includeOtherFields: true,
    assignments: [
      {
        id: 'validated-query',
        name: 'query',
        value: expr('{{ $json.query }}'),
        type: 'string',
      },
      {
        id: 'validated-location',
        name: 'location',
        value: expr('{{ $json.location }}'),
        type: 'string',
      },
      {
        id: 'validated-category',
        name: 'category',
        value: expr('{{ $json.category }}'),
        type: 'string',
      },
      {
        id: 'validated-limit',
        name: 'limit',
        value: expr('{{ $json.limit || 25 }}'),
        type: 'number',
      },
      {
        id: 'validated-country',
        name: 'country',
        value: expr('{{ $json.country }}'),
        type: 'string',
      },
    ],
  },
});

// Validation guard: check query is present and not empty
const queryIsNotEmpty = ifElse({
  version: 2.2,
  config: {
    name: 'Query Is Not Empty?',
    parameters: {
      conditions: {
        options: { caseSensitive: true, typeValidation: 'strict' },
        conditions: [
          {
            leftValue: expr('{{ $json.query }}'),
            operator: { type: 'string', operation: 'isNotEmpty' },
          },
        ],
        combinator: 'and',
      },
    },
  },
});

// ──────────────────────────────────────────────────────────────────────
// Node 03 — Prepare Discovery Task
// ──────────────────────────────────────────────────────────────────────
// Calls POST /research/tasks to create a research task in the application
const prepareDiscoveryTask = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.3,
  config: {
    name: 'Prepare Discovery Task',
    executeOnce: true,
    method: 'POST',
    url: 'https://ai-growth-os.local:3000/research/tasks',
    headers: {
      'Content-Type': 'application/json',
    },
    bodyParameters: {
      query: expr('{{ $json.query }}'),
      location: expr('{{ $json.location }}'),
      category: expr('{{ $json.category }}'),
      maxLeads: expr('{{ $json.limit }}'),
    },
  },
});

// ──────────────────────────────────────────────────────────────────────
// Node 04 — Execute Module 1 Discovery
// ──────────────────────────────────────────────────────────────────────
// Calls POST /providers/search to search all configured providers
const executeDiscovery = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.3,
  config: {
    name: 'Execute Module 1 Discovery',
    executeOnce: true,
    method: 'POST',
    url: 'https://ai-growth-os.local:3000/providers/search',
    headers: {
      'Content-Type': 'application/json',
    },
    bodyParameters: {
      query: expr('{{ $json.query }}'),
      location: expr('{{ $json.location }}'),
      category: expr('{{ $json.category }}'),
      limit: expr('{{ $json.limit }}'),
    },
  },
});

// ──────────────────────────────────────────────────────────────────────
// Node 05 — Validate Provider Results
// ──────────────────────────────────────────────────────────────────────
// ifElse check: do we have results?
const hasResults = ifElse({
  version: 2.2,
  config: {
    name: 'Has Provider Results?',
    parameters: {
      conditions: {
        options: { caseSensitive: true, typeValidation: 'strict' },
        conditions: [
          {
            leftValue: expr('{{ $json.length > 0 }}'),
            operator: { type: 'boolean', operation: 'isTrue' },
          },
        ],
        combinator: 'and',
      },
    },
  },
});

// ──────────────────────────────────────────────────────────────────────
// Node 06 — Normalize Business Records
// ──────────────────────────────────────────────────────────────────────
// Normalize the provider results into lead format
const normalizeRecords = node({
  type: 'n8n-nodes-base.set',
  version: 3.4,
  config: {
    name: 'Normalize Business Records',
    mode: 'manual',
    includeOtherFields: true,
    assignments: [
      {
        id: 'normalized',
        name: 'normalizedLeads',
        value: expr('{{ $json } }'),
        type: 'any',
      },
    ],
  },
});

// ──────────────────────────────────────────────────────────────────────
// Node 07 — Deduplicate Businesses
// ──────────────────────────────────────────────────────────────────────
// Use the application's dedupe logic via a simple set-key approach
// Key matches: "${result.name}-${result.address}" (same as ResearchOrchestrationService.ts)
const deduplicate = node({
  type: 'n8n-nodes-base.function',
  version: 1,
  config: {
    name: 'Deduplicate Businesses',
    parameters: {
      functionCode: `
// Simple dedupe using name + address key (matching app logic)
const seen = new Set();
const results = $json.normalizedLeads || [];
return results.filter((result: any) => {
  const key = \`${result.name}-${result.address}\`;
  if (seen.has(key)) {
    return false;
  }
  seen.add(key);
  return true;
});
      `,
    },
  },
});

// ──────────────────────────────────────────────────────────────────────
// Node 08 — Persist Discovery Results (SQLite through application)
// ──────────────────────────────────────────────────────────────────────
// We'll use splitInBatches to persist each lead individually
// The merge node combines results from the batch processing

// Individual lead persist node - will be used in batch processing
const persistLead = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.3,
  config: {
    name: 'Persist Lead to SQLite',
    executeOnce: true,
    method: 'POST',
    url: 'https://ai-growth-os.local:3000/leads',
    headers: {
      'Content-Type': 'application/json',
    },
    bodyParameters: {
      name: expr('{{ $json.name }}'),
      website: expr('{{ $json.website }}'),
      address: expr('{{ $json.address }}'),
      category: expr('{{ $json.category }}'),
      source: expr('{{ $json.source }}'),
    },
  },
});

// Batch processing: split leads into individual persist calls
const batchPersistLeads = splitInBatches({
  version: 3,
  config: {
    name: 'Batch Persist Leads',
    parameters: { batchSize: 1 },
  },
});

// ──────────────────────────────────────────────────────────────────────
// Node 09 — FreeLLMAPI Research (Qwen - primary reasoning)
// ──────────────────────────────────────────────────────────────────────
// Calls POST /openrouter/generate with Qwen model for primary reasoning
// Uses FreeLLMAPI integration via the application proxy endpoint
const freeLlmaPIResearch = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.3,
  config: {
    name: 'FreeLLMAPI Research',
    executeOnce: true,
    method: 'POST',
    url: 'https://ai-growth-os.local:3000/openrouter/generate',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': expr('Bearer {{ $env.FREE_LLMAPI_API_KEY }}'),
      'HTTP-Referer': expr('{{ $env.FREE_LLMAPI_REFERER || "https://ai-growth-os.local" }}'),
      'X-Title': expr('{{ $env.FREE_LLMAPI_TITLE || "AI Growth OS" }}'),
    },
    bodyParameters: {
      model: expr('{{ $env.QWEN_MODEL || "qwen/qwen3.8-27b:free" }}'),
      messages: expr('{{ [{ role: "system", content: "You are the primary research orchestration model for AI Growth OS. Analyze the following business discovery results and provide a comprehensive analysis. " }, { role: "user", content: "Discovery results: " + $json.normalizedLeads | JSON.stringify }] }}'),
      max_tokens: expr('{{ $env.MAX_TOKENS || 1000 }}'),
      temperature: expr('{{ $env.TEMPERATURE || 0.7 }}'),
    },
  },
});

// ──────────────────────────────────────────────────────────────────────
// Node 10 — Independent AI Verification (Gemma - independent analysis)
// ──────────────────────────────────────────────────────────────────────
// Calls POST /openrouter/generate with Gemma model for independent verification
// Gemma must independently evaluate evidence, not simply repeat Qwen
const gemmaVerification = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.3,
  config: {
    name: 'Independent AI Verification',
    executeOnce: true,
    method: 'POST',
    url: 'https://ai-growth-os.local:3000/openrouter/generate',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': expr('Bearer {{ $env.FREE_LLMAPI_API_KEY }}'),
      'HTTP-Referer': expr('{{ $env.FREE_LLMAPI_REFERER || "https://ai-growth-os.local" }}'),
      'X-Title': expr('{{ $env.FREE_LLMAPI_TITLE || "AI Growth OS" }}'),
    },
    bodyParameters: {
      model: expr('{{ $env.GEMMA_MODEL || "google/gemma-4-31b:free" }}'),
      messages: expr('{{ [{ role: "system", content: "You are the independent verification model for AI Growth OS. Provide an independent analysis that does NOT simply repeat the primary model\'s analysis. " }, { role: "user", content: "Discovery results: " + $json.normalizedLeads | JSON.stringify }] }}'),
      max_tokens: expr('{{ $env.MAX_TOKENS || 1000 }}'),
      temperature: expr('{{ $env.TEMPERATURE || 0.7 }}'),
    },
  },
});

// ──────────────────────────────────────────────────────────────────────
// Node 11 — Aggregate Discovery Report
// ──────────────────────────────────────────────────────────────────────
// Merge the FreeLLMAPI research and Gemma verification results
const aggregateReport = merge({
  version: 3.2,
  config: {
    name: 'Aggregate Discovery Report',
    parameters: {
      mode: 'combine',
      combineBy: 'combineByPosition',
    },
  },
});

// Set the final aggregated response
const setAggregatedResponse = node({
  type: 'n8n-nodes-base.set',
  version: 3.4,
  config: {
    name: 'Set Aggregated Response',
    mode: 'manual',
    includeOtherFields: true,
    assignments: [
      {
        id: 'final-report',
        name: 'finalReport',
        value: expr('{{ { researchAnalysis: $json.researchAnalysis, verification: $json.verification, leads: $json.leads, source: "ai-growth-os-module1" } } }'),
        type: 'any',
      },
    ],
  },
});

// ──────────────────────────────────────────────────────────────────────
// Node 12 — Return Discovery Response
// ──────────────────────────────────────────────────────────────────────
// The webhook trigger's output will contain the final data

// ──────────────────────────────────────────────────────────────────────
// Error handling branches (shared across the workflow)
// ──────────────────────────────────────────────────────────────────────
// Handle invalid input (empty query)
const handleInvalidInput = ifElse({
  version: 2.2,
  config: {
    name: 'Handle Invalid Input',
    parameters: {
      conditions: {
        options: { caseSensitive: true, typeValidation: 'strict' },
        conditions: [
          {
            leftValue: expr('{{ $json.query }}'),
            operator: { type: 'string', operation: 'isEmpty' },
          },
        ],
        combinator: 'and',
      },
    },
  },
});

// ──────────────────────────────────────────────────────────────────────
// Build the complete workflow
// ──────────────────────────────────────────────────────────────────────
export default workflow('ai-growth-os-module1', 'AI Growth OS — Module 1 — Business Discovery & Search Engine')
  // Start with webhook trigger
  .add(webhookTrigger)

  // Branch: valid vs invalid input
  .to(validateInput)
  .to(queryIsNotEmpty.onTrue(normalizeRecords).onFalse(handleInvalidInput))

  // Valid input path continues
  .add(prepareDiscoveryTask)
  .to(executeDiscovery)
  .to(hasResults.onTrue(normalizeRecords).onFalse(handleInvalidInput))

  // Normalize the business records
  .to(normalizeRecords)

  // Deduplicate businesses
  .to(deduplicate)

  // Persist leads to SQLite via batch processing
  .add(batchPersistLeads)
  .onEachBatch(
    persistLead.to(nextBatch(batchPersistLeads))
  )
  .onDone(normalizeRecords)

  // FreeLLMAPI Research (Qwen - primary reasoning, runs in parallel with Gemma)
  .add(freeLlmaPIResearch)

  // Independent AI Verification (Gemma - independent analysis, runs in parallel with Qwen)
  .add(gemmaVerification)

  // Merge AI research and verification results
  .add(aggregateReport)
  .to(setAggregatedResponse)

  // Final output - the aggregated result
  .add(setAggregatedResponse);