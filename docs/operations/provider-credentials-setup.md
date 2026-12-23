# AI Growth OS — Provider Credentials Setup

**Updated:** 2026-12-23

**Project:** `D:\AI Growth OS\V4-clean`

## 1. Where credentials belong

All production provider credentials belong in the AI Growth OS backend project's local `.env` file, in the project root beside `package.json`.

Never put credentials in:

- n8n node parameters or workflow JSON;
- browser or frontend JavaScript;
- GitHub commits, issues or pull requests;
- Claude Desktop or FreeLLMAPI configuration;
- screenshots, logs or chat messages.

The backend loads `.env` when it starts. Restart the backend after changing it.

## 2. Safe local setup

1. Open the actual AI Growth OS project folder.
2. Use `.env.example` as the configuration reference.
3. Keep real credentials in the local `.env` file.
4. Add credentials only for providers that have been independently reviewed.
5. Restart the backend after configuration changes.
6. Check provider status without displaying secret values.
7. Keep `.env` local and excluded from Git.

Do not modify Claude Desktop or FreeLLMAPI settings when configuring production backend credentials.

## 3. Business discovery and enrichment credentials

The current backend configuration reads these provider variables:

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

These credentials are used by the corresponding business discovery and enrichment integrations.

OpenStreetMap is registered without a private API key. Its public services still have usage policies and restrictions.

Credential presence does not establish provider eligibility, commercial permission or zero-cost operation.

## 4. AI provider credentials

### 4.1 OpenRouter

```dotenv
OPENROUTER_API_KEY=
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
```

**Credential status:** Configured locally.

**Application integration:** IMPLEMENTED.

The current backend reads the OpenRouter credential and constructs `OpenRouterService`.

Existing safeguards include:

- Official HTTPS OpenRouter endpoint enforcement.
- Free-model eligibility checks.
- Live model-pricing verification.
- Database-backed atomic quota reservations.
- Circuit breaker and half-open recovery protection.
- Request timeout and cancellation handling.
- No automatic provider fallback.
- Fail-closed behaviour when pricing cannot be verified.

These safeguards must be preserved during the future AI Gateway migration.

The existence of a `:free` model identifier is not sufficient proof of account eligibility or zero billing exposure.

### 4.2 Google AI Studio

```dotenv
GEMINI_API_KEY=
```

**Credential status:** Configured locally by the project owner.

**Application integration:** MISSING / NOT IMPLEMENTED in the inspected V4-clean application source.

The Gemini credential has been added to the local environment configuration. However, the current backend does not yet have a confirmed direct Google AI Studio provider adapter.

The following work remains necessary:

- Google AI Studio API adapter.
- Common provider interface.
- Model registry integration.
- Live or otherwise authoritative pricing verification.
- Account-specific free-tier eligibility verification.
- Application quota enforcement.
- Provider error and exhaustion handling.
- Zero-cost policy integration.
- Automated tests using mocked provider responses.

Do not send production requests through this credential until the integration and safeguards have been implemented and approved.

### Google AI Studio eligibility checklist

Before enabling any Gemini model, independently verify:

1. Exact model ID and API availability.
2. Current input and output pricing.
3. Account-specific free-tier eligibility.
4. Payment card requirements.
5. Request and token quotas.
6. Rate limits.
7. Quota reset behaviour.
8. Overage and billing behaviour.
9. Commercial-use terms.
10. Reliable hard-stop behaviour when free limits are exhausted.

If any critical item is unknown, the model remains BLOCKED.

### 4.3 FreeLLMAPI

FreeLLMAPI is not part of the V4-clean production runtime architecture.

It must not become a production dependency without a separate architecture decision and explicit approval.

Claude Code's development-time model routing must remain independent of AI Growth OS production model routing.

## 5. Current AI architecture status

| Component | Current status |
|---|---|
| OpenRouter adapter | IMPLEMENTED |
| OpenRouter research integration | IMPLEMENTED |
| Gemini local credential | CONFIGURED |
| Google AI Studio adapter | MISSING |
| Provider-independent AI Gateway | MISSING |
| Central model registry | Existing OpenRouter-specific registry; unified registry not implemented |
| Unified multi-provider quota management | MISSING |
| Central zero-cost enforcement across providers | MISSING |
| n8n V4 workflow | Present but inactive |

The intended architecture is:

```text
                  AI Growth OS
                       |
                 Internal AI Gateway
                       |
             Central Model Registry
                       |
              Zero-Cost Enforcement
                       |
              Provider Adapters
                 /         \
                /           \
           OpenRouter    Google AI Studio
                \           /
                 \         /
                   n8n
             Workflow Engine
```

This is a proposed target architecture, not an implemented system diagram.

n8n must communicate with AI Growth OS through secured application APIs. Provider credentials must not be embedded in workflow JSON.

Claude Code remains an independent development assistant.

## 6. Current zero-cost status

The existing V4 backend uses a default-deny zero-cost policy.

Current safeguards include:

- Empty provider allowlist by default.
- Empty approved model allowlist by default.
- Model catalogue rows disabled during database initialization.
- Research and generation blocked while policy requirements are unmet.
- Live OpenRouter model-pricing verification.
- Local atomic application quota reservations.
- No paid fallback or automatic upgrade.

Important distinctions:

**Application quota:** A limit enforced by AI Growth OS.

**Provider quota:** A limit confirmed by the provider for the actual account.

**Zero-cost eligibility:** Verified eligibility for the exact model and account.

**Billing protection:** Confirmed behaviour that prevents unexpected charges.

Local quota counters are not provider-authoritative quotas and are not a billing guarantee.

No model should be enabled until its pricing, account eligibility, payment requirements, commercial terms, quota behaviour and billing exposure have been verified.

Never manually modify policy flags, allowlists, database rows or workflow gates to bypass these safeguards.

## 7. Credential rotation and security

- Never expose API keys in chat, source code, Git commits, screenshots or logs.
- Never commit `.env`.
- Keep `.env.example` free of real credentials.
- Use separate credentials for separate applications where supported.
- Rotate exposed credentials immediately through the provider's official console.
- Prefer controlled rotation: create the replacement credential, update the local configuration, verify the integration, and revoke the old credential.
- Do not assume automatic key rotation is supported by every provider.
- Never log complete authorization headers or secret values.
- Do not store provider credentials in frontend code or n8n workflow JSON.

Keep the backend bound to loopback addresses. The current server implements administrator bearer-token authentication and local Host/Origin restrictions; these do not make public or LAN exposure safe.

If a credential is exposed, revoke it and assess any possible unauthorized usage.

## 8. OpenStreetMap

The backend registers an OpenStreetMap adapter without a private API key.

This is not blanket permission for high-volume or commercial use of public OSM services.

Review endpoint-specific usage policies, attribution, rate limits and suitable service arrangements before activation.

## 9. Provider approval procedure

A provider must pass all of the following before production activation:

1. Credential configured securely.
2. API connectivity verified.
3. Exact service and model identified.
4. Pricing independently verified.
5. Account-specific free-tier eligibility verified.
6. Card and billing requirements checked.
7. Provider quota and reset behaviour documented.
8. Commercial-use terms reviewed.
9. Application hard-stop tested.
10. Failure and recovery behaviour tested.
11. Explicit approval obtained.

A configured credential alone is never sufficient.

## 10. Related documentation

- `docs/operations/configuration.md`
- `docs/operations/v4-zero-cost-provider-model-register-2026-12-23.md`
- `docs/architecture/ai-orchestration.md`
- `docs/architecture/system-architecture.md`
- `docs/integrations/openrouter-integration.md`
- `docs/security/security-review.md`

---

**Documentation rule:** Configured, integrated, connected, verified, zero-cost eligible and production-approved are separate states. Record each independently.
