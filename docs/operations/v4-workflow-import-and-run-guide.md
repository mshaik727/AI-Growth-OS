# AI Growth OS V4 — Workflow Import and Run Guide

## Artifact
- Workflow: `n8n/workflows/AI_Growth_OS_Universal_Business_Discovery_V4.json`
- Webhook path: `POST /webhook/ai-growth-os-v4/discover` (after import and activation)
- Status: created on a separate branch; inactive; not runtime-tested.
- V2 and V3 files/branches are not modified by this V4 artifact.

## What V4 adds
1. Country and city request fields (country defaults to India; city is required).
2. One-to-many category expansion (up to 10 categories), with one backend search request per category.
3. Opportunity types: `website_development`, `seo_improvement`, `website_and_seo`, or `both`.
4. Evidence-aware website status: a crawl-success URL is marked verified active; an omitted website remains unknown/not checked, not “no website”.
5. Social links found in a website are marked unverified candidates; ownership is not asserted.
6. A final run report separates raw, accepted, rejected, saved/read-back-verified and website/contact-candidate counts.
7. Proposal generation remains draft-only; no email, WhatsApp, social message or phone call is sent.
8. A fail-closed zero-cost provider gate runs before any provider search.

## Important blocker — zero-cost gate
V4 expects `GET /providers/quotas` to return a verified gate contract:

```json
{
  "zeroCostGate": {
    "verified": true,
    "eligibleProviders": ["openstreetmap"]
  }
}
```

The current backend was previously inspected as returning provider quota/counter information, not this verified gate contract. Local counters and API keys do not prove a provider is free or protect against billing. Until the backend independently verifies each provider's current free terms, card/billing exposure, rate limits, quota reset and hard-stop behavior, V4 intentionally stops with `blocked_zero_cost_provider_verification` and does not call the search providers.

Do not work around this guard by editing the workflow to mark providers free. Implement and test the backend gate first. Paid-capable or unverified providers must remain disabled.

## Webhook request example

```json
{
  "country": "India",
  "city": "Bengaluru",
  "query": "businesses with website or SEO improvement opportunities",
  "categories": ["Dental clinics", "Hotels", "Restaurants"],
  "opportunityTypes": ["website_development", "seo_improvement"],
  "limit": 25,
  "enableAI": true
}
```

Retail/general retail filtering remains in the workflow. This is a category keyword filter, not a fully semantic classifier; ambiguous categories need review.

## Credential location
Never place API keys in workflow JSON, webhook request bodies, Git, browser code, or chat. Provider and model credentials belong in the AI Growth OS backend project's root `.env` file (beside its `package.json`), using the variable names in `docs/operations/provider-credentials-setup.md`. Restart the backend after changing environment variables. Do not edit Claude Desktop or FreeLLMAPI configuration for this.

Tavily and SerpAPI were previously found to be referenced by route registration but not wired through the server config. Adding their environment variables alone will not enable them until that backend gap is fixed.

## AI model limitations
The existing V3 Qwen and Gemma calls are retained through the current `/openrouter/generate` backend route. Exact model availability, endpoint compatibility, free quotas and billing behavior are not confirmed. NVIDIA, Google Gemini and FreeLLMAPI model adapters are not added by this workflow-only change. Do not treat the current model names as verified free services.

## What has and has not been tested
- IMPLEMENTED: separate V4 JSON artifact and workflow structure.
- TESTED (static): JSON parsed; all 26 node IDs are unique; all connection targets resolve; all 14 Code-node JavaScript bodies pass syntax compilation.
- UNVERIFIED: n8n import compatibility, backend endpoint response shapes, provider APIs/free quotas, model IDs/API calls, crawl behavior, database persistence and a real execution.
- BLOCKED: productive provider search until the backend zero-cost gate contract is implemented and verified.
- NOT IMPLEMENTED in this workflow: dashboard UI, persisted live job-progress API, complete CRM UI, independent discovery proving a business has no website, social profile ownership verification, NVIDIA/Gemini/FreeLLMAPI adapters, and email/WhatsApp/social/phone automation.

## Safe next step
Import V4 into the local n8n instance without activating it. Review the imported nodes and credentials, then implement the backend provider gate and model routing before any controlled test execution. Do not merge the branch or activate V4 without explicit approval.


## Beginner-friendly node labels (V4.0.1)

Every workflow node now has a two-digit sequence number and a plain-English description.

- The node title begins with its sequence number, for example `01 — Receive Discovery Request`.
- A short explanation is saved in the node's **Notes** field.
- The note is configured to show on the workflow canvas (`notesInFlow: true`).
- To read the explanation in n8n, look beneath the node title on the canvas. If your n8n layout does not show notes, select the node and read its **Notes** section in the node editor.
- The numbering follows the workflow's designed step order. Branches (such as safe-stop paths) may not execute in a simple straight line.

This is a visual/documentation update only. It does not change the node operations, API endpoints, credentials, or connections. The workflow remains inactive. Import and live execution have not been tested by this documentation update.


## V4.0.3 — Node numbering follows execution flow

The two-digit node numbers now follow the connected workflow path rather than the original canvas/file order.

- Nodes 01–24 follow the main successful route from receiving a request through the final execution report.
- Node 25 is the alternative safe-stop route when no valid named businesses are found.
- Node 26 is the alternative safe-stop route when the zero-cost provider check fails.
- Safe-stop nodes are alternatives; they do not run after the successful route in the same execution.
- Each node keeps its plain-English Notes explanation.

The node names, connection references, and expressions that refer to other node names have been updated together. This was checked for matching node/connection names in the saved workflow JSON. Actual import into n8n and runtime execution remain unverified.


## V4.0.4 — CRM handoff and communication readiness

The V4 lead-discovery workflow now writes CRM lifecycle and communication-readiness metadata into the existing SQLite-backed lead record. This is a CRM data handoff, not a completed CRM dashboard.

Each lead is initially marked:
- `crmStatus: new`
- `lifecycleStage: new`
- `communicationStatus: not_started`
- `consentStatus: not_recorded`
- `automationEligible: false`
- `outreachEligibility: blocked_pending_contact_verification_and_consent`

Email and phone values discovered from provider records or public website text are explicitly marked as unverified candidates with their evidence source. Social links extracted from a website remain unverified candidates. V4 does not infer permission to contact from a public listing or profile.

The final report now includes CRM handoff status, contact-candidate counts, automation-eligible counts, and an explicit statement that communication sending is not part of V4. Email, WhatsApp, social messaging and follow-up automations are intended to be separate workflows that read and update the same CRM records. They must verify contact ownership, platform permissions, consent/opt-out requirements and free-tier/billing constraints before sending.

## Backend zero-cost gate contract

The backend `GET /providers/quotas` response now includes an explicit `zeroCostGate` object. It is deliberately hard-coded to `verified: false` with an empty eligible-provider list until provider terms, card/billing exposure, quotas, reset behavior and hard-stop protections are independently verified. This makes the V4 stop condition explicit; it does not enable search or certify any provider as free.

## V4.0.4 verification status

- IMPLEMENTED: CRM lifecycle metadata and conservative outreach-readiness flags in the V4 workflow.
- IMPLEMENTED: explicit fail-closed `zeroCostGate` response shape in the backend quota route.
- IMPLEMENTED: final execution report fields for CRM handoff and automation eligibility.
- UNVERIFIED: TypeScript build, backend tests, n8n import, n8n execution, database round-trip with the new metadata, provider terms/free quotas, model availability and provider connectivity.
- BLOCKED: production discovery remains blocked until zero-cost provider verification is completed. Do not manually change the gate to true to bypass this.
- NOT IMPLEMENTED: CRM frontend/dashboard, model router, external contact verification, consent capture UI, and email/WhatsApp/social/phone sending workflows.

V2 and V3 workflow JSON files were not changed. V4 remains inactive.


## Zero-cost hard enforcement update

Zero cost is a mandatory financial safety rule, not an optional preference. Current backend policy is intentionally closed:
- No discovery provider is allowlisted.
- No AI model is allowlisted.
- `GET /providers/quotas` reports both provider and model verification as false.
- Direct `GET /providers/search`-backed search calls are rejected while no provider is allowlisted.
- `POST /research/tasks` is rejected unless both provider and model allowlists are explicitly verified.
- `POST /openrouter/generate` is rejected unless an AI model is explicitly verified and allowlisted.
- No paid fallback is permitted; unknown terms, card requirements, billing exposure, quotas or reset rules mean blocked.
- The V4 pre-search gate requires both a non-empty verified provider list and a non-empty verified model list.

Do not change the hard-coded closed policy to true just to make the workflow run. Future allowlisting must be based on evidence for each exact provider/model and must include free-tier terms, card requirement, commercial/API access, quota and reset, billing exposure, and an enforceable stop-before-charge mechanism. This repository update has not yet verified any provider or model as free.

Current status: IMPLEMENTED as fail-closed code guards; UNVERIFIED by backend build/tests/runtime; no provider/model is approved. V4 remains inactive.


## V4 remediation additions (2026-12-23)

### Local CRM dashboard
After the backend is built and started, run `npm run dev` from the repository root (or `npm start` after `npm run build`), then open:

- `http://127.0.0.1:3000/dashboard`

The local dashboard shows lead counts, registered provider status, the zero-cost gate, CRM lead search, source evidence and CRM lifecycle status. Discovery controls remain disabled while the provider gate is closed. Updating CRM status never grants outreach permission.

### Local validation commands
Run these from the repository root in PowerShell or the Claude Code terminal:

```powershell
npm ci
npm run typecheck
npm test
npm run build
```

Do not import or activate V4 if any command fails. Report the complete error output before changing code.

### Verified model allowlist
The backend allows only these exact OpenRouter free variants:

- `qwen/qwen3.8-27b:free`
- `google/gemma-4-31b-it:free`

The account-wide free cap is 50 requests/day and 20 requests/minute shared across free models. The backend checks the live OpenRouter `/models` catalogue before every completion and blocks if the exact model is missing or either prompt/completion price is not exactly zero. It uses only the official HTTPS OpenRouter host and rejects custom hosts/redirects. Paid model IDs and paid fallbacks are not allowed.

### Search provider status
Geoapify is the only candidate currently prepared for a first free-plan smoke test. Its adapter uses the documented Geocoding and Places APIs and has a conservative local daily throttle. The provider allowlist remains empty until the local Free project/account is confirmed and the local build/tests pass. Do not add a payment method or upgrade the Geoapify project.

Google Places, public Nominatim, Bright Data SERP/Web Scraper, LangSearch, LocationIQ, Tavily and SerpAPI remain blocked until their exact account plan, API behavior and enforceable no-charge stop are verified.

### Backend network safety
The backend must remain bound to loopback. It rejects remote bind hosts, foreign Host headers and browser Origins outside the explicit local allowlist. Do not expose port 3000 on a LAN or the public internet.


### Free-model batch sizing
V4 uses two inference calls per lead (Qwen assessment + Gemma independent review). Qwen also drafts the proposal, which Gemma reviews in the same second call; a separate proposal-generation call is no longer used. The default request limit is eight leads. Node 05 reads the shared OpenRouter daily and per-minute quota snapshot and blocks requests above current capacity before any discovery begins. Do not increase the limit to bypass the quota gate.


### Website evidence and ownership
A successful crawl only proves that a candidate URL responded. It does not prove that the URL is the business's official website or that the business owns it. V4 labels it `active_candidate_url` and keeps `websiteOwnershipStatus=unverified`. SEO reports are preliminary reviews of candidate URLs. An empty website field is never treated as proof that no website exists.


### Local credentials
The backend loads `.env` automatically using Node 24's built-in environment-file loader. Keep the real file in the project root on your computer only. Git ignores `.env*` except the committed `.env.example`. Do not paste real keys into chat or commit them.
For the first controlled V4 milestone, only prepare `GEOAPIFY_API_KEY` (from a Geoapify Free project) and `OPENROUTER_API_KEY`. Other search providers remain blocked until their no-charge plan and hard-stop behavior are verified. NVIDIA, direct Gemini and FreeLLMAPI adapters are not wired to this V4 backend yet.


OpenRouter provider-level fallback is explicitly disabled on every completion (`provider.allow_fallbacks=false`). If the selected free endpoint is unavailable, the request fails rather than retrying through another provider.
