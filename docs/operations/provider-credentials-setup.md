# AI Growth OS — Search Provider Credentials Setup

## Where credentials belong

Search-provider API keys belong in the **AI Growth OS backend project's local `.env` file**, in the project root beside `package.json`.

Never put credentials in:
- n8n node parameters or workflow JSON;
- browser/frontend JavaScript;
- GitHub commits, issues, or pull requests;
- Claude Desktop or FreeLLMAPI configuration;
- screenshots, logs, or chat messages.

The backend reads `.env` when it starts. Restart the backend after changing it.

## Safe local setup

1. Open the actual AI Growth OS project folder (the one containing `package.json`).
2. Copy `.env.example` to a new local file named `.env`.
3. Add only credentials for providers you have independently reviewed.
4. Save the file and restart the backend.
5. Check provider status without displaying secret values.
6. Keep `.env` local; `.gitignore` excludes environment files except `.env.example`.

Do not edit the separate `.env` or settings used by Claude Desktop or FreeLLMAPI.

## Variables currently wired by `src/server.ts`

```dotenv
GOOGLE_PLACES_API_KEY=
GEOAPIFY_API_KEY=
BRIGHT_DATA_SERP_API_KEY=
LANGSEARCH_API_KEY=
BRIGHT_DATA_WEB_SCRAPER_API_KEY=
LOCATIONIQ_API_KEY=
TAVILY_API_KEY=
SERPAPI_API_KEY=
OPENROUTER_API_KEY=
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
```

The first eight variables are read by the backend and passed to the relevant provider adapters. OpenRouter is the only LLM adapter currently wired. NVIDIA, direct Google Gemini and FreeLLMAPI adapters are not implemented in this backend.

## Current zero-cost status — BLOCKED by design

As of the current V4 branch source:
- The backend zero-cost provider policy is hard-coded default-deny.
- The provider allowlist is empty.
- The model allowlist is empty.
- V4 is inactive.
- Adding an API key does not enable a provider or model.
- No provider's account terms, no-card eligibility, commercial permissions, quota reset, or billing hard-stop has been accepted as verified by this code.
- Local counters are application throttles only; they are not authoritative provider quotas and do not prevent provider-side billing.
- Model IDs ending in `:free` do not prove that the user's account is eligible, card-free, or protected from all billing exposure.

**Do not manually edit policy flags, allowlists, database model rows, or workflow gates to make a provider run.** A provider can only be considered after its exact account plan, API entitlement, payment-card requirements, commercial-use terms, rate limits, reset behavior, exhaustion behavior, and no-charge hard stop have been documented and independently checked. If any item is unknown, keep it blocked.

## OpenStreetMap

The backend registers an OpenStreetMap adapter without a private API key. That is not blanket permission for high-volume or commercial use of public OSM services. Endpoint-specific usage policies, attribution, rate limits, and a suitable service or self-hosted dataset must be reviewed before activation.

## Important security rules

- Never paste real keys into ChatGPT, Claude, GitHub, n8n workflow JSON, or screenshots.
- Never commit `.env`; commit only a blank, safe `.env.example`.
- Do not expose the backend beyond loopback. The current server intentionally refuses non-loopback binding because authentication and authorization are not implemented.
- If a key is exposed, revoke or rotate it with the provider.
- Never enable a paid fallback, automatic upgrade, credit purchase, or billing-based retry.
