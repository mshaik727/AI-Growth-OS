# AI Growth OS — Complete Lead Generation Workflow V2

## Import
1. Download [AI_Growth_OS_Complete_Lead_Generation_V2.json](./AI_Growth_OS_Complete_Lead_Generation_V2.json).
2. In n8n, choose **Workflows → Import from File**.
3. Import as a separate workflow. Do not replace the existing Module 1 workflow.
4. Keep it inactive until the backend checks and controlled test are complete.

## Trigger input
Send a POST request to the n8n Webhook path `ai-growth-os-v2/discover` with JSON:

```json
{
  "query": "dental clinics",
  "location": "Bengaluru, Karnataka, India",
  "category": "dental clinic",
  "limit": 20
}
```

## What the corrected workflow does
- Validates the request and creates a unique n8n execution ID.
- Checks the backend health and provider quota endpoints.
- Sends the search phrase together with the requested location to the existing ProviderRegistry. It deliberately does not pass a city name as a Nominatim/LocationIQ viewbox; those parameters require a coordinate bounding box.
- Accepts the backend's actual array response and rejects generic/category-only names, missing provider sources, and candidates without minimum location/contact evidence.
- Deduplicates conservatively using business name plus website/address or coordinates, so separate branches sharing a website are less likely to be collapsed.
- Crawls available public business websites through the backend crawler and extracts public email/phone candidates from returned `textContent`; crawl description is read from `metadata.description`.
- Persists each candidate through `POST /leads`, captures the returned database ID, retrieves that exact ID through `GET /leads/:id`, and compares all submitted lead fields plus `metadata.workflowRunId`.
- Returns an explicit no-eligible-leads result without saving category placeholders.

## Backend adapter corrections included
- OpenStreetMap now requests Nominatim `namedetails` and `extratags`, uses a real namedetails value for the business name, preserves source metadata, and no longer substitutes the first address fragment as a business name.
- OpenStreetMap coordinates are parsed and range-checked; missing or invalid coordinates remain absent instead of becoming zero.
- LocationIQ now accepts a direct array response as well as wrapped result arrays, requests name details, extracts named business names, and parses actual latitude/longitude values. The previous coordinate expression that always returned zero was removed.
- Text locations are appended to the search query. A `viewbox` is only sent when the supplied location is a four-number bounding box.

## Important provider and zero-cost constraints
- The workflow calls the backend ProviderRegistry. OpenStreetMap is registered by default. Google Places, Geoapify, Bright Data SERP, LangSearch, Bright Data Web Scraper, and LocationIQ are registered only when their respective API keys are configured.
- This does not establish that keyed providers have free access. Do not add credentials or enable paid services without independently verifying free-tier eligibility, billing/card requirements, quotas, terms, and exhaustion behavior.
- The workflow does not call `/openrouter/generate`. No verified FreeLLMAPI-only qualification route is available in the repository, so AI qualification remains explicitly unconfigured and no paid AI fallback is used.
- Provider-returned named records and exact database read-back prove data provenance/persistence, not that a business is currently operating. Review `metadata.sourceEvidence`, website crawl status, and source details before outreach.
- No API keys or credentials are embedded in the workflow.

## Backend routes used
The current repository defines `/health`, `/providers/quotas`, `/providers/search`, `/crawl`, `POST /leads`, and `GET /leads/:id` in `src/api/routes.ts`. The lead read-back is by the exact ID returned by each POST because the current backend does not expose a workflowRunId filter.

## Before first execution
- Confirm n8n can reach the backend at `http://127.0.0.1:3000`. If n8n runs on another machine/container, configure a reachable private backend address; do not expose the API publicly without authentication.
- Confirm the backend is running.
- Keep provider keys absent unless their free eligibility and zero-cost terms are verified.
- Import as a new workflow, leave inactive, and perform a controlled test only after reviewing the exact execution plan. The workflow writes leads to SQLite.
- Never send external emails, WhatsApp messages, or social posts as part of this discovery workflow.

## Verification status
- **IMPLEMENTED in GitHub:** workflow JSON and the two provider adapters were updated.
- **STRUCTURE-CHECKED:** workflow JSON parses, contains 16 nodes, and is inactive in the committed file.
- **NOT YET TESTED:** the updated TypeScript adapters have not been built or exercised against live Nominatim/LocationIQ responses; the workflow has not been imported or executed in the user's n8n instance.
- **NOT ACCEPTED FOR PRODUCTION:** runtime testing, real named-business evidence review, exact SQLite read-back in n8n, and regression tests remain required.
