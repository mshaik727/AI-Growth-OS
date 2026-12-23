# AI Growth OS — Current Configuration Reference

**Branch:** `feature/ai-growth-os-v4-workflow`

**Status:** Updated 2026-12-23. Documents the current application configuration and locally configured AI credentials. Configuration does not imply provider integration or account eligibility.

## 1. Where to configure

Create a local `.env` file in the backend project root, beside `package.json`, using `.env.example` as the starting point.

The current `src/server.ts` loads `.env` using Node's `process.loadEnvFile('.env')` when it exists.

Never commit `.env`, place credentials in n8n workflow JSON, or share API keys in chat.

## 2. Local server configuration

```dotenv
PORT=3000
HOST=127.0.0.1
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173,http://localhost:5678,http://127.0.0.1:5678
```

The backend intentionally accepts only loopback bind hosts (`127.0.0.1`, `localhost`, `::1`).

Keep the backend loopback-only. It is not designed for LAN or public exposure. Protected API routes use local administrator bearer-token authentication. Host headers and browser origins are checked against local allowlists.

## 3. Business discovery and enrichment credentials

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

These eight variables are read by `src/server.ts` and passed to provider adapters in `src/api/routes.ts`.

OpenStreetMap is registered without a private key. This does not mean public OSM services are unlimited or approved for high-volume or commercial use.

## 4. AI provider credentials and integration status

### OpenRouter

Environment variable:

```dotenv
OPENROUTER_API_KEY=
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
```

**Status: Existing application integration.**

The current backend loads the OpenRouter credential and constructs `OpenRouterService`.

The service enforces the official HTTPS OpenRouter endpoint. Existing model-pricing verification, free-model checks, quota reservations, circuit-breaker and no-fallback protections must be preserved during future changes.

### Google AI Studio

Environment variable configured locally:

```dotenv
GEMINI_API_KEY=
```

**Credential status:** Configured locally by the project owner; the secret value has not been inspected or exposed in this documentation.

**Application integration status: NOT IMPLEMENTED / NOT CONFIRMED.**

The current V4-clean `src/server.ts` configuration and inspected application source do not establish a direct Google AI Studio adapter.

Adding `GEMINI_API_KEY` to `.env` does not automatically integrate Gemini into the application.

A Google AI Studio adapter, model registry integration, quota enforcement and zero-cost eligibility checks are required before the backend can use this credential.

Do not enable Gemini models until current pricing, account-specific free-tier eligibility, API availability, quota limits, reset behaviour, billing exposure and commercial-use terms have been independently verified.

### FreeLLMAPI

FreeLLMAPI is not part of the V4-clean production runtime architecture.

Do not make the production application dependent on FreeLLMAPI without a separate architecture decision and explicit approval.

## 5. Current AI architecture

The current application uses `OpenRouterService` as its language-model integration.

`ResearchOrchestrationService` uses the configured Qwen research model and Gemma verification model through that service.

There is not yet a confirmed provider-independent Internal AI Gateway.

The intended future architecture is:

- AI Growth OS: central business application.
- Internal AI Gateway: model registry, provider adapters, routing and zero-cost enforcement.
- OpenRouter: provider adapter.
- Google AI Studio: planned direct provider adapter.
- n8n: independent workflow execution engine.
- Claude Code: independent development assistant, not a production dependency.

This is a target architecture, not a statement that these components are already implemented.

## 6. Zero-cost gate and billing protections

The current production backend deliberately starts with:

- Provider `verified=false` and an empty provider allowlist.
- Model `modelsVerified=false` and an empty model allowlist.
- Model catalogue rows disabled during database initialization.
- Direct provider search, research-task execution and model generation blocked while the policy is closed.

No provider or model is currently approved for production use merely because an API key exists or a model ID ends in `:free`.

Before enabling any model, verify:

1. Exact model pricing, including input and output.
2. Account-specific free-tier eligibility.
3. Whether a payment card is required.
4. Provider rate limits and quota limits.
5. Quota reset behaviour.
6. Overage and billing behaviour.
7. Commercial-use terms.
8. Reliable hard-stop behaviour when free limits are exhausted.

Application-maintained quota counters are not provider-confirmed account quotas and are not a billing guarantee.

Unknown pricing, account eligibility, card requirements or billing exposure means BLOCKED.

No paid fallback, automatic upgrade or silent provider switching is permitted.

Never manually change policy booleans, allowlists, database rows, workflow gates or quota values to bypass these protections.

See `docs/operations/provider-credentials-setup.md` and `docs/operations/v4-zero-cost-provider-model-register-2026-12-23.md` for provider verification requirements.

## 7. Variables not currently wired

Do not assume the following are active runtime settings without confirming their use in the current source:

- `GEMINI_API_KEY` — locally configured credential; direct Google AI Studio integration is not established.
- `Qwen_MODEL`, `Gemma_MODEL`, `Qwen_TEMPERATURE`, `Gemma_TEMPERATURE`.
- `DATABASE_URL`, `LOG_LEVEL`, `NODE_ENV`.
- Generic crawler and rate-limit settings not read by the current server.

The research orchestration service currently hard-codes its Qwen and Gemma model IDs. Those IDs are not approved for production use while the model gate is closed.

## 8. Safe local validation

From PowerShell in the project root:

```powershell
npm ci
npm run typecheck
npm test
npm run build
```

These commands are validation instructions, not evidence that the commands have been run successfully in the current session.

Do not include secrets in terminal output when sharing errors.

---

**Documentation rule:** Keep credentials configured, application integration, provider connectivity, zero-cost eligibility and production approval as separate statuses. Never infer one from another.
