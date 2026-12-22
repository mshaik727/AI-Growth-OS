# AI Growth OS — Search Provider Credentials Setup

## Where credentials belong

Search-provider API keys belong in the **backend project's local .env file**, in the repository/project root beside package.json. They do not belong in:
- n8n node parameters or workflow JSON;
- frontend/browser JavaScript;
- GitHub commits or issues;
- Claude Desktop MCP configuration;
- screenshots or chat messages.

The backend reads environment variables when it starts. Restart the backend after changing .env so it reloads the values.

## Safe local setup

1. Open the actual AI Growth OS project folder on your computer (the folder containing package.json).
2. If .env does not exist, copy .env.example to a new file named .env.
3. Open the local .env in a text editor.
4. Enter only keys for providers whose free plan and billing behavior you have personally verified.
5. Save the file and restart the AI Growth OS backend.
6. Check the backend provider status/quota endpoint and logs without exposing key values.
7. Never upload .env to GitHub. The repository .gitignore excludes .env; keep that protection.

Do not edit the .env file used for Claude Desktop or FreeLLMAPI. This is a separate backend project configuration file.

## Variables currently declared by .env.example and read by src/server.ts

```dotenv
GOOGLE_PLACES_API_KEY=
GEOAPIFY_API_KEY=
BRIGHT_DATA_SERP_API_KEY=
LANGSEARCH_API_KEY=
BRIGHT_DATA_WEB_SCRAPER_API_KEY=
LOCATIONIQ_API_KEY=
```

These are the exact names currently wired from the server environment into the provider registry. OpenStreetMap is registered without a private API key in the current code.

## Provider wiring gap

Tavily and SerpAPI provider classes exist, and src/api/routes.ts checks config.TAVILY_API_KEY and config.SERPAPI_API_KEY. However, the inspected src/server.ts config object does not currently define or read those two environment variables. Therefore adding those names to .env alone will not make them work. The backend wiring and .env.example must be updated and tested first.

Do not assume any provider is free just because the code has a dailyLimit counter. Those counters are local application counters, not verified provider entitlements and not a billing lockout.

## AI model key

The current .env.example also includes:

```dotenv
OPENROUTER_API_KEY=
```

That is for the current OpenRouter model route, not for the business-search providers. FreeLLMAPI, NVIDIA and direct Gemini integrations are not confirmed by this template. Do not invent variable names or endpoints for those providers.

## Important security rules

- Never paste real keys into ChatGPT, Claude, GitHub, n8n workflow JSON or screenshots.
- Never commit .env. Only commit .env.example with blank values and safe descriptions.
- Use separate keys for development and production where possible.
- If a key is exposed, revoke/rotate it in the provider account.
- Do not enable a provider until free access, card/billing requirements, rate limits and quota exhaustion behavior are verified.
- The future dashboard should show configured/not configured and provider status, never reveal the secret itself.
