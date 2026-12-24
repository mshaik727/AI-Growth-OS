# AI Growth OS — Zero-Cost AI Gateway and Failover Decision

**Status:** Approved target architecture; production routing remains disabled by default.
**Scope:** Existing AI Growth OS V4 backend and its existing n8n workflow.
**Implementation branch:** `feature/ai-gateway-runtime-integration`

## Decision

All production AI work must pass through one backend-owned Internal AI Gateway. The existing n8n workflow continues to call secured AI Growth OS backend endpoints; provider credentials and provider-specific routing must never be placed in n8n workflow JSON or browser code.

The intended provider order is:

1. FreeLLMAPI (the user's local gateway at `http://127.0.0.1:31415/v1`, when locally reachable).
2. OpenRouter (official OpenRouter API adapter).
3. Google AI Studio (direct Gemini API adapter).

This order is a routing preference, not permission to use a provider or model. Each exact provider/model/account combination must independently pass the zero-cost approval gate before it can be selected.

## Mandatory safety rules

- Default deny: no provider or model is production eligible merely because a credential exists, a model name contains `:free`, or a catalogue endpoint lists it.
- No paid fallback, paid upgrade, billing-enabled retry, or silent provider substitution.
- No generation request may be sent unless the exact model has current, documented zero-cost eligibility, account quota/reset information, commercial-use approval, and billing hard-stop evidence.
- If a provider's pricing/eligibility/quota cannot be verified, that provider/model remains blocked.
- If every eligible provider is unavailable or exhausted, fail the task safely and report the reason.
- Only transient availability failures and provider rate-limit/quota-exhaustion responses may trigger failover. Authentication, policy, invalid-request, and billing/authorization errors must stop routing immediately.
- Do not fan out the same prompt to multiple providers. A single request may be attempted sequentially, with one attempt per provider and bounded timeouts.
- Reserve local application quota before dispatch. Provider-side quotas and local counters must be represented separately; local counters are not proof of provider billing limits.
- Preserve OpenRouter's official-host restriction, live pricing check, atomic quota reservation, circuit breaker, timeout/cancellation and no-upstream-fallback behavior.
- FreeLLMAPI is a gateway, not evidence that its configured upstream providers/models are free. Its production model allowlist must be independently verified.
- Claude Code remains an independent development tool and is not a production AI Growth OS dependency.
- n8n remains inactive until implementation tests pass and the owner explicitly approves activation.

## Integration shape

```text
Existing V4 n8n workflow
        |
        | secured backend request (no provider keys)
        v
AI Growth OS Internal AI Gateway
        |
        +-- Zero-cost policy + exact model registry
        +-- Provider health / circuit breakers
        +-- Shared task-level retry and quota controls
        +-- Audit metadata (provider, model, attempt, status)
        |
        +--> FreeLLMAPI adapter (loopback only)
        +--> OpenRouter adapter
        +--> Google AI Studio adapter
```

## Implementation sequence

1. Provider-neutral request/response contracts, deterministic mock tests, and adapters for FreeLLMAPI, OpenRouter, and Google AI Studio have been merged into `feature/ai-gateway-zero-cost`.
2. The gateway coordinator enforces FreeLLMAPI → OpenRouter → Google AI Studio priority and requires exact per-model approvals plus a quota reservation implementation.
3. **Implemented:** backend startup loads FreeLLMAPI, OpenRouter and Gemini credentials into adapters; credentials never create approvals. FreeLLMAPI is restricted to the loopback endpoint and exact upstream route evidence.
4. **Implemented:** SQLite stores exact provider/model approval records with required evidence fields, and atomic quota reservations. Quota counts are shared across every model on the same provider and use the strictest approved provider limit.
5. **Implemented:** research analysis and verification call the gateway; verification excludes the exact analysis model. The legacy generation endpoint also dispatches only through the gateway. No direct model-generation bypass remains in the production research/API paths.
6. **Implemented:** an authenticated, read-only `/ai-gateway/status` endpoint reports approval readiness without exposing credentials or evidence payloads.
7. **In validation:** mocked unit/integration tests, TypeScript checks, production build and workflow validation. No live generation calls are part of this phase.
8. **External evidence still required:** verify each upstream provider's current account-specific free terms, quotas, resets, commercial rights, payment/card exposure, overage rules and hard-stop behavior using authoritative evidence.
9. Keep all providers blocked until the evidence is recorded and explicitly approved; keep n8n inactive until a separate activation approval.

## Current verified facts

- OpenRouter adapter exists and wraps the existing service, which has live pricing verification, local OpenRouter quota reservation, circuit breaker, timeout/cancellation, and disabled provider fallback.
- Google AI Studio direct Gemini adapter and FreeLLMAPI loopback adapter have been implemented with mocked contract tests; neither has been approved for live generation.
- The gateway is wired into backend startup and production research/generation routes. Persistent approvals are empty by default; credentials alone do not authorize dispatch.
- SQLite approval records require exact provider/model identity, five HTTPS evidence references, verification timestamp, approver, and positive quota limits. No HTTP route is provided to enable a model.
- Quota reservations are atomic and provider-shared across models; the strictest approved daily and per-minute limits for a provider are applied to all its models.
- Research analysis prefers the legacy Qwen model ID only if that exact ID is approved; verification prefers the legacy Gemma model ID only if approved and excludes the analysis model. If a separate approved model is unavailable, verification fails rather than reusing the same model.
- `/ai-gateway/status` exposes safe readiness metadata only. Existing `/openrouter/generate` endpoint is retained for compatibility but dispatches through the gateway and requires exact persistent approval.
- FreeLLMAPI local gateway was previously reachable on `127.0.0.1:31415`; the updated `FREE_LLMAPI_API_KEY` authenticated successfully to the read-only `GET /v1/models` endpoint (HTTP 200). The alternate `FREE_LLM_API_KEY` returned HTTP 401.
- The configured public hostname `free-llm-api.com` failed DNS resolution in the user's environment. The confirmed local desktop gateway is the only endpoint approved for adapter design at this stage.
- Successful authentication and a model catalogue response do not prove upstream free eligibility or zero billing exposure.
- No provider/model approval records are enabled. The production gateway must remain closed until persistent approval and quota controls are implemented and separately reviewed.
- Existing V4 n8n workflow is present and inactive.

## Out of scope

- Activating n8n or discovery.
- Sending live model-generation requests.
- Enabling unverified models/providers.
- Changing or deleting unrelated branches, files, credentials, or project folders.
- Routing Claude Code through the production gateway.
