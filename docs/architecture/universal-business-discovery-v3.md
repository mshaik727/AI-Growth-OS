# AI Growth OS — Universal Business Discovery V3

## Purpose
This is a separately named V3 workflow derived from the existing V2 workflow. V2 is preserved. Import V3 as a new workflow and keep it inactive until backend/provider prerequisites and controlled tests are complete.

## Included discovery sources
The workflow uses the existing backend ProviderRegistry. Its adapters in the repository cover:
- Google Places
- OpenStreetMap
- Geoapify
- Bright Data SERP
- LangSearch
- Bright Data Web Scraper
- LocationIQ
- Tavily
- SerpAPI

Provider keys are read by the backend from its existing environment configuration. No credentials are embedded in this workflow. A provider appearing in the registry does not prove the account is zero-cost or protected from billing.

## V3 workflow changes
- New webhook path: `ai-growth-os-v3/discover`.
- Retail-only category filter in the normalization stage. This is a category-string filter, not a perfect semantic classifier; ambiguous mixed businesses need review.
- Retains candidates without websites when they have sufficient address or coordinate evidence.
- Empty website is classified as `unknown`, not as confirmed no-website.
- Extracts social-profile URLs only from links present in the crawled business website HTML and stores them in lead metadata.
- Changes deduplication to business name plus address, or name plus coordinates, rather than website hostname alone; separate branches sharing a domain are not automatically merged.
- Adds Qwen research/scoring and Gemma independent assessment calls using the existing backend `POST /openrouter/generate` route.
- Persists the AI output and social-profile candidates in existing flexible lead metadata.
- Keeps SQLite save and exact lead read-back verification.
- Manual execution and execution progress saving remain enabled; workflow is inactive by default.

## AI model integration status
### Wired in this V3 workflow through existing backend route
- OpenRouter Qwen: `qwen/qwen3.8-27b:free`
- OpenRouter Gemma: `google/gemma-4-31b-it:free`

These IDs are inherited from the current repository research orchestration service. Runtime availability, model catalogue status and free quota must be confirmed. The backend service rejects models not ending in `:free` or not registered as free in its database.

### Not yet wired — backend adapter required
- NVIDIA model API
- Google Gemini API
- FreeLLMAPI gateway

The current backend has no verified routes/adapters for these providers. This V3 workflow deliberately does not call invented endpoints or assume model IDs, request schemas, or API key names. Add these only after inspecting the user's redacted provider/model list and implementing tested backend adapters with a shared zero-cost policy.

## Zero-cost safety limitation — important
The current provider registry's `/providers/quotas` endpoint reports provider quota information, but the repository does not yet prove hard billing lockout for every external provider. API keys alone do not prove a zero-cost plan. Before activating V3:
1. Verify each provider's exact free plan, card/billing requirements, commercial terms and quota behavior.
2. Implement a backend allowlist of explicitly approved zero-cost providers.
3. Enforce pre-request quota reservation and hard stop on quota exhaustion.
4. Disable providers with auto-billing or unverified billing exposure.
5. Add provider-by-provider usage records and tests.
6. For OpenRouter, confirm the model catalogue entry is marked free and its quota is reserved before every request; no paid model ID is allowed.

## Trigger payload
```json
{
  "query": "businesses",
  "location": "Bengaluru, Karnataka, India",
  "category": "",
  "limit": 20
}
```

Use a focused query for better provider results (for example, `professional services`, `healthcare clinics`, `hotels and restaurants`, or `manufacturers`). The current backend search route accepts one query per request; true city-wide multi-category fan-out requires a backend/workflow enhancement and is not claimed by this V3 file.

## Existing backend routes used
- `GET /health`
- `GET /providers/quotas`
- `GET /providers/search`
- `POST /crawl`
- `POST /openrouter/generate`
- `POST /leads`
- `GET /leads/:id`

## Import and test
1. Import this JSON as a new workflow; do not overwrite V2.
2. Leave inactive.
3. Confirm backend is reachable at `http://127.0.0.1:3000`.
4. Confirm configured providers and OpenRouter free model catalogue/quota.
5. Execute a small test batch only after confirming free billing exposure is disabled.
6. Inspect each node's execution output, especially provider search, Qwen, Gemma, crawler, SQLite save and read-back.
7. Confirm the saved lead metadata contains social profile candidates and AI assessments.
8. Do not contact leads automatically.

## Verification classification
- **IMPLEMENTED IN THIS COMMIT:** V3 workflow JSON and this specification; 22 workflow nodes, including evidence-based preliminary SEO reporting and human-reviewed proposal drafting.
- **STATICALLY VERIFIED:** workflow JSON parses; all 11 Code-node JavaScript bodies pass JavaScript syntax compilation; all connection targets resolve; proposal drafting is connected after SEO reporting and before persistence; workflow remains inactive.
- **STATICALLY DERIVED:** node routes are based on currently inspected backend route definitions.
- **NOT TESTED:** n8n import, node parameter compatibility, backend live responses, model calls, provider API access, SQLite read-back, proposal quality, social-link accuracy and quota lockout.
- **BLOCKED:** NVIDIA, Gemini and FreeLLMAPI direct integrations pending exact provider credentials/model configuration (redacted), backend adapter implementation and tests.
- **NOT PRODUCTION APPROVED:** zero-cost billing lockout and full end-to-end tests remain mandatory.


## Automated SEO report (V3 enhancement)
Every discovered business with a website receives a preliminary, evidence-based SEO report stored in `lead.metadata.seoReport`. The report includes crawl status, page title, meta description, H1/H2 counts, image alt-text coverage, canonical URL, viewport meta tag, and internal/external link counts when available from crawler HTML/response. Checks are marked pass, review, unknown, not checked, not measured, or not applicable. It also carries AI-generated SEO summary, technical issues, on-page/content recommendations and priority actions when the model returns valid structured JSON.

Businesses without a verified website receive a `website_development_opportunity` report instead. This is not represented as an SEO audit and does not claim that the business definitely has no website.

### SEO report limitations
- Preliminary crawl-based audit, not a complete technical SEO audit.
- Page speed, Core Web Vitals, Google indexation, rankings, backlinks and full mobile usability are explicitly not measured unless a future verified integration supplies evidence.
- The report is stored in flexible lead metadata; dashboard report viewer/export and a dedicated report API are still required.
- AI-generated recommendations require schema validation and human review.

### New workflow node
- **Build and Attach SEO Audit Report:** combines observed crawl evidence with the AI assessment, creates either a preliminary SEO audit or a website-development opportunity report, and attaches it before database persistence.


## Human-reviewed proposal drafting stage (V3 enhancement)
Two nodes now run after the preliminary SEO/development-opportunity report and before lead persistence:
- **Generate Draft Website & SEO Proposal:** asks the currently configured Qwen model for an evidence-grounded draft. Existing website leads receive an SEO/website-improvement angle; leads without a verified website receive a conditional website-development angle. The prompt forbids invented pricing, timelines, rankings, guarantees, testimonials and contact details.
- **Attach Proposal Draft to Lead:** stores the parsed draft in `lead.metadata.proposalDraft`, with `sent:false` and `approvalRequired:true`. Invalid JSON is retained as raw draft text and flagged for human review.

This is **draft generation only**. It does not send email, WhatsApp or social messages and does not contact a business. A human must verify the evidence, edit the draft and separately approve any future outreach workflow.

## Recommended next engineering stages (not claimed implemented)
1. Add a dashboard request builder for country, city and multiple business categories, plus backend category fan-out with bounded concurrency.
2. Add strict provider allowlisting, per-provider quota reservation and hard zero-cost lockout before any paid-capable request.
3. Add contactability and source-evidence gates after enrichment; keep records without a verified contact channel in a review queue rather than calling them outreach-ready.
4. Improve deduplication using verified domain, normalized phone, social profile and address signals, with collision review for same-name businesses.
5. Add verified external social-profile discovery and business-ownership checks; current crawl-based profile links remain candidates only.
6. Add a typed AI model router with provider-specific adapters only after each provider's free access, model ID, request schema and billing behavior are verified. Qwen/Gemma calls currently use the existing OpenRouter backend route; NVIDIA, direct Gemini and FreeLLMAPI are not integrated here.
7. Add measured performance/Core Web Vitals, indexation, ranking and backlink integrations only when their data sources and free terms are verified.
8. Add a dashboard report/proposal viewer and human approval queue. Proposal drafts must never be auto-sent.
