# AI Growth OS — Complete Lead Generation Workflow V2

## Import
1. Download [AI_Growth_OS_Complete_Lead_Generation_V2.json](./AI_Growth_OS_Complete_Lead_Generation_V2.json).
2. In n8n, choose **Workflows → Import from File**.
3. Import as a separate workflow. Do not replace the existing Module 1 workflow.
4. Keep it inactive until the backend and node configuration are checked.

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

## Workflow stages
- Validate request and create a unique n8n execution ID.
- Check the existing backend health and provider quota endpoints.
- Discover through the existing `ProviderRegistry`.
- Reject blank/category-placeholder names and deduplicate candidates.
- Crawl available public business websites through the backend crawler and extract public email/phone patterns.
- Persist each candidate through `POST /leads`.
- Read each record back through `GET /leads/:id` and compare saved fields.
- Return a final execution report, including rejected candidates and verification mismatches.

## Important verified repository constraints
- The backend routes used by this workflow exist in `src/api/routes.ts`: `/health`, `/providers/quotas`, `/providers/search`, `/crawl`, `/leads`, and `/leads/:id`.
- The backend always registers OpenStreetMap. Google Places, Geoapify, Bright Data SERP, LangSearch, Bright Data Web Scraper, and LocationIQ are registered only when their respective API keys are configured. This workflow does not claim that all seven providers are active or that their access is free.
- The current backend has no verified FreeLLMAPI-only qualification route. The workflow deliberately does not call `/openrouter/generate`, because the existing route is OpenRouter-named and zero-cost compliance is not established.
- The backend `/leads` GET route does not support filtering by workflowRunId. Therefore, this workflow verifies each newly created record by the exact ID returned by its POST request.
- No API keys or credentials are embedded in this workflow.

## Before first execution
- Confirm n8n can reach the backend at `http://127.0.0.1:3000` from the n8n runtime. If n8n runs in a separate container or machine, change the base URL to a reachable backend address; do not expose the API publicly without authentication.
- Confirm the backend is running and its configured providers have independently verified free access and remaining quotas.
- Review provider result shape and import compatibility with your installed n8n version.
- Run a controlled test only after approval. The workflow writes leads to the SQLite database; it is inactive by default and has not been executed against your instance.

## Status
This is a repository-backed workflow draft built against the current committed backend routes. It is **not yet runtime-tested or accepted for production**. AI qualification and live status of keyed providers remain blocked/unverified.
