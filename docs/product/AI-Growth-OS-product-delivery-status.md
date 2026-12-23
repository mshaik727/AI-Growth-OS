# AI Growth OS — Product Delivery Status

**Branch:** `feature/ai-growth-os-v4-workflow`  
**Assessment date:** 2026-12-23  
**Release status:** NOT READY — implementation work is in progress; runtime validation and several product modules are outstanding.

This is the product-level source of truth for what exists, what is missing, and what must pass before delivery. A source-code feature is not considered tested merely because it exists in Git.

## Product promise

AI Growth OS is intended to be one connected, zero-cost-first business growth platform:

1. Discover relevant businesses in selected countries, cities and categories.
2. Find website-development and SEO opportunities, including businesses with a website, without a website, or with website status unknown.
3. Collect public contact and social-profile candidates with source evidence.
4. Research and qualify leads with AI only when an exact model and account are verified as genuinely zero-cost.
5. Save every lead, source, evidence item, report and status in one shared CRM.
6. Let the owner review and control follow-up through separate CRM-connected communication modules.
7. Show real progress, provider outcomes, node execution, lead counts and errors in one dashboard.

General retail shops/stores are excluded from the intended lead target. Ambiguous categories should be reviewed rather than silently included or excluded.

## Non-negotiable operating rules

- No paid API, model, subscription, trial that requires a card, automatic upgrade, paid fallback, or surprise billing.
- A key being present, a model name ending in `:free`, or a local counter is not proof of zero cost.
- Unknown card requirements, account eligibility, terms, commercial-use permission, quota reset, exhaustion behavior or billing exposure means BLOCKED.
- Stop before quota exhaustion. Never retry through a paid provider/model.
- Never fabricate business facts, contacts, website absence, SEO results or evidence.
- Public contact details and social links are candidates, not proof of ownership or permission to contact.
- No outbound message, call, or campaign without applicable verification, permission/consent, opt-out/suppression handling and explicit human approval.
- Keep V4 inactive until the owner approves a controlled test. Do not merge V2/V3 or other branches without explicit approval.

## Current delivery matrix

| Product area | Current evidence | Status |
|---|---|---|
| Backend foundation | Fastify / TypeScript / SQLite source exists | IMPLEMENTED, NOT RUNTIME-TESTED |
| Lead storage | Lead CRUD and SQLite persistence; API field/type/size/pagination validation added | IMPLEMENTED, NOT RUNTIME-TESTED |
| Basic CRM dashboard | Embedded HTML shows counts, lead list/detail and CRM status | IMPLEMENTED, PARTIAL |
| Business discovery adapters | Nine adapters are registered in source | IMPLEMENTED, PROVIDER USE BLOCKED |
| Zero-cost provider policy | Production allowlist empty; fail-closed routes | IMPLEMENTED, BLOCKED |
| AI adapter | OpenRouter adapter exists; model DB defaults disabled | IMPLEMENTED, MODEL USE BLOCKED |
| V4 n8n workflow | 26-node JSON; inactive | IMPLEMENTED, NOT IMPORT/RUNTIME-TESTED |
| Website crawling | Bounded crawl and extraction routes; SSRF/DNS protections | IMPLEMENTED, NOT RUNTIME-TESTED |
| AI qualification / independent review | V4 workflow nodes and backend orchestration source | IMPLEMENTED IN SOURCE, NOT TESTED |
| SEO audit | Preliminary evidence-based workflow structure exists | PARTIAL, NOT TESTED |
| Proposal drafting | Draft/review nodes exist; human review required | PARTIAL, NOT TESTED |
| Shared evidence model | Normalized field-level evidence table, provenance, source-scope labels, migration backfill and read-only evidence API | IMPLEMENTED FOUNDATION, NOT RUNTIME-TESTED |
| Contact verification | Append-only exact-value checks with evidence, method, expiry and stale-value invalidation; no authenticated reviewer workflow yet | PARTIAL, OUTREACH BLOCKED |
| Consent and suppression | Append-only permission events, channel/purpose evaluation, withdrawal checks, permanent opt-out/complaint/do-not-contact suppression and policy audit; no authenticated write workflow or outbound integration | IMPLEMENTED FOUNDATION, OUTREACH BLOCKED |
| Cascading prompt builder | Full country → city → category → opportunity UI not delivered | MISSING |
| Live job progress | Complete job lifecycle and per-provider/per-node progress UI not delivered | MISSING |
| Run history / execution viewer | Complete run history and n8n execution viewer not delivered | MISSING |
| Email automation | No complete CRM-connected send/reply workflow approved | MISSING / BLOCKED |
| WhatsApp Business | No official, cost-verified CRM-connected integration | MISSING / BLOCKED |
| Social automation | No complete official-API account integration | MISSING / BLOCKED |
| Phone automation | No cost-verified phone provider/workflow | MISSING / BLOCKED |
| Authentication / remote access | Strong local bearer-token API auth, rate-limited sign-in, in-memory dashboard session and n8n Header Auth requirements; loopback-only | IMPLEMENTED IN SOURCE, NOT RUNTIME-TESTED |
| Windows build and tests | Must be run in user's local environment | UNVERIFIED |

## Target dashboard experience

The final dashboard should include:

- **Discovery prompt builder:** country, city, one or more categories, opportunity type (website, SEO, both), search depth, lead cap and exclusions.
- **Prompt preview:** show the generated search instructions and providers that are actually eligible before launch.
- **Live execution:** job ID, current stage, per-provider outcomes, n8n node execution state, retry/error messages and timestamps.
- **Honest counters:** raw results, normalized, deduplicated, rejected, qualified, needs review, saved, active website verified, website absence verified, website unknown, public contact candidates and outreach eligible.
- **Shared CRM:** filters, search, pagination, lead details, evidence, contact candidates, verification, notes, status history and export.
- **Research workspace:** evidence-backed AI assessment, confidence, unsupported claims, SEO findings, unknown checks and next actions.
- **Proposal review:** draft, evidence references, independent review, edit/approve controls; never auto-send.
- **Communication centre:** connected accounts, eligible leads, consent state, campaign drafts, approval queue, message history, replies, opt-outs and errors.
- **Settings:** provider/model verification evidence, local key configuration status (never reveal secrets), quotas, hard-stop settings and audit log.

## Required product delivery sequence

### Release Gate 0 — Safety and correctness
- [x] Add local administrator bearer-token authentication to production API routes, rate-limited dashboard sign-in, and n8n Header Auth requirements (source implemented; GitHub CI passed).
- [x] Resolve backend model-route consistency and add bounded validation to CRM lead create/update/list endpoints (source implemented; GitHub CI passed).
- [x] Run TypeScript production and test typechecks in GitHub Actions (PASS); repeat on the user's Windows machine before local release.
- [ ] Run all automated tests on Windows.
- [ ] Verify the server stays loopback-only and host/origin checks behave as expected.
- [ ] Confirm all provider/model routes are blocked under the production default policy.
- [ ] Confirm no test or startup path silently enables a paid-capable provider/model.

### Release Gate 1 — Provider qualification
For every proposed provider, create a dated evidence record for API endpoint, auth, no-card access, exact plan, commercial-use terms, quotas, rate limits, reset, overage/exhaustion behavior, hard-stop controls, attribution and data coverage. If any item is unknown, leave it blocked. Never infer the answer from marketing pages or code counters alone.

### Release Gate 2 — CRM and evidence
- [x] Add migration-safe normalized lead field-evidence records with source URL, provider, field, observed value, timestamp and evidence scope (runtime test pending).
- [ ] Add website status: verified active, verified no website after defined checks, or unknown/not checked.
- [x] Add append-only email/phone verification audit records with exact contact snapshot, method, evidence URL and expiry; authenticated operational review and deliverability verification remain outstanding.
- [ ] Add social profile candidate/ownership status.
- [x] Add append-only consent/permission events, purpose/channel evaluation, permanent suppression and immutable policy audit; authenticated event recording and end-to-end policy tests remain outstanding.
- [ ] Preserve the hard rule that lead discovery or CRM qualification cannot self-authorize outreach.

### Release Gate 3 — Dashboard and execution
- [ ] Deliver cascading country/city/category/opportunity selectors and prompt preview.
- [ ] Add backend discovery-job contract and job persistence.
- [ ] Add bounded category/provider fan-out, deduplication and per-provider outcomes.
- [ ] Show actual n8n execution IDs and node states, not simulated progress.
- [ ] Reconcile every displayed count against job/CRM records.
- [ ] Add saved searches, filters, run history and useful exports.

### Release Gate 4 — AI, SEO and proposals
- [ ] Add provider-neutral model adapter interface.
- [ ] Verify exact model ID, account eligibility, card/billing terms, price, quota and reset before allowlisting.
- [ ] Keep exact allowlists and live pre-request quota checks.
- [ ] Validate model outputs against strict JSON schemas.
- [ ] Tie every factual SEO/proposal claim to collected evidence.
- [ ] Mark unavailable checks unknown; never claim rankings, speed, backlinks or indexation without measurements.
- [ ] Store drafts for human review only.

### Release Gate 5 — Communication centre
- [ ] Evaluate email first and only if a truly no-cost, no-card, no-billing-risk route exists.
- [ ] Connect only official WhatsApp Business and social APIs after fee, permission and policy review.
- [ ] Keep phone/call automation off unless a genuinely zero-cost supported route and compliance controls are established.
- [ ] Require contact verification, permission/consent, suppression check, frequency cap and explicit human approval.
- [ ] Record sent/delivered/failed/replied/opted-out states in the shared CRM.

### Release Gate 6 — Controlled end-to-end release
- [ ] Generate the local administrator token, configure it in `.env`, sign in to the dashboard, and attach the shared n8n Header Auth credential to all seven protected HTTP nodes.
- [ ] Import V4 into the user's local n8n instance only after source tests pass.
- [ ] Verify credentials locally without exposing them.
- [ ] Run a tiny test with only independently approved zero-cost providers/models.
- [ ] Confirm node execution highlights, exact request/response evidence, CRM read-back, counters and failure states.
- [ ] Verify zero requests are sent to paid/unapproved services.
- [ ] Obtain the owner's explicit approval before activation or any outbound communication.

## Definition of complete product delivery

AI Growth OS is complete only when the dashboard, backend, n8n, AI router, shared CRM, evidence model and communication centre work together in a tested end-to-end flow; the user can control it without editing code; every displayed result is grounded in persisted evidence; zero-cost safeguards are enforced technically; and all external actions require the appropriate permissions and human approval.

Until then, label the product NOT READY and report each component's actual evidence status.

## Latest source-review update — CRM API hardening (2026-12-23)

The V4 branch now validates lead create/update/list inputs at the API boundary:
- rejects non-object and empty request bodies and unsupported fields;
- bounds all CRM string fields;
- validates email syntax, HTTP/HTTPS website URLs and geographic coordinate ranges;
- limits metadata to 64 KB;
- bounds pagination and search/category query lengths;
- converts malformed full-text search input to a controlled HTTP 400 response.

Regression cases were added for malformed email, unsafe URL schemes, oversized metadata, unsupported fields, invalid coordinates, empty patches and invalid pagination/search length. Public Nominatim's disabled quota display was also corrected to zero and covered by a regression assertion.

**Evidence status:** IMPLEMENTED in Git source; GitHub Actions CI PASS on 2026-12-23 (automated tests, TypeScript typecheck and production build). Windows-local runtime validation remains NOT TESTED. The zero-cost provider and model allowlists remain empty, V4 remains inactive, and no branch has been merged. Historical provider/model investigation notes in the remediation log are explicitly superseded and are not approvals.

### Additional source-review work (2026-12-23)
- CRM category updates are supported; the FTS index is refreshed after updates to searchable lead fields.
- Lead source provenance is immutable after creation.
- Provider search and research-task inputs have bounded validation; valid requests remain blocked by the closed zero-cost gate.
- Lead detail/delete identifiers are validated.
- Bright Data adapter scaffolding no longer puts its API key in the URL or hardcodes India, and search results are labeled as unverified candidates.
- Regression tests added for these behaviours and for all nine providers remaining unavailable even when a test API key is supplied.

**Status: IMPLEMENTED / GITHUB CI PASS; WINDOWS AND LIVE RUNTIME NOT TESTED.** GitHub Actions passed automated tests, TypeScript typecheck and production build on 2026-12-23. No live provider test or n8n runtime test has run. No provider/model is approved, and V4 is inactive.
### Persistence and AI evidence-quality safeguards (2026-12-23)
- CRM persistence now independently validates field types/lengths, email syntax, HTTP/HTTPS website URLs, coordinates and metadata size; update operations receive equivalent database-boundary checks.
- Research task processing skips malformed individual provider candidates and reports discovered, persisted and rejected counts separately.
- AI research/verifier prompts identify all leads and contact details as unverified candidates, include source provenance, and prohibit treating public contact candidates as consent.
- Verification status parsing is constrained; unresolved findings prevent a `verified` status, and empty discovery results are not passed to the verifier model.
- Added regression coverage and included LeadModel persistence tests in the standard test command.

**Evidence status:** IMPLEMENTED in source and regression tests added; NOT TESTED. No local TypeScript compilation, build, automated test execution, live provider call or n8n runtime test has been completed. Provider/model allowlists remain empty and V4 remains inactive.

### Continued source hardening — provider observability, CRM deduplication and empty-result efficiency (2026-12-23)

Implemented on the V4 branch:
- V4 normalization now carries each provider's per-category outcome (succeeded, no results, failed, unavailable or blocked) into the final execution report.
- Provider and workflow deduplication now use provider-native IDs, exact normalized business name/address, or exact name/coordinates. Name-only matching is prohibited so different branches are not collapsed.
- CRM lead creation now conservatively merges repeat discoveries into an existing record only on those strong identity signals, fills missing fields without overwriting existing candidate data, and retains original plus additional discovery-source provenance.
- The legacy research-task route now persists per-provider outcomes in its saved results.
- Empty discovery results skip both AI calls and report zero model usage. Research status now distinguishes verified analysis, analysis needing revision and failed verification.
- Added workflow static/regression tests to the repository and included them in the standard npm test command. Provider registry, CRM merge, research route and empty-evidence regression cases were also added/updated.

**Evidence status:** Source changes and regression tests are IMPLEMENTED. In-session static checks confirmed all 15 V4 Code node scripts compile, the 26-node workflow connection graph has no missing targets, and a deterministic normalization fixture preserved two same-name businesses at different locations while deduplicating an exact cross-provider match and retaining provider outcomes. These checks are not a substitute for running the committed test suite. Typecheck, build, full tests, local n8n import/runtime and end-to-end execution remain NOT TESTED. The workflow remains inactive; provider/model allowlists remain empty; no branch has been merged.


### Dashboard discovery control centre and guarded n8n handoff (2026-12-23)

Implemented on V4:
- The dashboard now exposes country, city, business-category, prompt-template, opportunity-type and lead-limit controls, plus a prompt preview and prepared request JSON.
- The dashboard calculates the same exact-model-pair and quota-based safe batch capacity as V4 preflight. The run button stays locked unless an allowlisted provider is locally available and verified model quota is sufficient.
- Added POST /discovery/run as a loopback-only backend proxy to the fixed local n8n V4 webhook. It validates the request, requires the exact V4 model allowlist, at least one locally available allowlisted provider and sufficient quota before forwarding. It forces zeroCostOnly and excludeRetail.
- V4 Node 05 now also checks that at least one allowlisted provider is locally available, not merely listed in the policy.
- Added tests for dashboard controls, closed-gate blocking and a mocked successful n8n handoff.

**Evidence status:** Dashboard JavaScript compiles in a source-level syntax check; V4 Code nodes compile and Node 05 behavior was checked with deterministic fixtures. The route and browser UI have not been run in the user's local environment. No actual n8n webhook request was made. Import/activation, local UI verification, TypeScript typecheck, build and full test suite remain pending. The zero-cost gate remains closed by default.


### Account-level quota verification gate (2026-12-23)

A separate `quotaVerified` approval is now required before AI research, direct model generation or V4 discovery can proceed. It defaults to false and represents independent verification of exact account-level free quotas, reset rules and hard-stop protections. Local SQLite reservation counters are explicitly not provider-confirmed account quotas. The quota endpoint exposes `modelAccountQuotaVerified` and labels its local counters as non-authoritative. The dashboard and V4 Node 05 require this additional approval. Route and workflow regression tests cover blocking when the approval is absent.

**Status:** Implemented in source; static syntax and test execution remain pending. Production still has no approved providers, models or account quotas. No live API request was made.


### Security and outreach-policy update — administrator authentication (2026-12-23)

Implemented in source on `feature/ai-growth-os-v4-workflow`:
- Production API routes now fail closed unless a strong local administrator token is configured.
- The dashboard has a sign-in form and holds the token in memory only, restricted to same-origin API requests and an eight-hour in-memory session.
- Login attempts are rate-limited; authentication comparison is constant-time; login responses are not cached and never return the secret.
- Seven protected V4 n8n HTTP Request nodes now require one shared Header Auth credential. The public health check remains read-only.
- Added administrator-auth regression tests, dashboard script syntax coverage, workflow credential assertions, and a Node 24 GitHub Actions pipeline for tests, typecheck and build.
- Corrected Qwen/Gemma node descriptions: those model IDs are candidates only and are not verified or approved as zero-cost.

**Current evidence:** source files and tests are committed. GitHub Actions run for the latest commit is queued/pending; no passing test, typecheck or build result has yet been observed. Local Windows startup, dashboard sign-in, n8n credential selection/import and real workflow execution remain NOT TESTED. The owner still needs to create the secret locally and configure the n8n credential. V4 remains inactive and provider/model gates remain closed.
