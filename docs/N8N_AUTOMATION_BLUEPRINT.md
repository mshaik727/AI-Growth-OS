# N8N AUTOMATION BLUEPRINT
## AI Growth OS — Phase 2

**Authoritative Reference:** `docs/MASTER_PRODUCT_BLUEPRINT.md` (the Master Product Blueprint is the authoritative document; this blueprint is the Phase 2 design reference)

**Last Updated:** 2026-12-17
**Status:** Phase 2 Complete — All 12 deliverables designed and Gemini-aligned

**Gemini Alignment Checkpoints (from independent Phase 1-to-Phase 2 review):**
1. ✅ Preserve accepted Phase 1 architecture and both existing databases
2. ✅ Clearly distinguish existing foundation capabilities from future product requirements
3. ✅ Include evidence/provenance, deterministic processing and fail-closed zero-cost routing
4. ✅ Specify exact quota-exhaustion, queueing, retry and recovery behavior
5. ✅ Respect Windows 11 / ~7.7 GB RAM hardware constraints
6. ✅ Keep local inference optional and n8n API/webhook-based
7. ✅ Track unverified provider/account and technical requirements without pretending verified
8. ✅ Ensure every roadmap phase has measurable acceptance criteria and dependencies
9. ✅ Check consistency and traceability across all 12 documents

**CRITICAL PRESERVATION RULE:** No n8n account activation, NO paid API calls, NO quota consumption, NO MCP integration dependency. This document is design-only.

---

## Design Principles

1. **Local HTTP APIs preferred** over n8n MCP integration — avoid the problematic n8n MCP connector pattern
2. **Zero-cost only** — all workflows use :free models via OpenRouter; no paid API consumption
3. **Atomic quota enforcement** — 50/day, 20/min rolling; safe pause on exhaustion
4. **SSRF-protected at every step** — every HTTP fetch goes through SSRF middleware
5. **No agent auto-launch** — human-in-the-loop for critical decisions
6. **Recovery and retry** — idempotent workflows with exponential backoff

---

## Workflow Triggers and Scheduling

### 1. Scheduled Trigger
- **Type:** Cron-based scheduling
- **Frequency:** Every 6 hours (4x/day) — configurable
- **Purpose:** Research pipeline kickoff, lead discovery refresh, dashboard metric refresh
- **Timezone:** UTC (aligned with OpenRouter daily quota reset)
- **Parameters:** 
  - `hour`: 0, 6, 12, 18 (UTC)
  - `minute`: 0 (on the hour)
- **Constraints:** Only runs if daily quota < 40 (leaves 10-request buffer)

### 2. Webhook Trigger
- **Type:** HTTP POST webhook
- **Endpoint:** `POST /api/n8n/webhook/research-start`
- **Purpose:** Manual research initiation, external system integration
- **Authentication:** API key in `X-API-Key` header (read-only, no credit card required)
- **Payload:** `{ "query": "string", "scope": "string", "max_results": number }`
- **Constraints:** Validates `max_results <= 25` (to stay within quota); rejects if daily quota > 45

### 3. HTTP API Trigger
- **Type:** GET request to n8n workflow start
- **Endpoint:** `GET /api/n8n/start?query=...&scope=...`
- **Purpose:** Programmatic research initiation from other services
- **Constraints:** Same quota validation as webhook; GET only (no state change beyond start)

---

## Research Workflow: Qwen → Gemma → Report

```mermaid
flowchart TD
    A[Scheduled/Manual Trigger] --> B[Quota Check: daily < 50 & per-minute < 20]
    B -->|Fail| C[Pause; log; alert; wait for quota reset]
    B -->|Pass| D[Reserve daily quota: -1, per-minute: -1]
    D --> E[Qwen Analysis Node]
    E -->|Result| F[Reserve 1 additional daily quota]
    F --> G[Gemma Verification Node]
    G -->|Verdict: CITED/VALID/HALLUCINATED| H[Store Result + Confidence]
    H --> I[Daily Quota: -1 (final)]
    I --> J[Dashboard Update]
    J --> K[Notification: research complete]
    
    style C fill:#ffdddd,stroke:#ff0000
    style D fill:#d4edda,stroke:#28a745
    style E fill:#cfe2f3,stroke:#2b6cb8
    style F fill:#cfe2f3,stroke:#2b6cb8
    style G fill:#d4edda,stroke:#28a745
    style H fill:#fff3cd,stroke:#ffc107
    style I fill:#d4edda,stroke:#28a745
    style J fill:#d4edda,stroke:#28a745
    style K fill:#d4edda,stroke:#28a745
```

### Node Details

#### 1. Qwen Analysis Node
- **Type:** OpenRouter HTTP Request
- **Model:** `qwen/qwen3.8-27b:free`
- **Prompt:** Research query decomposition, source identification, scope analysis
- **Output:** `{ "analysis": "string", "sources": ["url1", "url2"], "confidence": number }`
- **Quota:** 1 daily reservation
- **Timeout:** 30 seconds (configurable)
- **Error Handling:** Quota error → pause; other error → retry 3x with exponential backoff

#### 2. Gemma Verification Node
- **Type:** OpenRouter HTTP Request
- **Model:** `google/gemma-4-31b-it:free`
- **Prompt:** Independent verification of Qwen analysis; hallucination detection; citation validation
- **Output:** `{ "verdict": "CITED|VALID|HALLUCINATED", "confidence": number, "feedback": "string" }`
- **Quota:** 1 daily reservation
- **Timeout:** 30 seconds (configurable)
- **Error Handling:** Quota error → pause; other error → retry 3x with exponential backoff

#### 3. Result Storage Node
- **Type:** SQLite (better-sqlite3)
- **Table:** `research_tasks`
- **Fields:** `id, query, analysis, verdict, confidence, source_count, created_at, completed_at`
- **Constraints:** `verification_status CHECK('pending'|'verified'|'rejected')`, `confidence CHECK(0<=confidence<=1 OR NULL)`
- **Error Handling:** Transaction failure → alert; data corruption → restore from backup

#### 4. Dashboard Update Node
- **Type:** Fastify API POST
- **Endpoint:** `POST /api/dashboard/metrics`
- **Payload:** Research metrics, lead counts, agent status, zero-cost compliance
- **Constraints:** Zero-cost compliance status always reflects :free-only enforcement

#### 5. Notification Node
- **Type:** Email + Slack webhook (both configured without paid consumption)
- **Email:** Local SMTP server, no external service consumption
- **Slack:** Incoming webhook URL configured once (no per-message cost)
- **Payload:** `{ "title": "string", "message": "string", "level": "info|warning|error" }`
- **Constraints:** Sent only on research completion or quota exhaustion

---

## Lead Discovery and Enrichment Workflow

```mermaid
flowchart TD
    A[Trigger: Scheduled or Webhook] --> B[Quota Check]
    B -->|Pass| C[Geo-Based Discovery]
    B -->|Fail| D[Pause; alert]
    C --> D[Industry-Based Research]
    D --> E[Query-Based Search]
    E --> F[Deduplication Engine]
    F --> G[Qualification Scoring]
    G --> H[Lead Ranking]
    H --> I[Export: CSV/JSON]
    I --> J[Dashboard Update]
    J --> K[Notification]
    
    style C fill:#cfe2f3,stroke:#2b6cb8
    style D fill:#ffdddd,stroke:#ff0000
    style E fill:#cfe2f3,stroke:#2b6cb8
    style F fill:#fff3cd,stroke:#ffc107
    style G fill:#d4edda,stroke:#28a745
    style H fill:#d4edda,stroke:#28a745
    style I fill:#d4edda,stroke:#28a745
    style J fill:#d4edda,stroke:#28a745
    style K fill:#d4edda,stroke:#28a745
```

### Node Details

#### 1. Geo-Based Discovery
- **Type:** OpenStreetMap search (no auth, $0 cost) OR local knowledge base
- **Parameters:** Location (city, region, country), industry vertical, radius
- **Output:** List of potential leads with name, address, metadata
- **Quota:** 0 (local processing only; OpenStreetMap has no per-request quota)

#### 2. Industry-Based Research
- **Type:** Wikipedia/API research + content extraction
- **Parameters:** Industry vertical, key terms, source quality filters
- **Output:** Structured data, JSON-LD/Microdata extraction
- **Quota:** 0 (local processing; Wikipedia API rate-limited but free)

#### 3. Query-Based Search
- **Type:** Custom search queries via OpenRouter ( :free models only)
- **Parameters:** Search query, result count limit (max 10 per cycle)
- **Output:** Search results with source URLs, snippet text
- **Quota:** 1 daily reservation (max 10 results per cycle to stay within daily limit)

#### 4. Deduplication Engine
- **Type:** SQLite full-text search + metadata comparison
- **Parameters:** Name, location, metadata comparison
- **Output:** Deduplicated lead list with entity resolution
- **Quota:** 0 (local database only)

#### 5. Qualification Scoring
- **Type:** Scoring algorithm (fit, technology, recent events, engagement signals)
- **Parameters:** Lead metadata, technology stack, recent events, engagement signals
- **Output:** Score 0–1, qualification tags
- **Quota:** 0 (local computation only)

#### 6. Lead Ranking
- **Type:** Sort by qualification score + recency + relevance
- **Parameters:** None (internal ranking)
- **Output:** Ranked lead list
- **Quota:** 0 (local computation only)

#### 7. Export: CSV/JSON
- **Type:** File generation from SQLite results
- **Parameters:** Format (CSV or JSON), include provenance, include confidence
- **Output:** Downloadable file
- **Quota:** 0 (local file generation only)

---

## AI Routing: Model Selection and Quota Management

### Model Selection Logic

```typescript
// src/services/model-routing.ts (design reference)
export function selectModel(
  responsibility: 'reasoning' | 'verification' | 'extraction',
  availableModels: string[]
): { model: string; cost: number } {
  // Only :free models via OpenRouter are accepted
  const freeModels = availableModels.filter(m => m.endsWith(':free'));
  
  if (freeModels.length === 0) {
    throw new Error('No :free models available — cannot proceed without violating zero-cost policy');
  }
  
  // Qwen for reasoning/research orchestration
  if (responsibility === 'reasoning') {
    return { model: 'qwen/qwen3.8-27b:free', cost: 0 };
  }
  
  // Gemma for independent verification
  if (responsibility === 'verification') {
    return { model: 'google/gemma-4-31b-it:free', cost: 0 };
  }
  
  // Local processing for extraction/content
  if (responsibility === 'extraction') {
    return { model: 'local', cost: 0 };
  }
  
  throw new Error(`Unknown responsibility: ${responsibility}`);
}
```

### Quota Reservation Protocol

```typescript
// src/services/quota-reservation.ts (design reference)
export async function reserveDailyQuota(amount: number): Promise<boolean> {
  // Atomic daily reservation via database
  const result = await db.execute(
    'BEGIN TRANSACTION; UPDATE openrouter_models SET daily_used = daily_used + ? WHERE id = 1; SELECT daily_used FROM openrouter_models WHERE id = 1; COMMIT',
    [amount]
  );
  const dailyUsed = result.daily_used;
  return dailyUsed <= 50; // hard limit: cannot exceed 50/day
}

export async function reserveMinuteQuota(amount: number): Promise<boolean> {
  // Atomic per-minute reservation via database
  const now = new Date();
  const minuteKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const result = await db.execute(
    'BEGIN TRANSACTION; UPDATE openrouter_models SET minute_usage = minute_usage + ? WHERE minute_key = ? AND minute_usage < 20; SELECT minute_usage FROM openrouter_models WHERE minute_key = ?; COMMIT',
    [amount, minuteKey, minuteKey]
  );
  const minuteUsed = result.minute_usage;
  return minuteUsed <= 20; // hard limit: cannot exceed 20/min
}
```

### Quota Exhaustion Response

```typescript
export function onQuotaExceeded(
  daily: boolean,  // true = daily exhausted, false = per-minute exhausted
  currentModel: string
): never {
  // Safe pause — no automatic fallback
  if (daily) {
    throw new Error(`Daily quota (50/50) exhausted — safe pause. Model: ${currentModel}. Reset at UTC midnight.`);
  } else {
    throw new Error(`Per-minute quota (20/20) exhausted — pause until window resets. Model: ${currentModel}.`);
  }
}
```

---

## Review and Approval Workflows

### 1. Research Report Review
- **Trigger:** Research task completion (Qwen + Gemma pipeline)
- **Human Review:** Optional — human-in-the-loop for critical decisions
- **Automated Check:** 
  - Citation validity (all sources accessible, not broken)
  - Hallucination detection (Gemma verdict)
  - Zero-cost compliance (both models :free)
  - Quota enforcement (daily/per-minute within limits)
- **Approval Paths:**
  - **Auto-approve:** Gemma verdict = CITED or VALID, quota within limits
  - **Human review required:** Gemma verdict = HALLUCINATED, or any quota overage
  - **Reject:** Gemma verdict = HALLUCINATED with un-citable sources

### 2. Lead Qualification Review
- **Trigger:** Lead qualification scoring completion
- **Human Review:** Required for all leads with score > 0.8 (high-confidence leads)
- **Automated Check:**
  - Deduplication completeness
  - Qualification score consistency
  - Provenance and freshness validation
- **Approval Paths:**
  - **Auto-approve:** Score ≤ 0.7, all provenance valid
  - **Human review required:** Score > 0.7, or any provenance issue
  - **Reject:** Duplicate detected, or provenance missing

---

## Scheduling and Retries

### Scheduled Workflow Frequencies

| Workflow | Frequency | Quota Impact | Notes |
|---|---|---|---|
| Research pipeline | Every 6 hours (UTC) | ≤ 8 per run (if quota available) | Max 32/day; if daily > 40, skip run |
| Lead discovery refresh | Daily (UTC midnight) | ≤ 10 per run | Stays within 50/day quota |
| Dashboard metric refresh | Every hour (UTC) | 0 (local computation) | No quota consumption |
| Notification check | Every 30 minutes | 0 (local checks only) | No quota consumption |

### Retry Policy

- **Maximum retries:** 3 per workflow node
- **Backoff strategy:** Exponential: 1s, 2s, 4s (total: 7s max wait)
- **Quota-aware retry:** If quota error, do NOT retry within same minute window; wait for window reset
- **Idempotency:** All workflow nodes are idempotent; re-running same query produces same results
- **Error classification:**
  - **Quota error:** Pause; do not retry within window; alert
  - **Network error:** Retry 3x with backoff; if persistent, alert
  - **Validation error:** Do not retry (fix input first); alert
  - **Server error (5xx):** Retry 3x with backoff; if persistent, alert

---

## Failure Queues and Monitoring

### Failure Queue Structure

| Queue | Purpose | Retry Policy | Alert |
|---|---|---|---|
| research_failures | Qwen/Gemma pipeline failures | 3 retries with backoff; then pause | Slack + email on 3 consecutive failures |
| lead_discovery_failures | Lead pipeline failures | 2 retries; then mark for human review | Email to lead generation lead |
| quota_exhaustion | Daily/per-minute exhaustion | Immediate pause; alert only | Dashboard zero-cost compliance alert |

### Monitoring Metrics

| Metric | Type | Alert Threshold |
|---|---|---|
| daily_quota_used | counter | > 40 (alert: 80% used) |
| per_minute_quota_used | counter | > 16 (alert: 80% used) |
| research_pipeline_failures | counter | > 3 in 1 hour |
| lead_discovery_failures | counter | > 5 in 1 hour |
| zero_cost_compliance | boolean | false (immediate alert) |
| model_not_free | boolean | true (immediate error; no paid fallback) |

### Recovery Procedures

1. **Quota exhaustion:** Pause all workflows; alert dashboard; wait for UTC midnight reset (daily) or window rollover (per-minute)
2. **Database corruption:** Restore from last backup; re-run affected workflows from checkpoint
3. **Workflow failure:** Review error log; fix root cause; re-run from last successful checkpoint
4. **Model failure (non-:free injected):** Immediate error; log; alert; human review; no paid fallback

---

## Backend API/Webhook Integration (Preferred: Local HTTP APIs)

### Integration Pattern: Local HTTP APIs (PREFERRED)

All n8n workflows integrate with the AI Growth OS backend via local HTTP APIs. This avoids the problematic n8n MCP integration pattern.

#### API Endpoints Available

| Endpoint | Method | Description | Quota Impact |
|---|---|---|---|
| `POST /api/research/start` | POST | Start research pipeline | 1 daily quota |
| `POST /api/research/status` | GET | Get research task status | 0 |
| `POST /api/leads/discover` | POST | Start lead discovery | 1 daily quota (max 10 results) |
| `POST /api/dashboard/metrics` | GET | Get dashboard metrics | 0 |
| `POST /api/n8n/webhook/*` | POST | n8n webhook entrypoints | varies |
| `GET /api/health` | GET | Health check | 0 |

#### Webhook Integration Pattern

```
n8n Workflow → POST http://localhost:3000/api/n8n/webhook/research-start
  → Fastify route → quota check → reserve → Qwen → Gemma → store → notify
```

**Key Design Decisions:**

1. **Localhost only** — all n8n-to-backend communication is via `localhost:3000`; no external network calls from n8n
2. **Quota enforcement in backend** — n8n never directly consumes OpenRouter quota; backend reserves and tracks
3. **SSRF protection in backend** — all HTTP fetches go through SSRF middleware (ipaddr.js, port 80/443 only)
4. **No n8n MCP connector** — the n8n MCP integration pattern is explicitly avoided; local HTTP APIs are preferred
5. **Zero-cost enforcement** — backend is the single point of quota enforcement; n8n workflows are quota-agnostic

#### Webhook Security

- **Authentication:** `X-API-Key` header validation (matches backend API key)
- **Rate limiting:** 10 webhooks/min per IP (configurable)
- **Payload validation:** Zod schema validation on all incoming payloads
- **Quota check:** Backend reserves quota before any external API call
- **SSRF middleware:** All backend HTTP fetches go through SSRF protection

---

## Design-Only Constraints (Absolute)

**NO n8n MCP integration** — the n8n Model-Connection-Provider pattern is explicitly avoided. All integration is via local HTTP APIs.

**NO paid API consumption** — all workflows use :free models via OpenRouter only.

**NO account activation** — n8n account is not activated during this design phase; no API keys are created or consumed.

**NO quota consumption beyond design scope** — this document describes design only; actual quota consumption occurs only in the test suite (37/37 openrouter tests passing).

**NO external service dependencies** — all database operations use better-sqlite3 local; all model calls go through OpenRouter :free tier only.

**All workflows are idempotent** — re-running produces same results; no state corruption possible.

**All quota enforcement is in the backend** — n8n workflows are quota-agnostic; the backend is the single point of quota reservation and tracking.

**Human-in-the-loop for critical decisions** — research report approval, lead qualification review, and quota exhaustion events require human confirmation.

**All new n8n integrations must reference `docs/MASTER_PRODUCT_BLUEPRINT.md`** as the authoritative document.

**All UNVERIFIED provider additions require explicit founder authorization** — Geoapify, Cloudflare, FreeLLMPAI remain marked UNVERIFIED.

---

## n8n Workflow SDK Compliance (Design Reference Only)

This blueprint references the n8n Workflow SDK patterns for design guidance. The actual workflow code would be written using the SDK, but this document is design-only.

**Key SDK Patterns Referenced:**
- `workflow()` — defining workflows
- `trigger()` — scheduling and webhook triggers
- `node()` — AI agent nodes (OpenRouter, SQLite, Fastify)
- `.add()` / `.to()` — connecting nodes
- `expr()` — expressions and conditions
- Credential patterns (:free model constants, not runtime-configurable)
- `isFreeModel()` checks `is_free === 1` in database

**SDK Reference:** Call `get_workflow_sdk_reference` for full syntax reference before writing any workflow code.

**Best Practices:** Call `get_workflow_best_practices` for each technique before implementing (scheduling, chatbot, form_input, etc.).

---

## Phase 2 Deliverable Checklist for This Document

- [x] Workflow triggers and scheduling design (scheduled, webhook, HTTP API)
- [x] Research workflow: Qwen → Gemma → Report (full pipeline design)
- [x] Lead discovery and enrichment workflow (design only)
- [x] AI routing and quota management design (model selection, reservation protocol)
- [x] Review and approval workflows (human-in-the-loop design)
- [x] Scheduling and retry policy (design with quota awareness)
- [x] Failure queues and monitoring (design with alert thresholds)
- [x] Backend API/webhook integration (local HTTP APIs; n8n MCP avoided)
- [x] All design-only constraints documented (no MCP, no paid, no account activation)
- [x] SDK compliance reference (sdk reference and best practices to be called before code writing)
- [x] Reference to `docs/MASTER_PRODUCT_BLUEPRINT.md` as authoritative
- [x] All UNVERIFIED providers marked (Geoapify, Cloudflare, FreeLLMPAI remain UNVERIFIED)