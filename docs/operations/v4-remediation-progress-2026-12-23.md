# V4 Remediation Progress — 2026-12-23

> **Current effective status (latest source state):** V4 is inactive. The production zero-cost provider gate is closed, the production model gate is closed, and both allowlists are empty. No model or search provider is currently approved. Geoapify account-plan smoke testing is still pending. Historical verification notes later in this document describe earlier investigation and must not be read as current permission to run. The later default-deny corrections supersede any older allowlist statements.


Branch: `feature/ai-growth-os-v4-workflow`

## Safety invariants retained
- V2 and V3 are unchanged.
- V4 remains inactive.
- No branch was merged.
- No email, WhatsApp, SMS, or social message is sent by V4.
- Provider discovery remains default-deny until a provider is explicitly allowlisted after account-plan and runtime verification.
- OpenRouter generation is allowlisted to two exact `:free` model IDs only.
- No paid model fallback is configured.
- Local backend binds to loopback only; remote bind is rejected.
- CORS is restricted to the local dashboard/n8n origins configured in `CORS_ORIGINS`.

## Historical provider/model investigation — SUPERSEDED, NOT AN APPROVAL

> The provider/model observations in the following two historical sections do not authorize use. The current effective production policy is default-deny: `verified=false`, `modelsVerified=false`, and both allowlists are empty. No model or provider is approved. Do not use the old quota figures or account-plan descriptions to enable a workflow. Only a fresh, dated account-specific review and explicit release decision can change this status.

## Historical OpenRouter model investigation (superseded)
Official OpenRouter sources reviewed on 2026-12-23:
- Qwen: `qwen/qwen3.8-27b:free` — $0 model pricing, Chat Completions compatible.
- Gemma: `google/gemma-4-31b-it:free` — $0 model pricing, Chat Completions compatible.
- OpenRouter states that `:free` variants do not require a credit purchase. The Free plan has no payment method; free variants are limited to 50 requests/day total and 20 requests/minute. Failed attempts count toward the daily cap.
- The cap is shared across all free models on the account, not 50 per model.

Implementation:
- Database seed and startup update enable only those two exact model IDs with shared caps of 50/day and 20/minute.
- Quota reservations are account-wide across free model IDs and happen before a model request.
- Direct model-generation route checks exact model allowlist membership.
- Model IDs not in the allowlist, including paid IDs, are rejected.
- Before every completion, the backend fetches the official OpenRouter `/models` catalogue and requires exact model ID plus prompt and completion prices both equal to zero. Missing catalogue data, missing model, non-zero/unknown pricing, or network failure blocks the request before quota reservation and before sending the prompt.
- Each completion sets `provider.allow_fallbacks=false`, so OpenRouter fails the request rather than retrying another provider when the selected free endpoint is unavailable.
- The OpenRouter base URL is pinned to the official HTTPS host; custom hosts and redirects are rejected so the API key cannot be forwarded to an arbitrary endpoint.
- V4 is version 4.0.5 and remains inactive. It now uses two model calls per lead: Qwen produces the evidence-based assessment and draft proposal; Gemma independently reviews the assessment and proposal. The proposal remains human-review-only.
- Node 18 now assembles the proposal from the two model outputs without a third inference call. Node 23 verifies the complete post-AI metadata, including the proposal draft, after CRM read-back.
- Node 05 reads the live shared daily and per-minute quota snapshot before discovery. It refuses a run whose requested lead limit exceeds the current capacity. Each run is capped at eight leads (16 inference calls) to leave headroom under the 20-RPM cap; the default request limit is eight. With 50 calls/day, up to 24 leads/day can be processed in three full batches, subject to current quota and failures.
- The V4 AI nodes continue to use those exact IDs.
- This is a local quota ceiling. If the provider changes its rules or returns a billing/usage response inconsistent with the verified plan, stop and re-audit. The live pricing preflight also blocks if OpenRouter changes either model's price.

Official references:
- https://openrouter.ai/collections/free-models
- https://openrouter.ai/qwen/qwen3.8-27b:free
- https://openrouter.ai/google/gemma-4-31b-it:free
- https://openrouter.ai/pricing

## Historical Geoapify plan investigation (superseded; provider remains blocked)
Official Geoapify sources reviewed on 2026-12-23:
- Free account and API key require no credit card.
- Free plan: 3,000 credits/day shared by all free projects in the account.
- Commercial use is permitted when Geoapify and OpenStreetMap attribution is displayed.
- Exceeding the free quota may return HTTP 429; Geoapify states the Free plan is never charged and does not become a paid subscription by itself.
- Forward geocoding costs 1 credit/request.
- Places costs 1 credit per 20 returned places.
- Place Details can return public contact fields (phone, email, owner website) and costs 1 credit for the details feature; its Free plan has up to 3,000 requests/day.

Implementation:
- Geoapify adapter now uses the documented forward-geocoding endpoint, Places POST endpoint and Place Details endpoint.
- Places POST uses the documented `x-api-key` header. Forward Geocoding and Place Details GET requests require the documented `apiKey` query parameter; those outbound URLs are never returned to clients or written to application logs.
- Uses a circle filter around the requested city centre.
- Maps known business categories to documented Geoapify hierarchical category keys; unknown categories fall back to `office`, not broad retail `commercial`.
- Preserves provider IDs, category tags, contact candidates, coordinates, and an OpenStreetMap evidence link when the source OSM object ID exists.
- Website and contact values remain unverified candidates.
- A conservative local cap of 100 search attempts/day is applied. Place Details enrichment is limited to eight candidates per search. At the maximum of 100 returned Places, the documented worst case is 14 credits/search (1 geocode + 5 Places + 8 Place Details), or 1,400 credits/day, leaving headroom below 3,000.
- Place Details enriches public phone/email/owner website and available social profile candidates. These remain unverified candidates and are never treated as proof of contact ownership or consent.
- The adapter has offline contract tests using mocked fetch responses.
- Dashboard and V4 execution reports display the required Geoapify and OpenStreetMap attribution.

Important remaining condition:
- The backend does NOT yet allowlist Geoapify. The user must create a fresh Geoapify Free project (no paid subscription/payment method) and provide the key locally. Then perform a local no-charge smoke test and confirm the project is still on Free before opening the provider gate.
- All free Geoapify projects in one account share the 3,000 credits/day pool; usage by other projects/keys can reduce available capacity. Geoapify's Free plan itself refuses over-quota requests rather than charging.

Official references:
- https://www.geoapify.com/get-started-with-maps-api/
- https://apidocs.geoapify.com/docs/places/
- https://apidocs.geoapify.com/docs/geocoding/forward-geocoding/

## Provider adapter and eligibility status
| Provider | Adapter status | Zero-cost eligibility |
|---|---|---|
| Geoapify | Places + geocoding contract corrected; local cap and attribution metadata | Terms verified; account plan and live smoke test still pending; not allowlisted yet |
| Google Places | Text Search request corrected to POST + field mask + header key | Blocked; standard API requires billing setup; no non-billable account mode verified |
| OpenStreetMap public Nominatim | Search now throws and provider reports unavailable | Blocked; public Nominatim is not approved for systematic POI discovery |
| Bright Data SERP | Disabled before network call | Blocked; exact account/zone setup and over-quota no-charge behavior not verified |
| LangSearch | Updated to documented web-search request shape and result provenance | Disabled; general web results are not authoritative business listings; account quota/hard stop not verified |
| Bright Data Web Scraper | Disabled before network call | Blocked; exact API/zone and over-quota no-charge behavior not verified |
| LocationIQ | Disabled as a discovery source | Reserved for future geocoding/address enrichment; not an equivalent business directory |
| Tavily | Updated to general web-search request shape and candidate provenance | Disabled; monthly credit accounting and account-plan hard stop not verified |
| SerpAPI | Updated to Google Maps engine request shape | Disabled; monthly free-search hard stop and account-plan behavior not verified |

All non-Geoapify discovery providers remain unavailable by default (local limit zero). API keys alone do not enable them. The legacy provider quota table is zeroed so old hard-coded quotas cannot be mistaken for provider entitlements.

## Backend, CRM, and dashboard changes
- Provider registry supports exact allowlist filtering and reports per-provider outcomes: succeeded, no results, failed, unavailable, blocked.
- Provider status endpoint reports all registered providers, including disabled ones, and labels local counters as non-authoritative.
- Direct search route passes only the verified provider allowlist.
- Research task route requires both verified provider and model allowlists.
- Model generation route requires exact verified model allowlist membership.
- CRM API now returns all leads by default, supports pagination, exposes dashboard stats, and merges CRM metadata updates instead of discarding them.
- Backend automatically loads the local `.env` file using Node 24's built-in environment loader. Added `npm run dev`, `npm run build`, and `npm start` scripts.
- A lightweight local CRM dashboard is served at `/dashboard`. It displays lead counts, provider readiness, lead search/list, source evidence, contact candidates, and CRM status editing.
- Dashboard discovery controls are intentionally disabled while the provider gate is closed.
- CRM status does not grant consent or enable outreach.

## V4 workflow
- 26 nodes remain present and inactive.
- Retail exclusion now checks a broader set of common retail terms/categories in the business name and category.
- Missing website is still reported as unknown/not checked, not proof of no website.
- A successful crawl marks a URL as `active_candidate_url`, not a verified official business website. Ownership/domain relationship remains `unverified` until independently checked.
- SEO reports are preliminary candidate-URL reviews, not confirmed audits of the business's official site. Candidate URLs from search results are not independently verified.
- AI assessment and SEO report remain evidence-limited. The Qwen output includes a proposal draft; Gemma checks the draft and assessment in the same independent review call.
- Outreach eligibility remains false pending contact verification and consent.

## Not yet implemented / not yet tested
- NVIDIA direct API adapter, Google Gemini direct API adapter, and FreeLLMAPI adapter.
- Secure browser UI for entering/storing provider keys; current credential setup remains local `.env`.
- Full CRM features such as evidence review, contact ownership verification, consent/opt-out management, campaign records and communication history.
- Real-time n8n execution progress in the dashboard.
- Email, WhatsApp Business, social account and phone workflows. These remain separate CRM-connected modules and require their own account permissions/consent.
- Full end-to-end runtime validation on the user's Windows machine.
- TypeScript typecheck, test suite, backend startup, database migration, n8n import, and real Geoapify/OpenRouter smoke tests have NOT been executed by this GitHub-only remediation.

## Required local verification
1. Run `npm ci`.
2. Run `npm run typecheck`.
3. Run `npm test`.
4. Start backend and confirm `http://127.0.0.1:3000/health`.
5. Open `http://127.0.0.1:3000/dashboard`.
6. Confirm `/providers/quotas` reports provider gate closed and exactly two model IDs allowlisted.
7. Confirm direct `/providers/search` and `POST /research/tasks` return 503 while provider gate is closed.
8. Confirm direct `/openrouter/generate` rejects all model IDs except the two exact `:free` IDs; no paid fallback exists.
9. Confirm local Geoapify project is on Free plan before a single small test. Do not add a payment method or upgrade.
10. Only after all evidence is reviewed may Geoapify be added to the provider allowlist and V4 imported inactive for mocked/controlled n8n testing.

## Commit references
The remediation is committed on `feature/ai-growth-os-v4-workflow`. Key latest commits include:
- Geoapify attribution and UTC quota reset: `b3f2578bc49a7d336dc07b92d4eecc4fc5e2c661`
- Geoapify Place Details contact/social enrichment: `38b30d722457bcf5b8cc0900ed9490ed3d2fa0e2`
- Geoapify Place Details offline test: `9a80d2aabbc306de28774f1e2f98e8d2e5b20ecc`
- Automatic .env loading: `626c849f7bb45719cd4513999116bea7258c6740`
- Backend build/dev/start scripts: `c902753e9c052b332e2f3a08f198608c7aeaab06`
- V4 import guide .env/start instructions: `be80d0362ae10ee4e999ff9f93be99577e590766`
- V4 final report attribution: `6d392b02c25dda27f458c7ff1e8bcba271dcda35`
- CRM dashboard route and attribution: `5eab3f66dd42ce2d34a9a5a8fa668a14f0cff09e`
- Exact model allowlist/card requirement correction: `89506a155b56ed1b5ac89997f960444a03dd4c13`
- Live OpenRouter price preflight: `ebb9d3c2316dbcd33324cfa729a195ddc57e3de0`
- OpenRouter host pinning: `28cddca6da50e74d3bec161e6d9f10b974228feb`
- Live price preflight tests: `50bf946b65eb06323a916bd152bbfcc7f0e2a5c4`
- Custom-host rejection test: `2deb81704b1bb28da2548cf39fcfb257f7fee375`
- Route safety tests for model/provider allowlists: `c486ddc7e65b3f754a626db6aa0620737903512c`
- Loopback Host/Origin protections: `59e4c16005b7d5957ea0fdf42df6f8bf1e44ab30`
- Updated V4 run guide: `4136af43683cdd33710e07ec7fcbd85cb1b39282`
- V4.0.5 version bump and quota-aware workflow: `41967643787b4e55aafe138b5478dc5ec495b392`
- V4 website-evidence prompt expression correction: `ccaf6b400fd7314e7a5f288b7de817d5daa161e1`
- Updated two-call quota and CRM persistence report: `01dea0335d89e081d82367d13cf25ea915f2cb72`
- Updated V4 import guide for quota-aware batches: `72573aee734aa137c8d46a438cd836a9395ed28b`.


## Remediation correction — default-deny model policy (2026-12-23)

A follow-up source reinspection found that the branch content did not match an earlier audit summary: the production route default still marked two legacy OpenRouter model IDs as verified, and database initialization re-enabled their assumed quotas. This was corrected immediately.

- `src/api/routes.ts` now defaults `modelsVerified=false` and `eligibleModels=[]`. No exact model is approved.
- `src/db/index.ts` now sets every existing model catalogue row to `is_free=0` with both local quota limits at zero during initialization. Model IDs and ` :free ` suffixes are not evidence of zero cost.
- `src/services/OpenRouterService.test.ts` and `src/services/OpenRouterService.circuit.test.ts` now assert that unverified model IDs remain disabled.
- `src/services/OpenRouterService.comprehensive.test.ts` now inserts explicit test-only model fixtures into its isolated test database, so quota mechanics can be tested without making production defaults permissive.
- `src/api/__tests__/routes.e2e.test.ts` now expects all model generation to be blocked under the production default policy.

These are source edits only. They have NOT been run locally. Typecheck, test suite, build, DB migration execution, backend startup, n8n import/runtime and end-to-end checks remain UNVERIFIED until executed in a real environment. The previous instructions about two model IDs being allowlisted are superseded by this section.

## Additional security hardening — bounded crawl and extraction requests

Implemented after the default-deny model correction:

- POST /crawl now rejects empty or non-array URL inputs, rejects batches larger than 10, rejects non-string/overlong URLs, and deduplicates accepted URLs.
- Crawl options are clamped at the API boundary: at most 5 pages, depth 1, 15-second timeout, 1 MB response size, batch size 3 and bounded delay. Caller-supplied browser options and allowLocalHost are not forwarded.
- POST /extract now validates input types and rejects HTML larger than 1 MB with HTTP 413.
- Added route regression tests for >10 URL batches and >1 MB extraction input.
- DNS proxy binds to 127.0.0.1; main backend refuses non-loopback HOST values and checks Host/Origin allowlists. These controls were inspected in source, but their network behavior has not yet been integration-tested.

Still not claimed complete:
- No local TypeScript typecheck, build or test execution has been run from this GitHub-only session.
- Request-level local API authentication is not implemented. The service must remain loopback-only; do not expose it on LAN or the public internet.
- Full browser CSRF review and end-to-end crawler SSRF/redirect/DNS-rebinding tests remain pending.
- Crawl limits reduce abuse and resource exhaustion but do not replace the required runtime security tests.


## DNS/SSRF correction — inspect all DNS answers

A source review found the resolver helper previously retained only the first IPv4 and first IPv6 answer. A hostname returning multiple addresses could therefore hide a private address later in the DNS answer set. The DNS proxy now extracts and normalizes every returned A/AAAA record before destination policy checks. A regression test supplies mixed public/private IPv4 and IPv6 records and asserts that all four are retained and a private answer remains detectable.

This is an implemented source correction plus an added test, not a test pass. Typecheck and runtime test execution remain pending. The DNS proxy still binds to loopback, and the backend must not be exposed beyond loopback until authentication and the complete SSRF test suite have passed.


## CRM outreach-safety correction — persistence boundary (2026-12-23)

A further review found that the CRM accepted arbitrary caller-supplied metadata on lead creation and updates. A caller could therefore set `automationEligible=true` or `outreachEligibility=approved` even though the dashboard described outreach as blocked. This was a real policy gap.

Implemented:
- `src/db/index.ts` now forces every newly persisted lead to `automationEligible=false` and `outreachEligibility=blocked`, regardless of metadata supplied by a discovery adapter or API caller.
- CRM metadata updates preserve ordinary fields such as `crmStatus`, but forcibly restore the outreach-blocked fields after merging.
- A regression test was added to `src/api/__tests__/routes.e2e.test.ts`: it attempts to self-assert verified consent and approved outreach on both create and update, then checks the persisted lead remains blocked.

Important limitation:
- This is a defensive default, not a complete consent-management system. A dedicated, auditable contact-ownership, deliverability, consent and opt-out verification workflow does not yet exist. Until that is implemented and tested, outreach must remain disabled.
- The new regression test is added but has NOT been executed. Typecheck/build/test status remains UNVERIFIED.


Follow-up migration:
- Database initialization now also rewrites existing CRM lead metadata to `automationEligible=false` and `outreachEligibility=blocked`, while preserving unrelated valid CRM metadata. Malformed legacy metadata is replaced with a safe marker rather than trusted.
- Added a regression test that inserts a legacy row with self-asserted approval, reopens the database, and checks that startup migration blocks it while preserving the CRM status.
- This migration and its regression test are source changes only; they remain UNTESTED until the Windows test suite is executed.


## Provider availability and quota-reporting correction (2026-12-23)

A provider registry review found that four unverified adapters (Bright Data SERP, Bright Data Web Scraper, LangSearch and LocationIQ) initialized with non-zero local `remaining` counters even though their `dailyLimit` was zero. Their `isAvailable()` methods also checked only the remaining counter, so a configured API key could make an unverified provider appear locally available. The central zero-cost allowlist still blocked discovery, but the provider status display and any future allowlist mistake could be misleading.

Implemented:
- These four adapters now initialize `remaining=0`.
- Their availability checks require an API key, a positive explicitly configured daily limit, and remaining quota.
- Added a regression test that supplies test API keys and confirms all four remain unavailable with zero remaining quota.

The provider gate remains default-closed. No provider was allowlisted. The regression test has not been executed; all runtime verification remains pending.


## V4 workflow model/report consistency correction (2026-12-23)

The V4 workflow's AI nodes are currently hardwired to the Qwen and Gemma OpenRouter model IDs. The previous zero-cost gate accepted any non-empty model allowlist, which could permit a future different allowlist while the workflow continued calling its hard-coded IDs. The final execution report also repeated historical fixed quota figures even though no production model is currently approved.

Implemented:
- Node 05 now requires the backend's exact ordered model allowlist to match the two model IDs used by the workflow's AI nodes. A mismatch stops the run with a clear reason.
- Node 24 now reports the allowlisted model IDs and actual quota snapshot from Node 05 rather than hard-coded historical daily/minute figures.
- Node 24 reports zero outreach-eligible leads until a dedicated verified consent/ownership workflow exists.
- The workflow remains inactive and the backend model gate remains closed.

Static verification after this edit:
- V4 JSON parses.
- 26 nodes remain.
- 15 Code nodes pass JavaScript syntax compilation.
- No dangling workflow connections were found.
- V4 remains `active=false`.

These are static checks only. No n8n import, runtime execution, backend integration, or model request was performed.


## Continued product-safety and delivery-documentation work (2026-12-23)

### Research-route model consistency
- The legacy `POST /research/tasks` route called fixed Qwen/Gemma model IDs inside `ResearchOrchestrationService`, while its policy gate previously accepted any non-empty model allowlist.
- The route now requires the exact ordered pair used by the service before creating a task or starting provider discovery. A different model allowlist returns the zero-cost blocked response.
- Added a route regression test for a mismatched allowlist. The test is added but has not been executed.

### Removed unsupported free-tier claims from setup material
- Replaced `.env.example` text that previously described Geoapify and OpenRouter free plans, quotas and model approval as verified. The template now states plainly that no provider/model is approved and that credentials do not open the gate.
- Rewrote provider credential and configuration guides to match the actual environment variables read by `src/server.ts`, including Tavily and SerpAPI. Removed stale statements that those two variables were not wired.
- Rewrote the V4 import/run guide to reflect current zero-cost gates, website-candidate semantics, current static checks and product gaps. It explicitly supersedes older guide sections that described a Geoapify smoke test or approved Qwen/Gemma models.
- Marked December 15 documentation validation and final verification reports as historical, not current release approval.
- Updated the full-platform plan with current V4 evidence and missing modules.
- Added a product-level delivery matrix and acceptance checklist at `docs/product/AI-Growth-OS-product-delivery-status.md`.
- Added a beginner-friendly root `README.md` with safe setup, validation commands, workflow location and current release status.

### Current verification boundaries
- Route/model consistency and documentation changes are confirmed in Git source.
- V4 workflow remains 26 nodes, inactive; latest static node-code compilation and connection checks will be re-run after all edits.
- No TypeScript build, typecheck, automated test suite, n8n import, runtime execution, or live provider/model request has been performed in this session.
- No provider/model has been approved. No branch has been merged. V2 and V3 remain untouched.


### Historical documentation safeguards
- Added explicit historical/superseded warnings to the December 15 documentation status, documentation validation report, and final verification report so their old test totals and readiness labels cannot be mistaken for current V4 release evidence.
- Added current-status warnings to OpenRouter integration, AI orchestration, system architecture, and testing documents. Historical fixed quota figures and earlier test PASS labels are not current account entitlements or fresh V4 test results.
- Refreshed the documentation index and added a root README with beginner-friendly local setup and safety steps.


### Geoapify default-deny correction
A further adapter audit found Geoapify still carried a hard-coded local daily limit and comments describing assumed Free-plan credits, and it could report locally available when a key was present. Those were not verified provider entitlements.

Implemented:
- Geoapify now initializes with `dailyLimit=0` and `remaining=0`.
- Its local availability check requires a key, a positive explicitly configured daily limit, and remaining local capacity.
- Removed hard-coded free-credit/budget claims from the adapter and changed attribution metadata to require checking the current applicable provider terms.
- Added a fixture test confirming that a key alone does not make Geoapify available. The adapter request-construction test uses an explicit test-only local throttle fixture; this does not open production policy.

The backend zero-cost allowlist remains empty. The new test is not yet executed.


## CRM API input-validation hardening (2026-12-23)

Implemented on the V4 branch:
- Lead create and update endpoints now require JSON object bodies and reject unsupported fields.
- String fields have explicit maximum lengths; name/category must be non-empty.
- Email candidates receive basic syntax validation. Website candidates must be valid HTTP/HTTPS URLs; script and other schemes are rejected.
- Latitude/longitude must be finite numbers within geographic bounds.
- Metadata must be a plain JSON object and is limited to 64 KB.
- Lead listing pagination is bounded (limit 1–100, offset 0–1,000,000); malformed pagination and overlong search/category inputs return HTTP 400.
- Invalid FTS search syntax is caught and returned as a controlled HTTP 400 rather than an unhandled server error.
- Added regression cases for invalid email, unsafe website scheme, oversized metadata, unsupported fields, invalid coordinates, empty patches and invalid pagination/search length.
- Public Nominatim remains disabled and now reports zero remaining quota; a regression assertion covers that status.
- Corrected the validation regular expressions after a source reinspection.

Important verification boundary:
- Changes are confirmed in Git source only. TypeScript typecheck, build and automated tests have not been executed in a real checkout. Do not label these changes TESTED until the Windows commands pass.
- Provider/model zero-cost gates remain closed; V4 remains inactive; no branches are merged.

## Provider result semantics correction — LocationIQ (2026-12-23)

- LocationIQ's `place_url` is no longer copied into the lead's `website` field. A provider/place record URL is not proof of the business's own website.
- The adapter now preserves an OpenStreetMap object URL as source evidence when an OSM object ID is available.
- Website and contact values are explicitly marked as unverified provider candidates.
- Raw provider error response bodies are no longer echoed in LocationIQ error messages.
- LocationIQ remains disabled as a discovery provider and is reserved for a future, separately verified address/geocoding enrichment role.
- Source change is implemented but not tested; the zero-cost allowlist remains empty.
## CRM and discovery request-boundary hardening — follow-up (2026-12-23)

Additional changes committed after the initial CRM validation work:
- CRM lead category changes are now persisted by the database layer.
- Lead full-text search rows are rebuilt after lead updates so changed names, addresses and descriptions are searchable immediately.
- Lead source provenance is immutable after creation; attempted source changes return HTTP 400.
- Lead detail and delete endpoints reject malformed or oversized IDs.
- Provider search validates query, location, category and a bounded result limit before the zero-cost gate; valid requests still receive HTTP 503 while the gate is closed.
- Research task creation validates object shape, query/location/category lengths, supported fields and `maxLeads` (1–100) before the zero-cost gate; valid requests remain blocked while providers/models are unapproved.
- Bright Data adapter scaffolding no longer places the API key in a query parameter, hardcodes India for all searches, or returns raw provider error bodies. SERP results are treated as unverified web-search candidates, and missing coordinates remain absent rather than being fabricated as `(0, 0)`.
- Added regression cases for category/name update plus FTS refresh, immutable source provenance, bounded provider search/research inputs, and the fact that API keys alone do not make any of the nine providers available.

**Verification boundary:** These are source-level implementations and regression tests only. No TypeScript typecheck, build, test execution, real provider request, or n8n runtime test has been performed. Bright Data endpoint/auth semantics remain unverified and the adapters remain unavailable. All provider/model allowlists remain empty; V4 remains inactive.
## Persistence-boundary and AI evidence-quality follow-up (2026-12-23)

- `LeadModel.toDbRow` now independently enforces CRM field types/lengths, basic email syntax, HTTP/HTTPS website URLs, coordinate ranges and the 64 KB metadata ceiling. This protects internal provider-to-database writes as well as HTTP lead creation.
- `LeadDatabase.updateLead` now applies corresponding field, email, URL, coordinate and merged-metadata bounds at the persistence boundary.
- Research-task persistence now skips an individual malformed provider candidate instead of failing the entire task after partial writes; final task results distinguish discovered, persisted and rejected candidate counts.
- Bright Data SERP and scraper parsers retain only basic-syntax email and bounded phone candidates, label them as provider candidates, validate website URLs, and do not invent coordinates when provider data is absent.
- Research prompts now label lead/contact/website data as unverified candidates and include provider/source URL provenance. The verifier is instructed not to treat candidate contacts as consent or proof of ownership.
- Verification parsing now accepts only the three defined statuses, filters and caps finding arrays, downgrades `verified` to `needs_revision` when findings remain, and avoids a verifier call when no candidates were collected.
- Added LeadModel persistence tests and ResearchOrchestrationService evidence/status tests; the standard `npm test` provider phase now includes the LeadModel test file.

**Verification boundary:** These changes and tests are committed but have not been executed. Source inspections confirm the new guards and test cases are present; this is not proof of passing TypeScript compilation or runtime tests. No provider/model is approved and V4 remains inactive.

## Continued remediation — provider outcomes, conservative deduplication and no-evidence quota protection (2026-12-23)

Implemented on feature/ai-growth-os-v4-workflow:
- V4 Node 09 preserves provider execution outcomes per category; Node 24 includes per-provider records and a status summary in the final report.
- V4 normalization and backend ProviderRegistry no longer collapse businesses by name alone. Strong keys are provider-native ID, exact normalized name/address, or exact name/coordinates.
- CRM addLead now performs conservative repeat-discovery merging on the same strong identity rules, fills only missing fields, and retains a bounded discoverySources provenance list.
- The /research/tasks processing path now uses detailed provider results and stores provider outcomes with the task.
- Research orchestration short-circuits empty discovery sets without calling either model; the verifier status is reflected accurately in the saved research status rather than every result being called verified.
- Added a Node built-in test for V4 workflow graph/code-node syntax and deterministic normalization behavior, wired into npm test. Updated provider-registry, CRM and research-route regression tests.

Static checks performed in this session: all 15 V4 Code node scripts compile with JavaScript syntax compilation; all 26 workflow nodes remain present; all connection targets resolve; deterministic fixture confirms provider outcomes survive normalization, exact cross-provider duplicate is removed, and same-name/different-location candidates remain distinct. Workflow remains inactive.

**Not verified:** No local TypeScript typecheck, build, committed test suite execution, database migration/runtime test, local n8n import, n8n execution, live provider request, model request or end-to-end run has been performed. The CRM upsert and backend route changes are source-only until those tests pass. No provider/model is approved; zero-cost gates remain closed; no branch is merged.


## Dashboard and local n8n handoff — source implementation (2026-12-23)

- Replaced disabled placeholder discovery inputs with a usable request builder: country, city, categories, prompt template, opportunity type, lead limit, prompt preview and JSON preview.
- The UI mirrors the exact V4 model IDs and safe two-calls-per-lead quota capacity; it only enables the run action when provider policy, local provider availability, model policy and quota preflight all pass.
- Added POST /discovery/run. It rejects malformed requests, checks the exact model allowlist, checks a locally available allowlisted provider, verifies both model quota counters and only then forwards to the fixed loopback webhook http://127.0.0.1:5678/webhook/ai-growth-os-v4/discover. The request sent to n8n forces zeroCostOnly=true and excludeRetail=true.
- V4 Node 05 now blocks if the allowlisted provider is not locally available.
- Added route tests for default-closed behavior, dashboard controls and a mocked successful handoff. Added a workflow test for Node 05's unavailable/available provider decision.

**Verification boundary:** Dashboard inline JavaScript and all 15 n8n Code node scripts passed source-level syntax compilation. Deterministic Node 05 fixtures passed in-session. No TypeScript build, route E2E execution, browser test, local n8n webhook request, import or live workflow execution has occurred. The endpoint intentionally cannot start a run while the production zero-cost policy is closed. n8n must be running and the V4 workflow imported/active after all release gates pass.


## Separate account-level quota approval (2026-12-23)

- Added `quotaVerified` to the explicit zero-cost policy. It defaults to false.
- Research task creation, direct model generation and the V4 discovery proxy now require account-level quota approval as well as provider/model approval.
- `/providers/quotas` now explicitly states that model reservations are local shared counters, not provider-confirmed account quotas, and reports `modelAccountQuotaVerified` separately.
- Dashboard readiness and n8n Node 05 now require the same approval. Local counters alone cannot enable the run button or pass workflow preflight.
- Added route and workflow regression coverage for the missing-account-quota case.

**Verification boundary:** Source edits committed. Tests have not been executed; no build, local runtime, n8n import or live API calls have occurred. Default production policy remains closed.


## CRM identity matching remediation — 2026-12-23

A source reinspection found that CRM duplicate matching compared provider-native IDs only among rows with an exactly matching business name. If a provider changed its display name while retaining the same native record ID, the CRM could create a second lead instead of enriching the existing record.

Implemented on the V4 branch:
- Candidate lookup now searches by exact business name **or** by provider-native ID metadata keys (`providerRecordId`, `placeId`, `place_id`, `osm_id`, `feature_id`).
- The final identity check still requires both the same provider name and same provider-native ID. Matching IDs from different providers cannot merge.
- Existing conservative cross-provider matching by normalized exact name+address remains.
- Name-only matches remain prohibited; businesses with the same name at different coordinates remain separate.
- Added `src/db/lead-deduplication.test.ts` covering provider ID across a name change, provider scoping, exact name/address merge, and same-name separate branches.
- Added `npm run test:crm` to the standard `npm test` chain.

Verification status:
- Source edits committed: **CONFIRMED**.
- Test coverage authored and included in npm test: **IMPLEMENTED**.
- Test execution, TypeScript typecheck, build, and Windows/local SQLite runtime: **NOT RUN** in this GitHub-only session.
- Provider and model zero-cost gates remain closed; V4 remains inactive.

## Durable V4 discovery run history and dashboard reporting — source implementation (2026-12-23)

Implemented on `feature/ai-growth-os-v4-workflow`:
- Added a SQLite `discovery_runs` table storing each V4 handoff request, processing/completed/failed status, the returned n8n report, a bounded safe failure reason, and timestamps.
- Added `GET /discovery/runs` with bounded pagination and `GET /discovery/runs/:id` for one run's full saved report.
- The `POST /discovery/run` route now creates a durable run record before calling the fixed loopback n8n webhook. If record creation fails, it sends no n8n request. HTTP failures and timeouts are recorded as failed; successful webhook reports are saved with the backend run ID returned to the caller.
- V4 Node 02 now preserves the backend-generated run ID instead of replacing it with a separate n8n execution ID, allowing the backend history record and n8n report to be correlated.
- Dashboard now shows the ten most recent runs, location, saved/read-back-verified count, provider success/no-result/failure/unavailable/blocked summary, and safe failure reason.
- Added regression coverage for successful and failed run persistence, history list/detail APIs, report/provider-outcome retention, and the dashboard history panel.

**Verification boundary:** Source changes and test cases are committed, but TypeScript typecheck, build, automated tests, Windows/SQLite runtime, browser rendering, local n8n import and real n8n execution have not been run in this session. The report is only as complete as the payload returned by n8n; no per-node n8n execution trace is being fabricated by this backend history. The production zero-cost provider/model/quota gate remains closed and V4 remains inactive.

## Provider execution safety and failure-report redaction — source implementation (2026-12-23)

- `ProviderRegistry` now sanitizes provider exception messages before both logging and returning provider-level failure outcomes. It redacts common bearer tokens and query/header-style API key, token and authorization values, then bounds the message length.
- Provider registry tests now exercise a successful provider, an empty successful response (`no_results`), an unavailable provider, a failed provider and a provider excluded by the allowlist.
- The failure fixture includes dummy API-key and bearer-token values; assertions require both to be absent from the surfaced failure report.
- Added a direct-call safety test across all nine registered production adapters: with the current default-deny configuration and test keys, each adapter must reject `search()` and make zero network calls. This protects against accidental bypass of the registry's allowlist path.

**Verification boundary:** tests have been authored and committed but not executed in this GitHub-only session. Static source inspection confirms every current production adapter reports zero configured local quota and `isAvailable() === false` in its default configuration; this is not a provider account-level billing guarantee. Zero-cost approval remains blocked pending external account/terms/quota verification and an enforceable hard stop.

## Discovery success-state accuracy — source implementation (2026-12-23)

- The discovery proxy no longer marks every HTTP-200 n8n response as a completed run. It now requires the report's explicit `status: 'completed'` before recording the run as completed and returning `success: true`.
- Reports such as `completed_with_verification_failures`, missing status, or any other non-success status are stored as failed run outcomes while preserving the full returned report for inspection.
- Added a route regression case for a partial-verification report to ensure the API and run history do not misrepresent it as fully completed.

**Verification boundary:** source and regression test are committed but not executed. This check validates the final report status only; it does not replace n8n execution evidence or independent CRM read-after-write validation.


## CRM field-level evidence foundation (2026-12-23)

- Added migration-safe `lead_field_evidence` table with one row per discovered website, email, phone, address, coordinate and social-profile value.
- Each row records provider, optional source URL, observation time, evidence scope (`field_level`, `record_level`, or `unattributed`) and verification status.
- New observations are always stored as `discovered`; provider metadata cannot self-assert `verified`.
- Field-specific source URLs take precedence. A generic provider record URL is explicitly labelled `record_level`, not field-level proof.
- Repeat CRM discoveries append distinct source observations while identical evidence rows are de-duplicated.
- Added read-only `GET /leads/:id/evidence` endpoint with bounded result limit and explicit warning that discovery evidence is not independent verification or permission to contact.
- Added database and API regression tests for candidate evidence, source scope, repeated discoveries, and the no-automatic-verification rule.
- Outreach remains blocked; no consent/ownership/deliverability workflow was added or approved.
- **Verification boundary:** code and test changes committed; automated tests, TypeScript build, SQLite runtime, dashboard/browser rendering and Windows validation have not been run in this environment.

- Existing non-deleted CRM records are backfilled idempotently from their stored values and existing discovery-source metadata; backfilled evidence remains `discovered` and `record_level`, never verified.
- The dashboard lead-detail panel now retrieves and displays field evidence, provider, source link, observation time, scope and verification status.
- Persisted evidence source URLs have user-info, fragments and common credential-like query parameters stripped before storage. Social-profile evidence accepts string URLs only; object-shaped values are not stringified into false candidates.
- Added regression coverage for legacy backfill and credential-query redaction. These tests are authored but still **not executed**.


## Contact verification and permission audit safeguards (2026-12-23)

- Added normalized `lead_contact_checks` records for email/phone candidate snapshots, status, verification method, evidence URL, reviewer, checked time and optional expiry.
- Verification records must match the lead's exact current contact value. Verified checks require a supporting HTTP(S) evidence URL and an allowed verification method; email-challenge and phone-OTP methods cannot be applied to the wrong channel.
- Contact checks are append-only at the SQLite layer. Read-back computes whether a verification still applies to the current contact value and whether it has expired.
- Added normalized `lead_permission_events` for consent grants/withdrawals, opt-outs, complaints and do-not-contact events by channel and purpose. Consent grants require a supporting evidence URL. Permission events are append-only.
- Added read-only `GET /leads/:id/contact-controls` and a CRM detail panel showing contact-check and permission-event histories.
- Caller-supplied `consentStatus` metadata is no longer trusted: new leads, updates and legacy migration force it to `not_recorded`. A caller cannot enable outreach or self-assert consent through ordinary CRM metadata.
- No public write endpoint was added for contact verification or consent records because the local API does not yet have request authentication/authorization. The database methods are internal foundations, not proof of independent verification or authenticated actor identity.
- Even after a verification or consent event is recorded, `outreachEnabled` remains false and `automationEligible` remains false. No communication is sent.
- Regression tests cover exact contact-value matching, required evidence references, secret redaction, opt-out retention, append-only protection, and invalidation after contact changes.
- **Verification boundary:** changes and tests are committed; automated tests, TypeScript build, SQLite runtime and Windows validation have not been executed.


### Follow-up policy correctness review
- Tightened the verification lookup to fetch the latest check for the exact current contact value, without a bounded scan that could miss older history.
- Corrected suppression scope: an opt-out, complaint or do-not-contact event suppresses the selected channel regardless of the descriptive purpose text recorded with that event. Consent grants/withdrawals remain purpose-specific (or explicit wildcard `*`).
- Updated the regression fixture so the opt-out's description intentionally differs from the campaign purpose; the campaign must still be suppressed.


- A verification record with a future check timestamp cannot authorize an evaluation that occurs before that timestamp. The CRM readout also marks future-dated checks as not currently applicable.
- Added regression coverage for future-dated verification and append-only protection of the outreach policy audit.


- The CRM lead-detail panel now displays the immutable outreach policy evaluation history and the exact reasons each attempted eligibility evaluation remained blocked.
- Added regression coverage confirming a consent withdrawal recorded after a matching grant blocks that channel/purpose.


## Local administrator authentication and protected API (2026-12-23)

Implemented on `feature/ai-growth-os-v4-workflow`:
- Added `src/api/admin-auth.ts` and installed its pre-handler in production server startup.
- All application API routes now require an `Authorization: Bearer <token>` header, except the health endpoint, dashboard HTML shell and token-login endpoint.
- Missing or weak administrator configuration returns HTTP 503 (fail closed); missing/incorrect bearer credentials return HTTP 401.
- The token must be at least 43 URL-safe characters. Generate it locally with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` and place it in `AI_GROWTH_OS_ADMIN_TOKEN` in the local `.env`.
- The login endpoint uses constant-time token comparison, a per-IP limit of five failed attempts per 15 minutes, no-store response headers and does not return the secret.
- The dashboard has a sign-in screen. It keeps the token only in JavaScript memory for the current tab; it does not write the token to localStorage, sessionStorage, or the repository. Reload/sign-out clears it.
- n8n server-to-server API requests must use an HTTP Bearer credential containing the same local token. Do not put the token into workflow JSON, Git, screenshots or chat.
- The backend remains loopback-only and retains Host and Origin checks. Do not expose it to a LAN or public internet.
- Added isolated authentication regression tests for missing/weak config, anonymous and incorrect credentials, successful authentication without secret disclosure, no-store headers and login rate limiting.
- Added GitHub Actions CI to run `npm ci`, `npm test`, `npm run typecheck` and `npm run build` on Node 24 for pushes and pull requests.

**Important setup dependency:** protected API routes will intentionally return 503 until the user creates a strong token in their local `.env`. The dashboard shell and health endpoint remain available to explain the setup. The n8n workflow still needs the token configured as an n8n credential before authenticated backend calls can succeed.

**Verification boundary:** changes are committed but no CI result has yet been observed. Automated tests, typecheck, production build, Windows runtime, dashboard browser rendering and n8n authenticated end-to-end execution remain NOT RUN. No secrets were created, requested, or committed. V4 remains inactive and zero-cost provider/model gates remain closed.


### n8n protected-node integration
- Updated all seven V4 HTTP Request nodes that call protected backend APIs to require n8n's Generic Credential Type / Header Auth.
- The read-only `/health` node remains unauthenticated by design.
- Added a workflow regression test to ensure the seven protected nodes retain the credential requirement and no token is embedded in workflow JSON.
- Added `docs/operations/v4-admin-auth-setup.md` with beginner-friendly local token generation, `.env` setup, dashboard sign-in and shared n8n credential instructions.
- The workflow remains inactive. The user must create the local token and one n8n Header Auth credential, then select it on the seven protected nodes after importing/updating the workflow. These local secrets cannot be configured through GitHub and must not be shared in chat.


### CI-discovered clean-checkout SQLite initialization defect (2026-12-23)
- The first GitHub Actions run successfully installed locked dependencies, then the automated test suite stopped immediately because `data/` is intentionally ignored and absent in a clean checkout; `better-sqlite3` could not open the default `data/leads.db`.
- Fixed `LeadDatabase` to create the parent directory for file-backed database paths before opening SQLite, while preserving the special `:memory:` mode.
- Added a CRM regression test that opens a database in a nested directory that does not yet exist and verifies the directory is created.
- This fixes the observed failure cause in source, but the next CI run must confirm it. The earlier run did not reach typecheck or production build.
- Dependency installation also reported 10 npm audit findings (1 moderate, 9 high). Their advisories and runtime reachability still need review; no automatic dependency upgrade was applied.


### CI-discovered Geoapify/OSM provenance parsing defect (2026-12-23)
- After the SQLite directory fix, the provider test suite advanced and exposed that the Geoapify adapter's OSM numeric ID regex was double-escaped. Valid numeric OSM IDs therefore failed the source-link check and the source evidence URL was omitted.
- Corrected the expression to match decimal OSM IDs and preserve the canonical OpenStreetMap object URL when the Geoapify record supplies a valid OSM type and ID.
- The failing regression already asserts the expected `https://www.openstreetmap.org/node/1234` evidence URL. A subsequent CI run must confirm the fix.


### CI-discovered CRM evidence expectation correction (2026-12-23)
- After the OSM provenance fix, provider tests passed and the CRM suite exposed a test fixture that changed its source URLs while asserting no new evidence rows.
- The intended persistence rule is: identical field/value/provider/source evidence is de-duplicated; a genuinely different source URL is a distinct observation and must be retained.
- Corrected the fixture to repeat the exact same sanitized source URLs for the duplicate assertion, then added a separate second-source observation assertion expecting the new provenance rows to append.
- This is a regression-test correction, not a relaxation of provenance retention. The next CI run must confirm it.


### CI-discovered OpenRouter test fixture scope defect (2026-12-23)
- Provider, Geoapify, LeadModel and CRM evidence tests now pass in CI.
- The OpenRouter comprehensive suite then exposed two test callbacks referencing an undefined `db` variable while the isolated database handle is named `testDb`.
- Corrected both quota assertions to read the isolated test database. Production model/provider gates are unchanged; this is a test-fixture scope correction.
- Next CI run must confirm the OpenRouter suite and continue through the remaining tests, typecheck and build.


### CI-discovered route fixture and browser-test environment corrections (2026-12-23)
- The route suite exposed tests that accidentally used the explicitly permissive test-only policy app when they intended to assert default-deny behavior. Those requests now use the separate production-style fail-closed app, preventing unintended mock AI calls.
- Seeded deterministic model quota rows only in the isolated route-test database so the quota display test matches its injected test policy; production model rows remain disabled.
- Updated the OSM test to assert the current public Nominatim block reason.
- Removed a dependency on an untracked `test-crawl.html` file by making the Playwright crawler test use an inline deterministic HTML fixture.
- CI now runs on Ubuntu 24.04 and installs Chromium plus OS dependencies before running browser-backed crawler/DNS tests. The README now documents `npx playwright install chromium` for local Windows setup.
- The latest CI run still needs to confirm these corrections; the previous run had 58 route tests pass and 8 fail, including these fixture/environment issues. No typecheck/build result was reached in that run.
