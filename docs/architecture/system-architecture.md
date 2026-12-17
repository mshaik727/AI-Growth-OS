# System Architecture

**Document version:** 2.1 (Phase 2 target-architecture proposal)  
**Status:** Documentation proposal; technical verification and Founder approval pending.  
**Implementation status:** No implementation is authorized by this document.

## Overview

AI Growth OS is an AI Search & Research Engine built with a layered architecture that prioritizes security, reliability, and correct AI orchestration. All network requests are protected by connection-time DNS validation to prevent SSRF and DNS rebinding attacks.

## Architecture Layers

```
┌─────────────────────────────────────────────────────────────────┐
│                      Presentation Layer                         │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐│
│  │   Web UI        │  │   API Clients   │  │  CLI Tools       ││
│  └─────────────────┘  └─────────────────┘  └─────────────────┘│
├─────────────────────────────────────────────────────────────────┤
│                      Application Layer                            │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐│
│  │   Crawler       │  │   Lead          │  │   AI            ││
│  │   Service       │  │   Discovery     │  │   Service       ││
│  └─────────────────┘  └─────────────────┘  └─────────────────┘│
├─────────────────────────────────────────────────────────────────┤
│                      Security Layer                             │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐│
│  │   DNS Proxy     │  │   SSRF Guard    │  │   Request       ││
│  │                 │  │                 │  │   Validator     ││
│  └─────────────────┘  └─────────────────┘  └─────────────────┘│
├─────────────────────────────────────────────────────────────────┤
│                      Data Access Layer                          │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐│
│  │   SQLite DB     │  │   Cache         │  │   Storage       ││
│  │   (leads.db)    │  │                 │  │   Adapter       ││
│  └─────────────────┘  └─────────────────┘  └─────────────────┘│
├─────────────────────────────────────────────────────────────────┤
│                      External Integrations                        │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐│
│  │ Provider Router │  │   Playwright    │  │   HTTP Services  ││
│  │ Adapters        │  │   Browser       │  │                  ││
│  └─────────────────┘  └─────────────────┘  └─────────────────┘│
└─────────────────────────────────────────────────────────────────┘
```

## Core Components

### 1. DNS-Validating Proxy (`src/services/DnsProxy.ts`)

**Purpose:** Security gate for all network requests with connection-time DNS validation

**Key Features:**
- **Connection-time DNS validation**: Validates resolved IPs immediately before socket creation
- **IP classification using ipaddr.js**: Accurate public/private IP detection
- **HTTP/HTTPS proxy**: Transparent proxy for all outbound requests
- **HTTP CONNECT tunnel**: Secure HTTPS tunneling via CONNECT method
- **DNS rebinding protection**: Pins resolved IPs to detect changes

**Exported Functions:**

```typescript
// IP validation and classification
export function isPublicIp(ip: string): boolean    // Checks if IP is routable (unicast)
export function isPrivateIp(ip: string): boolean    // Returns true for non-public IPs
export function isLoopbackIp(ip: string): boolean   // Checks for loopback addresses
export function isAllowedDestination(ip: string, allowLoopbackForTests: boolean): boolean

// IP normalization
export function normalizeIp(ip: string): string     // Normalizes to canonical lowercase

// DNS resolution
export async function resolveAllAddresses(hostname: string): Promise<string[]>  // Resolves A/AAAA with timeout

// Server startup
export async function startDnsProxy(options: DnsProxyOptions): Promise<DnsProxyServer>
```

**Connection-Time Validation Flow:**

1. **DNS Resolution**: Resolve hostname to IP addresses (both IPv4 and IPv6)
2. **IP Validation**: Check each resolved IP using `ipaddr.js.range() === 'unicast'`
3. **Socket Creation**: Only proceed with `net.connect()` or `tls.connect()` after validation
4. **Connection Verification**: Verify the actual remote address matches the validated IP

```typescript
const addresses = await resolveAllAddresses(hostname);

for (const addr of addresses) {
  if (!isAllowedDestination(addr, allowLoopbackForTests)) {
    throw new Error(`Blocked prohibited destination address: ${addr}`);
  }
}

const upstream = net.connect({ host: selectedIp, port, family });

// Verify connection target
if (normalizeIp(upstream.remoteAddress) !== normalizeIp(selectedIp)) {
  throw new Error('Upstream remote address does not match validated IP');
}
```

### 2. Crawler Service (`src/services/CrawlerService.ts`)

**Purpose:** Web content extraction and processing with SSRF protection

**Key Features:**
- Playwright browser automation for JavaScript-rendered content
- DNS-validating proxy integration for connection-time DNS enforcement
- URL validation and normalization before any network request
- Content extraction and structuring

**Connection Flow with SSRF Protection:**

```
URL Request
    │
    ▼
CrawlerService.validateAndResolveUrl()
    │  → DNS resolution + IP validation
    │  → DNS pinning check
    ▼
Playwright Browser (with DNS Proxy)
    │
    ▼
Route Handler: validateAndResolveUrl() for each resource
    │  → Blocks external resource requests
    ▼
Content Extraction
    │
    ▼
Database Storage
```

**Key Methods:**

```typescript
async startDnsValidProxy(): Promise<void>    // Starts the DNS-validating proxy
getProxyAddress(): string | undefined         // Returns proxy address for browser config
async validateAndResolveUrl(url: string, baseUrl?: string): Promise<string | null>
async crawl(url: string, options: CrawlConfig): Promise<CrawlResult>
async crawlMultiple(urls: string[], options: CrawlConfig): Promise<CrawlResult[]>
async close(): Promise<void>
```

**DNS Pinning for Rebinding Protection:**

```typescript
private pinnedIpMap: Map<string, string>;

async validateAndResolveUrl(url: string): Promise<string | null> {
  // ...

  // Detects DNS rebinding - IP changed from previously pinned value
  const pinnedIp = pinnedIpMap.get(hostname);
  if (pinnedIp && !addresses.includes(pinnedIp)) {
    return null; // DNS rebinding attack blocked
  }

  // Pin the first address for subsequent validations
  if (!pinnedIpMap.has(hostname)) {
    pinnedIpMap.set(hostname, addresses[0]);
  }

  return absoluteUrl;
}
```

### 3. AI Orchestration (`src/services/AIService.ts`)

**Purpose:** Intelligent task routing and model coordination

**Key Features:**
- Task-specific model selection through an explicit allowlist
- Provider-neutral adapters; no single model or provider is pre-approved by display name alone
- Optional independent verification for high-value or ambiguous outputs
- Structured response validation, evidence checks and usage accounting
- Qwen, Gemini, Gemma and GPT-OSS remain candidates pending account, endpoint, cost and quality verification

### 4. Database Layer

**Purpose:** Persistent storage and data management

**Schema:**

```sql
leads (
  id INTEGER PRIMARY KEY,
  source_url TEXT,
  company_name TEXT,
  contact_name TEXT,
  email TEXT,
  phone TEXT,
  notes TEXT,
  created_at TIMESTAMP,
  verified INTEGER DEFAULT 0
)
```

**Access:** `better-sqlite3` with parameterized queries

## Data Flow Architecture

### 1. HTTP Request Flow (with SSRF Protection)

```
Client Request
     │
     ▼
[DnsProxy.handleRequest()] ← HTTP Server
     │
     ├──────────────────────────────────────┐
     ▼                                      ▼
[HTTP]                                [HTTPS]
     │                                      │
     ▼                                      ▼
[validateAndConnectHttp()]            [handleConnect()]
     │                                      │
     │ DNS Resolve → IP Validate → Socket    │ DNS Resolve → IP Validate → Socket
     │                                      │
     ▼                                      ▼
[net.connect()]                       [net.connect()]
     │                                      │
     ▼                                      ▼
[Upstream HTTP Server]           [Upstream HTTPS Server]
     │                                      │
     ▼                                      ▼
[Response Stream]──────────────► Client Response
```

### 2. Playwright Crawl Flow

```
crawl(url)
     │
     ▼
[validateAndResolveUrl(url)] ← DNS rebinding check
     │
     ▼
[startDnsValidProxy()] ← Initialize proxy
     │
     ▼
[Browser.newContext({proxy})] ← Route through proxy
     │
     ▼
[page.route(**)] → validateAndResolveUrl() ← Block external resources
     │
     ▼
[page.goto(url)]
     │
     ├──────────────┐
     ▼              ▼
[Success]     [Redirect] → validateRedirectDestination()
                    │
                    ▼
              [validateAndResolveUrl()] ← Check redirect target
```

### 3. Lead Discovery Flow

```
Source URL
     │
     ▼
[Playwright Crawl] → SSRF-protected
     │
     ▼
[Qwen Analysis] ← Initial extraction
     │
     ▼
[Gemma Verification]
     │
     ▼
[Lead Candidate]
     │
     ▼
[Database Persistence]
```

## Security Architecture

### Defense-in-Depth

1. **DNS Proxy Layer**: Validates all outbound connections at connection time
2. **IP Validation**: Strict unicast-only IP checking using ipaddr.js
3. **SSRF Prevention**: Connection-time enforcement prevents DNS rebinding attacks
4. **DNS Pinning**: Detects when DNS records change mid-session
5. **Timeout Controls**: All DNS and network operations have timeouts
6. **Error Isolation**: Safe error messages without sensitive data
7. **Port Restrictions**: Only ports 80 and 443 allowed for proxy connections
8. **Response Size Limits**: 2MB max response size

### SSRF Protection Implementation

```typescript
// 1. Hostname extraction
const url = new URL(inputUrl);
const hostname = url.hostname;

// 2. DNS resolution
const addresses = await resolveAllAddresses(hostname);

// 3. IP validation (connection-time)
for (const addr of addresses) {
  if (!isPublicIp(addr)) {
    throw new Error('Private IP not allowed');
  }
}

// 4. Socket creation only after validation
net.connect({ host: validatedAddress, port: targetPort, family });
```

### HTTP CONNECT Tunnel (HTTPS)

```
Client ───CONNECT hostname:443───► Proxy
    │                                   │
    │◄──────200 Connection Established─│
    │                                   │
    │ TLS Handshake goes through proxy │
    │                                   │
    │ HTTP Request over TLS ───────────►│
    │                                   │
    │ ◄──────────── HTTP Response ──────│
```

### Proxy Mode (HTTP)

```
Client ───GET http://target/path───► Proxy
    │                                │
    │◄──────HTTP Response ───────────│
```

## Component Dependencies

### External Dependencies (package.json)

| Package | Purpose | Version |
|---------|---------|---------|
| better-sqlite3 | Database | ^9.0.0 |
| playwright | Browser automation | ^1.47.0 |
| ipaddr.js | IP classification | ^1.9.0 |
| cockatiel | Circuit breakers | ^4.0.0 |
| axios | HTTP client | ^1.6.0 |
| cheerio | HTML parsing | ^1.0.0-rc.12 |

### Internal Dependencies

```
CrawlerService → DnsProxy
CrawlerService → AIService
AIService → AI Model Router → approved Provider Adapter
DnsProxy → (uses net.Socket, no database)
```

## Configuration

Provider credentials must be supplied through local secret management/environment configuration and must never be committed. Do not copy API keys into documentation, logs, prompts or source control.

### Environment Variables

```bash
# Database
DATABASE_URL=./data/leads.db

# Security
DNS_TIMEOUT_MS=5000
MAX_RESPONSE_SIZE=10485760

# AI routing (illustrative names only; exact keys and identifiers require implementation design)
AI_ROUTER_MODE=allowlist
AI_PROVIDER_ALLOWLIST=
AI_MODEL_ALLOWLIST=
AI_REQUEST_TIMEOUT_MS=30000

# Provider credentials are configured locally; never commit actual secrets.
# Provider endpoint/model IDs are not fixed until Phase 3 verification.

# Crawler
MAX_PAGES=10
HEADERS_TIMEOUT=10000
```

### DNSProxyOptions

```typescript
interface DnsProxyOptions {
  allowLocalHost: boolean;   // Allow localhost/loopback for testing
  timeout: number;           // Request timeout in ms
  pinnedIpMap: Map<string, string>;  // DNS pinning for rebinding protection
}
```

## Monitoring & Observability

- Error logging with context (no secrets)
- Request timing metrics
- DNS resolution statistics
- Model response tracking
- SSRF attempt counts

## Scalability Considerations

- SQLite suitable for development/small-scale
- Connection pooling for high-concurrency
- Caching layer for repeated DNS lookups
- Horizontal scaling via multiple crawler instances

## Test Architecture

The following are required test categories, not a claim that all tests currently exist or have passed:

1. **SSRF and network-boundary tests:** private/reserved IP blocking, IPv4/IPv6, DNS rebinding, connection-time destination checks, redirects at every hop, DNS failures, timeouts and response limits.
2. **Integration tests:** HTTP/HTTPS proxy behavior, Playwright crawling, extraction, provider adapters and safe error handling.
3. **AI routing tests:** exact model allowlists, provider endpoint allowlists, unknown-model rejection, malformed output, timeouts and provider outages.
4. **Zero-cost tests:** fail-closed behavior, no paid fallback, quota reservation under concurrency, retry accounting, reset windows and pause/resume behavior.
5. **Data tests:** schema constraints, migrations on isolated copies, integrity checks, backup and restore; never use production databases for tests.
6. **Application tests:** unit, API, workflow, browser/end-to-end, idempotency and recovery tests.
7. **Static checks:** TypeScript type checking and dependency/security review.

Test counts, commands, environment, commit SHA and outputs must be recorded for each actual run. A planned test is not a passed test.

---

# Phase 2 Target Architecture Extension

## 1. Architecture decision and boundaries

The accepted Phase 1 foundation remains the base architecture: TypeScript, Node.js, Fastify, SQLite, FTS5, sqlite-vec, hybrid retrieval with Reciprocal Rank Fusion (RRF), crawler and queue foundations, and a modular-monolith application structure.

This document extends that foundation; it does not replace it. New capabilities should be implemented as modules within the existing application unless measured requirements later justify a separate process or service.

This is a target design proposal. It does not prove that every module, provider integration, security control or tool is already implemented or tested.

## 2. Target product capabilities

The complete product is industry-independent and must support:
- Business and prospect discovery.
- Research, crawling and information extraction.
- Enrichment, deduplication and qualification.
- Lead scoring, prioritization and human review.
- Evidence, source provenance and citations.
- AI model selection and controlled agent execution.
- Workflow automation.
- Dashboards, analytics, reports and exports.
- Provider, quota, reliability and security monitoring.
- Backup, recovery and operational controls.

## 3. Expanded logical architecture

The target architecture consists of these logical layers:

1. **Presentation and dashboard:** lead workspace, research workspace, review queues, reporting, provider/quota views, agent/workflow monitoring and administration.
2. **API and application services:** Fastify routes, authentication/authorization, request validation, business services, audit events and consistent error handling.
3. **Core business engines:** discovery, normalization, deduplication, enrichment, qualification, scoring, research, extraction, evidence/provenance and export.
4. **AI management:** task-to-model registry, model router, provider adapters, quota controller, zero-cost policy gate, output validation, model evaluation and usage audit.
5. **Agent/task coordination:** bounded task queue, typed handoffs, idempotency keys, permissions, retry policy, cancellation, escalation and human approval.
6. **Search and knowledge:** SQLite, FTS5, sqlite-vec, hybrid retrieval/RRF, source indexing and versioned embedding metadata.
7. **External integrations:** crawler/browser, approved search and business-data providers, and provider APIs through adapters.
8. **Automation:** n8n through local APIs/webhooks; n8n is not the system's source of truth and runtime MCP is not required.
9. **Data and operations:** existing SQLite databases, schema/version management, backups, recovery, structured logs, metrics and resource limits.
10. **Security and governance:** SSRF controls, secret handling, privacy, authorization, auditability, retention and zero-cost enforcement.

## 4. Additional tools and technology decisions

Tool status must be interpreted carefully:
- **Existing foundation:** already part of the accepted Phase 1 design; current repository implementation still determines exact state.
- **Proposed:** candidate for later adoption, not yet approved or installed.
- **Optional:** only adopt if a measurable benefit is demonstrated.
- **Unverified provider:** do not activate until its exact terms, eligibility, limits and access are checked.

| Tool or capability | Intended role | Status and cost treatment |
|---|---|---|
| TypeScript, Node.js, Fastify | Application runtime/API | Existing foundation; open-source components, subject to license/version review |
| SQLite, FTS5, sqlite-vec | Storage and retrieval | Existing accepted foundation |
| Playwright | Browser automation and end-to-end testing | Existing project technology; verify actual use and browser-install footprint |
| Cheerio | HTML parsing/extraction | Existing/proposed extraction dependency; verify package/license |
| Mozilla Readability | Article extraction | Proposed where useful; verify package/license |
| Zod | Runtime input/output schema validation | Proposed; add only if existing validation does not already meet requirements |
| Pino | Structured logging | Optional; first inspect Fastify's existing logger and avoid duplicate logging stacks |
| Vitest | Unit/integration test runner | Candidate only if the current test runner is insufficient; do not add a competing runner |
| fast-check | Property-based tests for invariants and edge cases | Optional test dependency; justify by test value and verify license |
| npm audit | Dependency advisory checks | Existing npm capability; supplementary, not a complete security audit |
| n8n Community Edition | Workflow automation | Existing design choice; self-hosted operation still has hardware/maintenance costs and license/use terms must be checked for intended use |
| Ruflo / Claude Flow | Development-time agent orchestration experiments | Optional only; not a production runtime dependency |
| FreeLLMAPI | Existing reported model access/routing resource | Account/dashboard evidence is not proof of AI Growth OS integration, API callability or future zero-cost capacity |
| Google AI Studio / Gemini API | Existing reported Google model access | Not a new provider installation; exact model, account, endpoint, quota and terms require verification |
| OpenRouter | Potential model-provider route | Not a default or approved route; allow only if exact model route and zero-cost conditions are proven |
| Google Places, Geoapify, LocationIQ | Business/place data | Unverified candidates; no production use until actual free eligibility, limits, terms and billing safeguards are verified |
| OpenStreetMap data | Open geographic data | Data licensing/attribution and each service's usage policy must be distinguished; public tile/geocoding services are not unrestricted bulk APIs |

No additional framework should be introduced merely because it is popular. Prefer existing dependencies and built-in Node.js/SQLite capabilities when adequate.

## 5. Central AI Model Management Layer

Build a provider-neutral logical layer inside the modular monolith.

### 5.1 Modules

- **Task-to-Model Registry:** maps task types to approved model identifiers and required capabilities.
- **Provider Adapter Interface:** normalizes request, response, timeout, error and usage metadata across providers.
- **AI Model Router:** chooses only from the task's explicitly approved model allowlist.
- **Zero-Cost Policy Gate:** checks provider, endpoint, model, account/route eligibility and cost status before any network request.
- **Quota Controller:** tracks provider-reported limits separately from application-enforced budgets; reserves capacity atomically before concurrent requests.
- **Output Validator:** validates JSON/schema, required fields, evidence references and task-specific constraints.
- **Model Evaluation Engine:** measures accuracy, faithfulness, structured-output validity, latency and failure rate against a fixed test set.
- **Usage/Audit Recorder:** stores provider, canonical model ID, task, attempt, timestamp, usage returned by provider, local quota decision and outcome without storing secrets.

### 5.2 Provider strategy

FreeLLMAPI and Google AI Studio/Gemini API are existing resources reported by the Founder. The architecture should support them through adapters without assuming they are already connected to the repository's runtime code.

For every model route, record:
- Provider and exact endpoint.
- Canonical provider model ID (not merely a dashboard display label or mutable alias).
- Access method and account eligibility.
- Published pricing/terms and proof of no charge for the intended use.
- Provider quota and reset behavior.
- Application quota.
- Data retention/training terms where applicable.
- Last successful live verification date and evidence.
- Capability and benchmark results.

Qwen, Gemini, Gemma and GPT-OSS are candidate model families, not approved assignments. Select exact models only after verifying account access, endpoint, zero-cost terms, quotas, privacy terms and task-specific quality. Do not route all tasks through every model.

### 5.3 Fail-closed cost policy

- Default-deny all providers, endpoints and model IDs.
- Explicitly allow only verified routes.
- Reject unknown aliases and unexpected provider substitutions.
- Do not enable automatic paid fallback.
- Do not infer zero cost from a model name containing `:free`, a dashboard ranking or an aggregate token budget.
- Count every attempted request, including failed and retried attempts, for application usage control.
- Use atomic quota reservations under concurrency.
- On quota exhaustion or uncertain billing status, pause/queue AI-dependent work.
- Continue safe deterministic local processing and cached-data work.
- Resume only after an approved quota window or an authorized, verified free route becomes available.
- Never ask the Founder to paste API keys into chat or documentation.

A provider's published free tier, account eligibility, current quota and successful API execution are four distinct evidence claims.

## 6. Agent and task coordination

Agents are logical responsibilities and permission boundaries; they do not require one model per agent or one operating-system process per agent.

Initial responsibilities:
1. Discovery and ingestion.
2. Research, crawling and retrieval.
3. Enrichment and verification.
4. Qualification and scoring.
5. Quality and governance.
6. Reporting and insights.

The TypeScript task coordinator should define each task's input/output schema, owner, allowed tools, model policy, evidence requirements, timeout, retry budget, idempotency key, status transitions and escalation path.

Human approval is required for external outreach, sensitive or low-evidence decisions, destructive data operations, migrations and policy exceptions.

Ruflo/Claude Flow may be tested in a development sandbox only if it demonstrably improves coordination without compromising the $0 rule, maintainability or hardware limits. It is not required for runtime operation.

## 7. Research, extraction and source provenance

Use the existing crawler foundation and evaluate the following extraction tools without duplicating existing capabilities:
- Playwright for JavaScript-rendered sites.
- Cheerio for DOM/HTML parsing.
- Mozilla Readability for article-focused extraction.

All crawls must respect applicable robots directives, website terms, rate limits and privacy obligations. Enforce response-size/time limits, redirect validation at every hop, connection-time SSRF checks, IPv4/IPv6 protections and safe concurrency.

Every material extracted fact should retain source URL, retrieval timestamp, extraction method/version and a field-level evidence reference where practical. Separate directly observed facts from AI interpretations, inferred values and missing/unverified data.

## 8. Search, embeddings and vector compatibility

Preserve SQLite + FTS5 + sqlite-vec + hybrid retrieval/RRF.

Add an embedding registry containing provider/model ID, model version, dimensions, preprocessing/chunking configuration and index version. Never mix vectors from incompatible models or dimensions. If an embedding route becomes unavailable, use FTS5 where appropriate or queue re-embedding; do not silently substitute an incompatible vector model.

Benchmark embedding and reranking candidates on representative project data before selecting them. Do not assume BGE-M3 or any other candidate is feasible on the reported hardware or free cloud route without testing.

## 9. Testing and quality-tool strategy

Testing is a first-class architecture concern and must be designed before implementation.

- Reuse the repository's current test runner after inspecting package scripts and test files.
- Consider Vitest only if a real gap exists; do not install a second competing test runner.
- Consider fast-check for property-based tests of quota invariants, deduplication, parsers and validation only if the benefit justifies the dependency.
- Use Playwright for browser/end-to-end tests where already configured.
- Use TypeScript type checking and npm audit as supporting checks, not as proof of overall correctness.
- Use isolated test databases and fixtures. Never run tests against production/user databases.
- Test model/provider application logic with mocks, but label mocks as mocks; they do not establish live provider access.
- Record commit SHA, environment, commands, test totals, failures and artifacts for every actual test run.

Required test families:
1. Unit and integration tests for core modules.
2. API, workflow and browser end-to-end tests.
3. AI adapter contract, schema validation and model evaluation tests.
4. Zero-cost allowlist, no-paid-fallback, concurrency, retries and quota-window tests.
5. SSRF, IPv4/IPv6, DNS rebinding, redirects, connection-time validation and response-limit tests.
6. Search relevance, vector compatibility and RRF tests.
7. Data integrity, migration-on-copy, backup and restore tests.
8. Failure recovery, idempotency and resource-bound tests.
9. Privacy, secrets redaction and audit-log tests.

## 10. Observability, reliability and resource controls

Use existing logging and metrics facilities first. Add Pino or another logging package only if the current Fastify logger is insufficient.

Record structured events for job lifecycle, provider calls, quota decisions, model outcomes, crawler errors, security blocks and recovery actions. Redact credentials and personal data.

Use bounded queues, configurable concurrency, timeouts, retry budgets, circuit breaking where justified, and explicit pause/dead-letter states. Monitor CPU, memory, disk, queue depth, browser processes and database growth.

The reported Windows machine has limited CPU/RAM and no dedicated GPU reported. Therefore:
- No mandatory GPU or local LLM.
- Ollama remains optional pending measured benchmarks.
- Avoid heavyweight distributed infrastructure.
- Do not add Redis, PostgreSQL, Kubernetes or microservices without measured requirements and an approved design change.

## 11. Data protection and database boundaries

Preserve the existing databases, including the known `data/leads.db` and `data/f5d3_verify.db` locations where present. Do not assume they can be consolidated. Inspect schemas and usage in a separately authorized later phase before proposing any migration.

Plan data entities for businesses, contacts, sources, evidence, research jobs, workflow state, AI provider/model registry, quota usage, agent runs, reports and audit events.

Business contact information may be personal data. Minimize collection, define retention, restrict access and redact unnecessary personal data before external model/provider calls. Provider data retention and training terms must be checked before transmitting data.

## 12. Zero-cost tool and service approval

A tool is not production-approved merely because it is open source, has a free tier, or is displayed in an account dashboard.

Before adoption, record:
- License and intended-use compatibility.
- Whether any payment, subscription or credit card is required.
- Whether automatic billing can occur.
- Exact free allowance, limits and reset rules.
- Hosting, bandwidth, storage and operational requirements.
- Privacy, retention, attribution and acceptable-use terms.
- A safe disable/pause behavior when limits are reached.

Local open-source software may avoid a vendor license charge but still consumes the Founder's hardware, electricity, storage and maintenance time. Cloud services must have a verified zero-charge route and must fail closed.

## 13. Implementation sequencing and governance

Phase 2: complete and reconcile all required documentation, tool classifications, requirements traceability, test plans and roadmap. No implementation, installation, provider activation/API calls, database changes or deployment during this phase.

Phase 3: after Phase 2 approval, finalize module contracts, exact provider/model IDs, licensing/terms, configuration, migrations (if any), test fixtures, security controls and hardware benchmarks.

Later phases: implement in the approved Phase 1–11 roadmap sequence, with measurable acceptance criteria at each phase.

Claude Code must verify this target design against the actual repository and existing dependencies. Gemini must independently challenge architecture, security, privacy, cost and complexity. ChatGPT consolidates the reviews. Founder approval is required before implementation.

## 14. Explicit non-goals unless evidence justifies them

- Paid AI providers or paid fallbacks.
- Mandatory local LLM inference.
- Mandatory Ruflo/Claude Flow runtime.
- Multiple overlapping orchestration frameworks.
- Kubernetes, Redis or mandatory PostgreSQL.
- Distributed microservices for the initial product.
- Unrestricted bulk scraping.
- Automatic model/provider substitution.
- Installing tools during Phase 2.

**Architecture principle:** Preserve the accepted Phase 1 engineering foundation; extend it with the smallest set of verified, maintainable capabilities needed to deliver the complete AI Growth OS at a genuine total cost of $0.
