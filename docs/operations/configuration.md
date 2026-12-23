# AI Growth OS — Current Configuration Reference

**Branch:** `feature/ai-growth-os-v4-workflow`  
**Status:** Current source configuration only. This document intentionally does not list settings that are merely planned or ignored by the current backend.

## Where to configure

Create a local `.env` file in the AI Growth OS backend project root, beside `package.json`, by copying `.env.example`. The current `src/server.ts` loads that file using Node's `process.loadEnvFile('.env')` when it exists.

Never commit `.env`, put credentials in n8n workflow JSON, or paste keys into chat. Do not edit Claude Desktop or FreeLLMAPI configuration for this backend.

## Variables read by the current server

### Local server

```dotenv
PORT=3000
HOST=127.0.0.1
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173,http://localhost:5678,http://127.0.0.1:5678
```

The backend intentionally accepts only loopback bind hosts (`127.0.0.1`, `localhost`, `::1`). Do not expose it to a LAN or public internet: local administrator bearer-token authentication is implemented for protected API routes. Keep the backend loopback-only; it is not designed for LAN or public exposure. Host headers and browser origins are checked against local allowlists.

### Business discovery / enrichment credentials

```dotenv
GOOGLE_PLACES_API_KEY=
GEOAPIFY_API_KEY=
BRIGHT_DATA_SERP_API_KEY=
LANGSEARCH_API_KEY=
BRIGHT_DATA_WEB_SCRAPER_API_KEY=
LOCATIONIQ_API_KEY=
TAVILY_API_KEY=
SERPAPI_API_KEY=
```

All eight values are read by `src/server.ts` and passed to their adapters in `src/api/routes.ts`. OpenStreetMap is registered without a private key, but this does not mean public OSM services are unlimited or approved for high-volume/commercial use.

### Current language-model adapter

```dotenv
OPENROUTER_API_KEY=
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
```

OpenRouter is the only language-model adapter wired into the current backend. The constructor rejects custom hosts and requires the official HTTPS endpoint.

NVIDIA, direct Google Gemini and FreeLLMAPI are not wired into this backend. Adding their credentials to `.env` will not make them work.

## Zero-cost gate status

The current production backend deliberately has:
- provider `verified=false` and an empty provider allowlist;
- model `modelsVerified=false` and an empty model allowlist;
- all model catalogue rows forced to disabled at database initialization;
- direct provider search, research-task execution and model generation blocked while the policy is closed.

No provider or model is approved. Do not manually change booleans, allowlists, database rows, workflow gates, or quota values. A key being present or an ID ending in `:free` does not establish no-card access, account eligibility, commercial permission, quota/reset behavior, or a no-charge hard stop.

Local adapter quota counters are not provider-authoritative quotas and are not a billing guarantee. Unknown pricing, card requirements, overage behavior or billing exposure means BLOCKED. No paid fallback or automatic upgrade is permitted.

See `docs/operations/provider-credentials-setup.md` for the provider review requirements.

## Variables not currently wired

Do not assume the following are active runtime settings merely because older documentation or examples mention them:
- `Qwen_MODEL`, `Gemma_MODEL`, `Qwen_TEMPERATURE`, `Gemma_TEMPERATURE`;
- `DATABASE_URL`, `LOG_LEVEL`, `NODE_ENV`;
- generic crawler/rate-limit settings not read by the current `src/server.ts`.

The current research orchestration service hard-codes its Qwen and Gemma model IDs. Those IDs are not approved for production use while the model gate is closed.

## Safe local validation

From PowerShell in the project root:

```powershell
npm ci
npm run typecheck
npm test
npm run build
```

These commands must pass in the actual Windows project folder before any workflow import or controlled runtime test. Do not include secrets in terminal output when sharing errors.
