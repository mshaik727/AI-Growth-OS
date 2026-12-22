# V4 provider and model zero-cost verification register

**Last inspected:** 2026-12-23  
**Branch:** `feature/ai-growth-os-v4-workflow`  
**Policy:** default-deny. No provider or model may be enabled because a key exists, because a website advertises a free tier, or because a local counter reports remaining capacity.

This register records implementation findings only. It is **not** evidence that any provider account is free, that a key is entitled to API use, or that an account cannot incur charges.

## Approval requirements

Before a provider can be approved, retain dated evidence for the exact account and API product covering all of the following:

1. Official API endpoint, authentication method, supported request shape and response schema.
2. API access is included in the user's exact account plan; a consumer/free website plan is not enough.
3. No payment card, paid trial, pre-authorisation, paid add-on or billing-enabled project is required.
4. Exact request/credit quota, reset timezone/date, shared-account scope and rate limits.
5. Overage behaviour is a hard rejection, not chargeable overage or automatic upgrade.
6. A provider-side no-charge hard stop is available and has been configured; local counters alone do not prevent billing.
7. Commercial-use and data-retention terms permit the intended AI Growth OS use.
8. A bounded live test confirms authentication, schema parsing, data provenance and safe failure behaviour.

If any item is unknown, contradictory, or cannot be enforced, status remains **BLOCKED**. Never put real credentials, account IDs or billing details in this document or Git.

## Provider register

Runtime names below are the exact `DiscoveryProvider.name` strings used by the backend and zero-cost allowlist. Do not substitute underscore aliases.

| Runtime name | Intended role | Current code finding | Zero-cost status |
|---|---|---|---|
| `google-places` | Local business discovery | Places Text Search adapter requests place IDs, names, addresses, coordinates, types, phone and website candidates. Its own code comment identifies billing-enabled pay-as-you-go; local daily limit is zero and availability requires a positive configured limit. | **BLOCKED** — no non-billable account/API entitlement or provider-side no-charge hard stop evidenced. |
| `openstreetmap` | Geographic/business data | Public Nominatim systematic POI/business harvesting is disabled. The adapter now contains no unreachable request/parser implementation and always reports unavailable. | **BLOCKED** — do not treat public Nominatim as an unrestricted bulk discovery API. A separately permitted source/service must be assessed. |
| `geoapify` | Places discovery and geocoding | Adapter is disabled with daily limit zero. It performs geocoding and Places calls if manually configured for a test, but local counters are not provider-authoritative. | **BLOCKED** — exact account terms, card requirement, monthly credit scope, reset, overage and provider-side hard stop not evidenced. |
| `bright-data-serp` | SERP/business discovery | Adapter constructs a request under `https://brightdata.com/api/v1/serp`; daily limit zero. Endpoint, authentication and response contract have not been validated against the exact Bright Data product. | **BLOCKED** — endpoint/product mapping and all account/billing controls unverified. |
| `langsearch` | Supplementary web search | Adapter targets `https://api.langsearch.com/v1/web-search`; daily limit zero. Results are web-page candidates, not verified business listings. | **BLOCKED** — exact account API entitlement, free token allowance, reset/overage and provider-side hard stop unverified. |
| `bright-data-web-scraper` | Website enrichment | Adapter constructs a request under `https://brightdata.com/api/v1/web-scraper`; daily limit zero. Endpoint/product mapping and payload schema have not been validated against the exact product. | **BLOCKED** — endpoint/product mapping and all account/billing controls unverified. |
| `locationiq` | Address/geocoding enrichment | Current adapter uses a Nominatim-compatible search endpoint and parses OSM-style fields. This is not a validated general-purpose business discovery source. Daily limit zero. | **BLOCKED** — account/API quota and billing safeguards unverified; keep out of primary discovery until its actual role and terms are verified. |
| `tavily` | Supplementary web search | Uses the general search endpoint and labels results as unverified web-search candidates, not business listings. Daily limit zero; code notes monthly credits. | **BLOCKED** — exact workspace credit pool, reset, plan entitlement, overage and provider-side hard stop unverified. |
| `serpapi` | SERP / Google Maps search | Uses Google Maps engine and maps local results into candidate leads. Daily limit zero; code notes monthly plan and lack of a monthly account-wide hard stop. | **BLOCKED** — exact account quota, reset, overage and provider-side hard stop unverified. |

### Provider implementation rules

- All nine providers are registered so the dashboard can display their status; registration is not approval.
- Every production adapter must remain unavailable with a key alone while its configured quota is zero.
- Do not change a provider's local quota from zero to a positive value to make a workflow run.
- `ProviderRegistry.searchAllDetailed` reports each provider as succeeded, no_results, failed, unavailable or blocked. These are execution outcomes, not free-plan approval evidence.
- Web search adapters (Tavily, LangSearch and Bright Data SERP) produce candidate pages. They must not be counted as verified business records without a separate identity/evidence verification stage.
- LocationIQ must be treated as geocoding/enrichment until its business-discovery suitability is independently established.
- Missing phone/email/website values remain unknown; never fabricate them.
- A website candidate is not proof of ownership, deliverability or current operation.

## AI model register

| Model / integration | Current implementation | Zero-cost status |
|---|---|---|
| OpenRouter gateway | Current backend model adapter; production model rows are disabled by database initialization and API policy. | **BLOCKED** — no exact account-level model entitlement, no-card status, shared quota/reset, overage behaviour or hard-stop proof. |
| `qwen/qwen3.8-27b:free` | Legacy implementation dependency; exact ID is required by the current research route fixture/policy path. | **UNVERIFIED / DISABLED** — ID is not evidence of current availability or free account entitlement. |
| `google/gemma-4-31b-it:free` | Legacy implementation dependency; exact ID is required by the current research route fixture/policy path. | **UNVERIFIED / DISABLED** — ID is not evidence of current availability or free account entitlement. |
| Gemini / NVIDIA / other free model accounts | Not approved by the current production allowlist. | **UNVERIFIED / NOT ENABLED** — exact model IDs, API access, quotas, terms and billing controls must be checked first. |
| FreeLLMAPI local gateway | Used by the user for Claude tooling in a separate local setup; not currently a production AI Growth OS model adapter. | **NOT CONNECTED TO V4** — do not assume it is a drop-in model provider or a source of zero-cost model inference. |

## Current gate state

- Provider approval: **BLOCKED** (`verified=false`, empty allowlist).
- Model approval: **BLOCKED** (`modelsVerified=false`, empty allowlist).
- Account quota approval: **BLOCKED** (`quotaVerified=false`).
- Paid fallback: **PROHIBITED**.
- Workflow activation: **NOT AUTHORIZED**; V4 remains inactive.
- Local quota reservations and counters: internal throttling only; never proof of provider-side free quota or billing protection.

## Next evidence needed

For each provider/model the user actually wants to use, collect official product documentation and the user's own plan/account evidence without collecting secrets. Record the source URL, access date, exact plan/API product, card requirement, quota/reset, overage response, hard-stop configuration and commercial-use terms. Then perform only a bounded test after all no-charge protections are independently confirmed and the user authorizes it.

**Do not open the gate by editing booleans, environment variables, database rows or local quota limits.**
