// n8n Workflow SDK code for AI Growth OS — Module 1
// Business Discovery & Search Engine
// Uses OpenRouter (NOT FreeLLMAPI) with SQLite integration
// Validate with: validate_workflow on this file.

import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

// OpenRouter configuration from project environment
const QWEN_MODEL = 'qwen/qwen3.8-27b:free';
const GEMMA_MODEL = 'google/gemma-4-31b:free';
const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

export default workflow('module1-business-discovery', 'AI Growth OS — Module 1 — Business Discovery & Search Engine')
  // Node 01: Webhook Trigger
  .add(
    node('webhook', 'Receive Business Discovery Request')
      .trigger('POST', '/discover')
      .responseMode('onReceived')
  )
  // Node 02: Set — Validate Input
  .add(
    node('set', 'Validate Input')
      .set('mode', 'manual')
      .set('keepOnlySet', true)
      .set('set', [
        { name: 'validated-query', value: expr('=$json.query'), type: 'string' },
        { name: 'validated-location', value: expr('=$json.location'), type: 'string' },
        { name: 'validated-category', value: expr('=$json.category'), type: 'string' },
        { name: 'validated-limit', value: expr('=$json.limit || 25'), type: 'number' },
        { name: 'validated-country', value: expr('=$json.country'), type: 'string' },
      ])
  )
  // Node 03: HTTP Request — Prepare Discovery Task
  .add(
    node('httpRequest', 'Prepare Discovery Task')
      .httpRequest()
      .method('POST')
      .url('https://ai-growth-os.local:3000/research/tasks')
      .jsonParameters(true)
      .bodyParameters({
        query: expr('=$json.validated-query'),
        location: expr('=$json.validated-location'),
        category: expr('=$json.validated-category'),
        maxLeads: expr('=$json.validated-limit'),
      })
  )
  // Node 04: HTTP Request — Execute Module 1 Discovery
  .add(
    node('httpRequest', 'Execute Module 1 Discovery')
      .httpRequest()
      .method('POST')
      .url('https://ai-growth-os.local:3000/providers/search')
      .jsonParameters(true)
      .bodyParameters({
        query: expr('=$json.validated-query'),
        location: expr('=$json.validated-location'),
        category: expr('=$json.validated-category'),
        limit: expr('=$json.validated-limit'),
      })
  )
  // Node 05: IfElse — Has Provider Results?
  .add(
    node('ifElse', 'Has Provider Results?')
      .ifElse(
        expr('=$json.length > 0'),
        // true branch: Has results — inline node definition
        .onTrue(
          node('set', 'Normalize Business Records')
            .set('mode', 'manual')
            .set('keepOnlySet', true)
            .set('set', [
              { name: 'normalizedLeads', value: expr('=$json'), type: 'any' },
            ])
        ),
        // false branch: No results → Handle Invalid Input
        .onFalse(
          node('set', 'Handle Invalid Input')
            .set('mode', 'manual')
            .set('keepOnlySet', true)
            .set('set', [
              { name: 'error', value: expr('={ error: "No provider results found for the given criteria" }'), type: 'any' },
            ])
        )
      )
  )
  // Node 06: Set — Normalize Business Records (true branch from ifElse)
  // Connected via .onTrue() above, but also added for explicit connection
  .add(
    node('set', 'Normalize Business Records')
      .set('mode', 'manual')
      .set('keepOnlySet', true)
      .set('set', [
        { name: 'normalizedLeads', value: expr('=$json'), type: 'any' },
      ])
  )
  // Node 07: Function — Deduplicate Businesses
  // Using plain loop, not .filter() — .filter() not available in SDK builder code
  .add(
    node('function', 'Deduplicate Businesses')
      .functionCode(function () {
        // Deduplicate using name + address key (matching app logic)
        // Key format: result.name + '-' + result.address
        const seen = new Set();
        const results = ($json.normalizedLeads || []);
        const uniqueResults = [];
        for (let i = 0; i < results.length; i++) {
          const result = results[i];
          const key = String(result.name) + '-' + String(result.address);
          if (!seen.has(key)) {
            seen.add(key);
            uniqueResults.push(result);
          }
        }
        return uniqueResults;
      })
  )
  // Node 08: HTTP Request — Persist Lead to SQLite
  .add(
    node('httpRequest', 'Persist Lead to SQLite')
      .httpRequest()
      .method('POST')
      .url('https://ai-growth-os.local:3000/leads')
      .jsonParameters(true)
      .bodyParameters({
        name: expr('=$json.name'),
        website: expr('=$json.website'),
        address: expr('=$json.address'),
        category: expr('=$json.category'),
        source: expr('=$json.source'),
      })
  )
  // Node 09: HTTP Request — FreeLLMAPI Research (Qwen via OpenRouter)
  .add(
    node('httpRequest', 'FreeLLMAPI Research (Qwen)')
      .httpRequest()
      .method('POST')
      .url(OPENROUTER_ENDPOINT)
      .jsonParameters(true)
      .bodyParameters({
        model: expr('=$env.QWEN_MODEL || "qwen/qwen3.8-27b:free"'),
        messages: expr('=[{ role: "system", content: "You are the primary research orchestration model for AI Growth OS. Analyze the following business discovery results and provide a comprehensive analysis. }, { role: "user", content: "Discovery results: " + JSON.stringify($json.normalizedLeads) }]'),
        max_tokens: expr('=$env.MAX_TOKENS || 1000'),
        temperature: expr('=$env.TEMPERATURE || 0.7'),
      })
      .headerParameters([
        { name: 'Content-Type', value: 'application/json' },
        { name: 'Authorization', value: 'Bearer {{ $env.OPENROUTER_API_KEY }}' },
        { name: 'HTTP-Referer', value: '{{ $env.OPENROUTER_REFERER || "https://ai-growth-os.local" }}' },
        { name: 'X-Title', value: '{{ $env.OPENROUTER_TITLE || "AI Growth OS" }}' },
      ])
  )
  // Node 10: HTTP Request — Independent AI Verification (Gemma via OpenRouter)
  .add(
    node('httpRequest', 'Independent AI Verification (Gemma)')
      .httpRequest()
      .method('POST')
      .url(OPENROUTER_ENDPOINT)
      .jsonParameters(true)
      .bodyParameters({
        model: expr('=$env.GEMMA_MODEL || "google/gemma-4-31b:free"'),
        messages: expr('=[{ role: "system", content: "You are the independent verification model for AI Growth OS. Provide an independent analysis that does NOT simply repeat the primary model"s analysis. }, { role: "user", content: "Discovery results: " + JSON.stringify($json.normalizedLeads) }]'),
        max_tokens: expr('=$env.MAX_TOKENS || 1000'),
        temperature: expr('=$env.TEMPERATURE || 0.7'),
      })
      .headerParameters([
        { name: 'Content-Type', value: 'application/json' },
        { name: 'Authorization', value: 'Bearer {{ $env.OPENROUTER_API_KEY }}' },
        { name: 'HTTP-Referer', value: '{{ $env.OPENROUTER_REFERER || "https://ai-growth-os.local" }}' },
        { name: 'X-Title', value: '{{ $env.OPENROUTER_TITLE || "AI Growth OS" }}' },
      ])
  )
  // Node 11: Merge — Aggregate Discovery Report (combineByPosition)
  .add(
    node('merge', 'Aggregate Discovery Report')
      .merge('combineByPosition')
  )
  // Node 12: Set — Set Aggregated Response
  .add(
    node('set', 'Set Aggregated Response')
      .set('mode', 'manual')
      .set('keepOnlySet', true)
      .set('set', [
        { name: 'final-report', value: expr('={ researchAnalysis: $json.researchAnalysis, verification: $json.verification, leads: $json.leads, source: "ai-growth-os-module1" }'), type: 'any' },
      ])
  )
;

// Connections between nodes
// Node 01 → Node 02: Webhook → Validate Input
.connect(
  'Receive Business Discovery Request',
  'Validate Input'
)
// Node 02 → Node 03: Validate Input → Prepare Discovery Task
.connect(
  'Validate Input',
  'Prepare Discovery Task'
)
// Node 03 → Node 04: Prepare Discovery Task → Execute Module 1 Discovery
.connect(
  'Prepare Discovery Task',
  'Execute Module 1 Discovery'
)
// Node 04 → Node 05: Execute Module 1 Discovery → Has Provider Results?
.connect(
  'Execute Module 1 Discovery',
  'Has Provider Results?'
)
// Node 05 true branch → Node 06: Normalize Business Records
.connect(
  'Has Provider Results?.true',
  'Normalize Business Records'
// Node 06 → Node 07: Normalize Business Records → Deduplicate Businesses
)
.connect(
  'Normalize Business Records',
  'Deduplicate Businesses'
// Node 07 → Node 08: Deduplicate Businesses → Persist Lead to SQLite
)
.connect(
  'Deduplicate Businesses',
  'Persist Lead to SQLite'
// Node 08 → Node 09: Persist Lead to SQLite → FreeLLMAPI Research (Qwen)
)
.connect(
  'Persist Lead to SQLite',
  'FreeLLMAPI Research (Qwen)'
)
// Node 09 → Node 11: FreeLLMAPI Research (Qwen) → Aggregate Discovery Report
)
.connect(
  'FreeLLMAPI Research (Qwen)',
  'Aggregate Discovery Report'
// Node 10 → Node 11: Independent AI Verification (Gemma) → Aggregate Discovery Report
)
.connect(
  'Independent AI Verification (Gemma)',
  'Aggregate Discovery Report'
// Node 11 → Node 12: Aggregate Discovery Report → Set Aggregated Response
)
.connect(
  'Aggregate Discovery Report',
  'Set Aggregated Response'
);

// Note: Node 13 (Handle Invalid Input) is defined via .onFalse() on Node 05's ifElse
// It connects through the ifElse true/false branches. The error node sets an error state.
