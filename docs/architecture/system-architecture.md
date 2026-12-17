# System Architecture — Current Implementation

**Repository:** `mshaik727/AI-Growth-OS`  
**Branch:** `fix/phase1-safety-hardening`  
**Status:** Current implementation description. Historical designs are not runtime guarantees.

## 1. Purpose and scope

AI Growth OS is currently a local, single-user AI Search & Research Engine. Phase 1 provides a research API, provider-controlled discovery, bounded page fetching and extraction, durable research tasks, evidence persistence, hybrid search, and a minimal browser dashboard.

This document describes the code currently on the Phase 1 feature branch. It does not declare Phase 1 accepted, authorize release, or describe future product and automation work as already implemented.

## 2. Current architecture

```
Browser / local API client
          |
          v
Fastify server and route validation
          |
          +---- Minimal research dashboard
          |
          +---- Research submission / status / search / evidence APIs
          |
          v
Durable SQLite research-task queue and worker
          |
          +---- Approved discovery-provider registry (deny by default)
          |
          +---- Bounded HTTP(S) crawler
          |        |
          |        +---- DNS resolution and public-IP checks
          |        +---- Pinned destination connection
          |        +---- Streaming byte/time limits
          |        +---- Static server-delivered HTML only
          |
          +---- Content extraction (JSON-LD / Microdata and page content)
          |
          +---- Evidence and lead persistence
          |
          +---- Optional AI analysis / quality review
          |
          v
SQLite
  +-- application records and task state
  +-- FTS5 full-text index
  +-- sqlite-vec vector index (when embeddings are enabled)
  +-- append-only evidence records
```

Hybrid retrieval combines FTS5 and vector results using Reciprocal Rank Fusion (RRF). Vector functionality is implemented, but external embedding-provider activation remains gated and is not a prerequisite for safe default operation.

## 3. Runtime components

### Fastify API and dashboard

- Fastify provides the local HTTP API.
- Route schemas validate request bodies, query parameters and dynamic identifiers.
- The minimal dashboard is served by the application and supports research submission, task progress, saved-result search, review queue access, provider usage and evidence inspection.
- Dashboard-to-API browser coverage exists in CI.
- Authentication is a configured Bearer-token guard for local single-user use. When bound beyond loopback, a strong token is required. This is not multi-user identity, role-based access or tenant isolation.

### Durable task processing

Research submissions are persisted in SQLite and processed by a worker using claims/leases, retries and restart recovery. Task state is therefore not dependent solely on an in-memory queue. Local Founder-machine operational acceptance remains separate from hosted CI evidence.

### Discovery providers

Provider registration is deny-by-default. A provider must be explicitly allowlisted and pass its own configuration gates. Geoapify requires explicit Free-plan confirmation and remains disabled until the Founder verifies the actual account, bounded live usage, credits and attribution. An API key alone is not evidence of free eligibility.

### Crawler and SSRF boundary

The current `src/services/CrawlerService.ts` uses bounded HTTP(S) requests; it does **not** use Playwright to crawl untrusted websites and does not execute page JavaScript.

The crawler currently:
- Resolves destination addresses and rejects private or otherwise disallowed destinations, subject to the explicit test-only local-host path.
- Pins the validated destination for the connection to reduce DNS-rebinding risk.
- Enforces response byte ceilings while streaming, before full body assembly.
- Applies request/idle time limits and bounded page/batch settings.
- Rejects compressed responses, URL credentials and nonstandard public ports.
- Does not follow redirects.
- Parses server-delivered HTML with Cheerio; JavaScript-rendered content is not collected.

Playwright remains a dependency for browser-based end-to-end testing; its presence in the dependency list does not mean the crawler uses a browser.

### Extraction, provenance and evidence

Content extraction supports structured page data such as JSON-LD and Microdata alongside page content. Evidence records preserve source/task identity, fetched URL and time, crawl outcome, content hash, structured summaries and field-level pointers, extractor version and crawler security-decision metadata. Evidence is append-only under the current database policy. Raw fetched page bodies are not retained.

The evidence record improves traceability; it does not independently prove that every extracted claim is true. Source-level review remains necessary.

### AI orchestration

The current orchestration service uses the configured Qwen free model for research analysis and Gemma for an AI quality review. The Gemma review is **not** independent factual verification: the model receives anonymized aggregate counts rather than individual source records and cannot certify factual accuracy. The result status is constrained so the model cannot return a factual “verified” certification.

Model IDs and provider terms can change. The application’s free-model allowlist and quota controls are safeguards, not proof of the Founder’s live account eligibility or availability.

### Persistence and retrieval

SQLite is the application persistence layer. FTS5 supplies lexical search; sqlite-vec supplies vector indexing; the retrieval path combines results with Reciprocal Rank Fusion. The database and vector extension have automated coverage, including a Windows native extension smoke test in CI.

Embedding generation through Cloudflare Workers AI is disabled by default. The application cap is a local safeguard, not a provider quota guarantee. Do not enable embeddings until the actual Workers Free plan, model eligibility, usage and stop-on-quota behavior are confirmed without upgrading or enabling billing.

## 4. Zero-cost operating policy

- No paid API, paid model, subscription or automatic paid fallback is permitted.
- Only explicitly approved free model IDs may be sent to the inference gateway.
- Provider allowlists and application quotas are fail-closed safeguards.
- Geoapify and Cloudflare embeddings remain gated until account-level free-plan verification.
- FreeLLMAPI is optional. If used, its upstream routes must be verified as $0, with paid/custom routing and paid fallback disabled. A mocked compatibility test is not a live account test.
- If free capacity or eligibility cannot be verified, the provider must remain disabled or the operation must stop.

## 5. Security and operational boundaries

- Default operation is local and single-user.
- Do not expose the service publicly or treat the Bearer token as multi-user authorization.
- Crawler controls protect outbound fetches; they do not make arbitrary external content trustworthy.
- Do not place secrets in source control, reports or logs.
- Raw page bodies are not retained. Evidence is append-only; archival or disposal requires explicit Founder approval and a verified backup.
- Protect the Founder’s existing local database during installation and testing. Use disposable databases for destructive tests.

## 6. Historical and planned architecture

Older documents and diagrams that describe a DNS proxy plus Playwright browser crawler, JavaScript rendering, redirect traversal, or Gemma as an independent verifier are historical and superseded by this document and the current source code.

The following are roadmap items, not claims about current Phase 1 implementation:
- Full product development beyond the minimal Phase 1 dashboard, including complete lead-generation workflows, enrichment, qualification, exports and reporting.
- n8n automation through local HTTP APIs and webhooks, including scheduling, retries, error handling and monitoring. Runtime dependence on the previously problematic n8n MCP integration is not part of the current design.
- Additional model-role selection and optimization after live free-tier eligibility, exact model IDs, quotas, terms and no-paid-fallback behavior are verified.
- Broader user/workspace/role/tenant security, public deployment and production operations.

## 7. Verification and release status

The latest inspected PR-head CI run is [50020543303](https://github.com/mshaik727/AI-Growth-OS/actions/runs/50020543303) on commit `f30f55a9bee28adac0eca4fa8bbe459f952bfdf7`. Both Linux and Windows jobs completed successfully. Linux included dependency audit, typecheck, production build/start smoke test and the configured automated suite. Windows included dependency installation, typecheck, production build/start smoke test and native SQLite/sqlite-vec smoke test.

Hosted CI does not verify the Founder’s local checkout, existing database or provider accounts.

**Phase 1: NOT ACCEPTED. Phase 2: BLOCKED.** PR #4 remains draft and unmerged. This document does not authorize merge, deployment, public exposure, billing changes or destructive database operations.
