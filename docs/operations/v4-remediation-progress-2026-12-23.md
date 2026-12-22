# V4 Remediation Progress — 2026-12-23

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

## Verified zero-cost LLM models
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
- The V4 AI nodes continue to use those exact IDs.
- This is a local quota ceiling. If the provider changes its rules or returns a billing/usage response inconsistent with the verified plan, stop and re-audit.

Official references:
- https://openrouter.ai/collections/free-models
- https://openrouter.ai/qwen/qwen3.8-27b:free
- https://openrouter.ai/google/gemma-4-31b-it:free
- https://openrouter.ai/pricing

## Geoapify free-plan verification
Official Geoapify sources reviewed on 2026-12-23:
- Free account and API key require no credit card.
- Free plan: 3,000 credits/day shared by all free projects in the account.
- Commercial use is permitted when Geoapify and OpenStreetMap attribution is displayed.
- Exceeding the free quota may return HTTP 429; Geoapify states the Free plan is never charged and does not become a paid subscription by itself.
- Forward geocoding costs 1 credit/request.
- Places costs 1 credit per 20 returned places.

Implementation:
- Geoapify adapter now uses the documented forward-geocoding endpoint and Places POST endpoint.
- API key is sent using `x-api-key` headers, not placed in request URLs.
- Uses a circle filter around the requested city centre.
- Maps known business categories to documented Geoapify hierarchical category keys; unknown categories fall back to `office`, not broad retail `commercial`.
- Preserves provider IDs, category tags, contact candidates, coordinates, and an OpenStreetMap evidence link when the source OSM object ID exists.
- Website and contact values remain unverified candidates.
- A conservative local cap of 300 searches/day is applied. At a maximum of 100 returned places, the documented maximum is 6 credits/search (1 geocode + 5 Places), or 1,800 credits/day, leaving headroom below 3,000.
- The adapter has offline contract tests using mocked fetch responses.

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
- A lightweight local CRM dashboard is served at `/dashboard`. It displays lead counts, provider readiness, lead search/list, source evidence, contact candidates, and CRM status editing.
- Dashboard discovery controls are intentionally disabled while the provider gate is closed.
- CRM status does not grant consent or enable outreach.

## V4 workflow
- 26 nodes remain present and inactive.
- Retail exclusion now checks a broader set of common retail terms/categories in the business name and category.
- Missing website is still reported as unknown/not checked, not proof of no website.
- Candidate website URLs from general web search are not independently verified.
- AI assessment and SEO report remain evidence-limited.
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
- Geoapify adapter correction: see commit `8950f152ab3c5163956444910f2a1706dae08bbe` and subsequent category/evidence fixes.
- OpenRouter shared quota enforcement: `ed809ff469ca09a1f339b190d56ff5db4272125e`, `8086b31cf45335a90c64f25a11ad38263651f52d`, `212bb88e1a782bf1f9f396078b0b27f8ca1a2015`.
- Exact model allowlist: `e0883ab2c609808c6118004e6282eb4f28932d09`, `ca2c3c1b6993ef4c573b4cc16d1b19647e38b25f`.
- CRM API and dashboard: `63f2ae1affa34ceff16220493dfce23ae741b645`, `efd9cfbdbf2d95230849cbe0f0197ee84de56dda`, `abb013c6693b26476f99e3b1889e6ec99c51c4bc`, `fd7441068b5282742e7c0cf04c8af303a2792432`.
