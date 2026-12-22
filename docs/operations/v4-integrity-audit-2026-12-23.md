# V4 Integrity Audit — 2026-12-23 (initial snapshot)

> Superseded by the remediation work recorded in [v4-remediation-progress-2026-12-23.md](v4-remediation-progress-2026-12-23.md). Use that newer report for current provider/model eligibility, CRM/dashboard implementation, security changes and remaining blockers.

## Scope and safety
- Repository: `mshaik727/AI-Growth-OS`
- Branch inspected and updated: `feature/ai-growth-os-v4-workflow`
- Workflow: `n8n/workflows/AI_Growth_OS_Universal_Business_Discovery_V4.json`
- V2 and V3 were not modified.
- No branch was merged.
- V4 remains inactive.
- No provider/model was approved or added to the zero-cost allowlist.
- No live workflow execution, provider request, or model request was performed.

## Confirmed intact
- V4 workflow JSON is present at the expected path.
- 26 numbered nodes are present, each with a plain-English note.
- Workflow has an explicit zero-cost provider + model gate and safe-stop branch.
- Lead persistence and exact read-back verification nodes are present.
- CRM lifecycle and outreach eligibility metadata remain in the workflow.
- Communication sending is not part of V4.
- Current Git ignore rules exclude the local environment file.

## Changes made in this audit
1. `src/server.ts`
   - Added environment wiring for Tavily and SerpAPI, which route registration already expected.
   - Added `OPENROUTER_API_KEY` and `OPENROUTER_BASE_URL` to backend configuration.
   - Changed the default bind host to `127.0.0.1` to match the local n8n workflow URLs and keep the backend loopback-bound by default.
2. `src/api/routes.ts`
   - Passed the configured OpenRouter base URL into the existing OpenRouter service.
3. `.env.example`
   - Added the missing Tavily and SerpAPI variables.
   - Removed unsupported claims that specific model IDs, request quotas, no-card access, or zero billing were guaranteed.
   - Explicitly documented that NVIDIA, Gemini and FreeLLMAPI adapters are not yet integrated in this V4 backend.
   - Clarified that an API key does not approve a provider or open the zero-cost gate.
4. `src/db/index.ts`
   - Disabled the legacy Qwen/Gemma model rows: they are no longer seeded as verified-free models and their assumed local quotas are zeroed on database initialization.
   - This also disables previously-created local rows for those exact legacy IDs. It does not verify or approve any replacement model.
5. `.gitignore`
   - Changed environment-file exclusion to ignore `.env*` while explicitly keeping `.env.example` tracked.

## Findings still blocking productive operation

### 1. Zero-cost verification remains closed — BLOCKED
The backend zero-cost policy is hard-coded closed with empty provider and model allowlists. This is intentional. Supplying API keys alone cannot open it. Each exact provider and model still needs evidence for API/free-tier eligibility, card requirements, billing exposure, commercial terms, quotas/reset behavior and enforceable stop-before-charge behavior. No provider or model has been verified by this audit.

### 2. LLM provider support is incomplete — MISSING
The current route supports the existing OpenRouter adapter only. The Qwen and Gemma model IDs in V4 are legacy/unverified and must not be assumed to exist or be free. Their legacy database records are now disabled (`is_free=0`, local limits zero) until exact model verification and a controlled allowlist exist. NVIDIA, Google Gemini and FreeLLMAPI adapters, model discovery and quota enforcement are not implemented here.

### 3. Provider quota counters are not provider billing safeguards — BLOCKED
The provider adapters maintain local counters/default limits. These are not authoritative provider quotas and cannot prove that a paid request will not occur. A proper provider-specific hard-stop policy is still required before enabling any provider.

### 4. Business website absence is not independently established — MISSING
A missing website field is correctly treated as unknown/potential opportunity, not proof that the business has no website. V4 does not yet perform a separate verified website-absence discovery process.

### 5. CRM is a data API, not a complete CRM product — PARTIAL
The SQLite lead store and read-back path exist. A full CRM dashboard, lead lifecycle management UI, contact verification UI, consent/opt-out capture and campaign management UI are not part of V4.

### 6. Contact and social verification remain incomplete — BLOCKED
Extracted email/phone values and social URLs remain candidates. They are not proof of ownership, deliverability, or permission to contact. V4 correctly keeps `automationEligible=false`; this must not be relaxed without verification and consent controls.

### 7. Dashboard and execution progress UI are not included — MISSING
The V4 artifact is an n8n workflow. It does not implement the complete dashboard, cascading prompt interface, persistent live progress stream, or unified campaign/reporting UI.

### 8. Security review still required before network exposure — BLOCKED
The backend is now loopback-bound by default. The inspected routes include lead CRUD and crawl endpoints without application-level user authentication, and CORS is permissive. Do not expose the backend on a LAN or public interface until authentication, authorization, CORS and crawler SSRF controls have been reviewed and tested.

## Validation status
- CONFIRMED: repository files and branch were fetched from GitHub.
- CONFIRMED: workflow is inactive and has 26 numbered nodes.
- IMPLEMENTED: environment wiring corrections and safer environment-file ignore pattern listed above.
- NOT TESTED: TypeScript typecheck/build, automated tests, backend startup, n8n import, n8n runtime, database round-trip, provider connectivity, LLM connectivity, free-tier terms and billing behavior.
- BLOCKED: productive search and AI execution until exact provider/model zero-cost verification and hard-stop implementation are complete.

## Required next engineering sequence
1. Run local typecheck and test suite; fix failures before n8n import.
2. Audit every provider adapter's endpoint, request parameters, response parsing, source evidence, rate limiting and SSRF implications.
3. Implement a documented provider/model verification registry and enforce exact allowlists at every external-call entry point. Keep default deny.
4. Add safe provider/model connectivity tests that cannot incur paid usage; do not use live calls until zero-cost eligibility is proven.
5. Import V4 into local n8n while inactive and inspect node compatibility.
6. Run controlled tests with mocked/local fixtures first; then a small real search only after the zero-cost gate is legitimately open.
7. Build the dashboard and full CRM UI as separate connected modules.
8. Keep outbound communication in separate CRM-connected workflows, with contact ownership, consent/opt-out and platform permission checks.

## Commit references
- Backend environment wiring: `fef57c33d8a0547f056e5c08e0abed2376b418c0`
- OpenRouter base URL wiring: `6c24d364719794f8a48668272b2b55afb1cd6cb6`
- Corrected environment template: `452f7163ec197b414c099b4d47b7b31108633331`
- Environment ignore hardening: `cd158e2dad2df72959bb66049185e655a7996345`
- Disable unverified legacy model records: `c9c407ece5bb36a2467d45343728b49d725bbec4`
