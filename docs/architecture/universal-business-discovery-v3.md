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
- **IMPLEMENTED IN THIS COMMIT:** new V3 workflow JSON and this specification.
- **STATICALLY DERIVED:** node routes are based on currently inspected backend route definitions.
- **NOT TESTED:** n8n import, node parameter compatibility, backend live responses, model calls, provider API access, SQLite read-back, social-link accuracy and quota lockout.
- **BLOCKED:** NVIDIA, Gemini and FreeLLMAPI direct integrations pending exact provider credentials/model configuration (redacted), backend adapter implementation and tests.
- **NOT PRODUCTION APPROVED:** zero-cost billing lockout and full end-to-end tests remain mandatory.
