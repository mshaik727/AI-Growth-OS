# AI Orchestration Architecture

**Updated:** 2026-12-23

**Project:** AI Growth OS V4-clean

## 1. Current status

> **STATUS: EXISTING OPENROUTER-BASED ORCHESTRATION IMPLEMENTED IN SOURCE; PRODUCTION EXECUTION BLOCKED BY THE DEFAULT-DENY ZERO-COST POLICY.**

The V4 source contains a two-stage research and verification pipeline using Qwen and Gemma through OpenRouter.

This must not be confused with a completed multi-provider AI Gateway.

Current implementation status:

| Capability | Status |
|---|---|
| OpenRouter API adapter | IMPLEMENTED |
| Qwen research stage | IMPLEMENTED IN SOURCE |
| Gemma verification stage | IMPLEMENTED IN SOURCE |
| Two-stage research orchestration | IMPLEMENTED IN SOURCE |
| OpenRouter live model-pricing check | IMPLEMENTED IN SOURCE |
| Application quota reservations | IMPLEMENTED IN SOURCE |
| Circuit breaker | IMPLEMENTED IN SOURCE |
| Production provider/model approval | BLOCKED |
| Google AI Studio adapter | MISSING |
| Provider-independent AI Gateway | MISSING |
| Unified multi-provider model registry | MISSING |
| Unified provider quota management | MISSING |
| Production execution of V4 workflow | NOT ACTIVE |

The existing source pipeline has passed the project's reported automated test suite. However, this does not establish live provider connectivity, account eligibility, zero-cost billing protection or production readiness.

## 2. Current provider architecture

The existing V4 AI orchestration path is:

```text
                 AI Growth OS
                      |
                      v
          ResearchOrchestrationService
                      |
                      v
             OpenRouterService
                      |
                      v
               OpenRouter API
                      |
             +--------+--------+
             |                 |
             v                 v
        Qwen Research     Gemma Verification
             |                 |
             +--------+--------+
                      |
                      v
              Research Result
```

The two model stages currently use these source-configured model identifiers:

| Model | Model identifier | Role |
|---|---|---|
| Qwen | `qwen/qwen3.8-27b:free` | Primary research and analysis |
| Gemma | `google/gemma-4-31b-it:free` | Verification |

These are configured model identifiers in the source, not proof of current provider availability, account eligibility or zero-cost access.

Do not assume that changing a model identifier or adding another API key automatically makes a model usable.

## 3. Model responsibilities

### 3.1 Qwen — Primary research

The primary research stage is responsible for:

- Processing supplied business and research records.
- Analysing available evidence.
- Identifying useful findings.
- Producing structured research results.
- Identifying unsupported or uncertain claims.
- Preserving source references and evidence.

The system must treat discovered businesses and their attributes as unverified candidates until supported by evidence.

It must never invent missing contact details, websites, addresses or other business information.

### 3.2 Gemma — Independent verification

The verification stage reviews the primary research output.

Its responsibilities include:

- Identifying unsupported claims.
- Finding missing or weak evidence.
- Detecting contradictions.
- Reviewing source quality.
- Identifying discrepancies between findings and supplied evidence.
- Recommending revision when findings are not adequately supported.

The existing source can downgrade a nominally verified result when verification findings remain unresolved.

Verification does not guarantee factual correctness. It is an additional review stage, not a substitute for reliable source evidence.

## 4. Existing research orchestration

The current source implements a two-stage process:

1. ResearchOrchestrationService submits the research request to Qwen through OpenRouterService.
2. The primary result is passed to the verification stage.
3. Gemma reviews the result and supporting information.
4. The service evaluates verification findings.
5. Results that retain unresolved issues can be downgraded to `needs_revision`.

This describes the source implementation. Production requests remain subject to the zero-cost policy and its approval requirements.

## 5. Task routing

The existing implementation is a fixed two-stage research pipeline, not a general-purpose multi-provider routing engine.

The intended responsibilities are:

| Task | Current intended model role |
|---|---|
| Business research | Qwen |
| Research analysis | Qwen |
| Research verification | Gemma |
| Research result review | Gemma |
| Multi-provider model selection | Not implemented |

Future routing should be controlled centrally by the AI Gateway rather than duplicated across individual business services.

Task routing must consider:

- Task type.
- Model capability.
- Verified model availability.
- Current zero-cost eligibility.
- Remaining provider and application quotas.
- Request limits.
- Model context requirements.
- Failure and recovery state.

The routing engine must never select a model solely because it has a `:free` suffix.

## 6. Zero-cost enforcement

Zero-cost enforcement is a mandatory system requirement.

The existing V4 backend uses a default-deny policy.

Current safeguards include:

- Provider allowlists are empty by default.
- Approved model allowlists are empty by default.
- Model pricing is checked against the OpenRouter model catalogue.
- OpenRouter generation requires the model to be marked free in the local registry.
- Live pricing verification fails closed when pricing cannot be confirmed.
- Application quota reservations use atomic database operations.
- Circuit-breaker protection is implemented.
- OpenRouter requests explicitly disable provider fallbacks.
- The implementation does not authorize paid model fallback.

### Important quota distinction

Application quotas are not the same as provider-authoritative account quotas.

Local counters do not independently prove:

- The user's actual account quota.
- The provider's quota reset schedule.
- Free-tier eligibility.
- Payment-card requirements.
- Commercial-use permissions.
- Provider-side billing protection.

A zero-cost approval requires independent verification of these conditions for the exact account, provider and model.

### Mandatory rule

If pricing, account eligibility, quota availability or billing behaviour cannot be verified, the request must stop safely.

Do not bypass the policy by editing database rows, allowlists, environment settings or workflow gates.

## 7. Failure handling and fallback policy

Failure handling must never create unexpected costs.

### Model unavailable

When a model is unavailable:

1. Record a safe diagnostic event.
2. Do not expose API keys, authorization headers or sensitive request data.
3. Return a clear unavailable or blocked status.
4. Preserve the task state and available evidence.
5. Allow a controlled retry only when policy and quota checks permit it.

### Rate limit or quota exhaustion

When a rate limit or quota limit is reached:

- Stop the affected request.
- Do not repeatedly retry in a way that consumes additional quota.
- Do not silently change to a paid model.
- Do not silently switch to another provider.
- Report that the model or provider is unavailable.
- Resume only after the relevant availability and policy conditions are verified.

### Provider isolation

A Google AI Studio failure must not automatically trigger OpenRouter.

An OpenRouter failure must not automatically trigger Google AI Studio.

A future gateway may support explicitly configured alternative providers, but only when the alternative has independently passed zero-cost approval and the routing decision is authorized.

Provider switching must be visible, auditable and policy-controlled.

**No paid fallback, automatic upgrade, credit purchase or billing-based retry is permitted.**

## 8. Future target architecture

The intended architecture separates business orchestration from AI provider integrations.

```text
                     AI Growth OS
                          |
                          v
                Internal AI Gateway
                          |
             +------------+------------+
             |                         |
             v                         v
       Task Routing              Model Registry
             |                         |
             +------------+------------+
                          |
                          v
                 Zero-Cost Enforcement
                          |
                          v
                  Provider Adapters
                     /       \
                    /         \
                   v           v
              OpenRouter   Google AI Studio
                    \         /
                     \       /
                       n8n
                Workflow Execution
```

This is a target design, not the current implementation.

### 8.1 Internal AI Gateway

The gateway is planned to become the central control point for:

- Model selection.
- Task-based routing.
- Provider adapters.
- Model capability registry.
- Pricing and eligibility verification.
- Application quota management.
- Provider usage tracking.
- Hard-stop enforcement.
- Failure isolation.
- Auditable request and response metadata.

Business services should call the internal gateway instead of directly implementing provider-specific model routing.

### 8.2 OpenRouter adapter

The existing OpenRouter integration should be preserved and migrated behind a common provider interface.

Existing pricing checks, quota reservations, circuit-breaker protections and no-fallback safeguards must not be weakened.

### 8.3 Google AI Studio adapter

The `GEMINI_API_KEY` credential is configured locally.

However, the inspected V4-clean source does not establish a direct Google AI Studio model adapter.

Required future work includes:

- Google AI Studio provider adapter.
- Secure credential loading.
- Common provider interface.
- Model registry integration.
- Current pricing verification.
- Account-specific free-tier eligibility verification.
- Quota and exhaustion handling.
- Billing hard-stop enforcement.
- Automated tests.
- Explicit production approval.

No Google AI Studio production routing is currently authorized by this document.

### 8.4 n8n integration

n8n is the independent workflow execution engine.

It should call secured AI Growth OS application endpoints for model operations.

Provider API keys must not be embedded in n8n workflow JSON.

The existing V4 workflow is present in the project but inactive. Its presence does not establish successful production execution.

### 8.5 Claude Code

Claude Code is an independent development assistant.

It is not a production AI Growth OS provider and must not become a runtime dependency.

Its development-time model routing must remain separate from production AI Gateway configuration.

## 9. Context management

Conversation and task context management are architectural considerations for future implementation.

Potential capabilities include:

- Token-aware context limits.
- Context summarisation.
- Preservation of original user requirements.
- Preservation of source evidence.
- Controlled removal of redundant content.
- Reproducible task history.

The previous document contained illustrative TypeScript for context trimming and memory preservation.

Those examples must not be treated as verified V4 runtime functionality without corresponding source inspection and tests.

Intermediate model reasoning must not be logged indiscriminately. Store only the information necessary for task traceability, debugging and audit.

## 10. Result verification and confidence

The existing research verification stage checks for evidence weaknesses, unsupported claims and contradictions.

Future confidence scoring may consider:

- Source reliability.
- Evidence completeness.
- Independent corroboration.
- Contradictions.
- Verification findings.
- Missing information.

Agreement between two models alone is not proof of truth.

A result must not be marked verified merely because two models produce similar answers.

Source evidence and unresolved discrepancies must remain available to downstream qualification and CRM workflows.

## 11. Performance and caching

Performance optimisations must preserve evidence integrity and zero-cost controls.

Potential future optimisations include:

- Bounded parallel processing.
- Request deduplication.
- Carefully scoped response caching.
- Token and latency monitoring.
- Controlled concurrency.
- Cancellation of obsolete tasks.

The previous document described a five-minute model-response cache and parallel verification examples.

Their actual implementation and test coverage have not been established by the current architecture audit. Treat them as design references until verified.

Any future cache must account for model identity, provider, prompt inputs, evidence version and policy state. Cached results must not bypass current approval or quota controls.

## 12. Monitoring and audit

The gateway should eventually provide structured operational records for:

- Task ID.
- Provider.
- Model identifier.
- Task type.
- Request status.
- Response time.
- Token usage where available.
- Application quota consumption.
- Provider quota information where authoritative.
- Retry and circuit-breaker events.
- Policy rejection reason.
- Verification status.

Security requirements:

- Never log API keys or authorization headers.
- Avoid logging unnecessary personal or sensitive data.
- Do not treat application quota measurements as provider billing records.
- Preserve enough metadata to reconstruct why a model was selected or blocked.

## 13. Testing requirements

Before production activation, testing must cover:

1. Provider credential loading without secret disclosure.
2. Model identity and pricing verification.
3. Default-deny behaviour.
4. Empty allowlist behaviour.
5. Quota reservation and concurrency.
6. Rate-limit handling.
7. Quota exhaustion.
8. Circuit-breaker opening and recovery.
9. Provider failure isolation.
10. No paid fallback.
11. No automatic provider switching.
12. Request cancellation and timeouts.
13. Verification failure handling.
14. Evidence preservation.
15. Audit logging without secrets.

Tests using mocked provider responses do not prove live account eligibility or provider billing behaviour.

Production approval requires separate evidence.

## 14. Implementation roadmap

The recommended sequence is:

| Phase | Work | Status |
|---|---|---|
| 1 | Inspect and preserve existing OpenRouter safeguards | Existing source implemented; tests reported passing |
| 2 | Define common AI provider interfaces | NOT IMPLEMENTED |
| 3 | Design internal AI Gateway | NOT IMPLEMENTED |
| 4 | Implement unified model registry | NOT IMPLEMENTED |
| 5 | Implement Google AI Studio adapter | NOT IMPLEMENTED |
| 6 | Implement central zero-cost and quota enforcement | NOT IMPLEMENTED |
| 7 | Test provider isolation and hard-stop behaviour | NOT IMPLEMENTED |
| 8 | Connect n8n through secured gateway endpoints | NOT IMPLEMENTED |
| 9 | Migrate research and verification to gateway | NOT IMPLEMENTED |
| 10 | Expand to qualification and other business workflows | FUTURE |

No implementation phase is authorized merely by documenting this roadmap.

## 15. Related documentation

- `docs/operations/configuration.md`
- `docs/operations/provider-credentials-setup.md`
- `docs/operations/v4-zero-cost-provider-model-register-2026-12-23.md`
- `docs/operations/v4-integrity-audit-2026-12-23.md`
- `docs/architecture/system-architecture.md`
- `docs/architecture/architecture-decisions.md`
- `docs/integrations/openrouter-integration.md`
- `docs/security/security-review.md`
- `docs/testing/testing-strategy.md`

---

**Architecture rule:** A configured credential is not an integrated provider. An integrated provider is not necessarily connected or tested. A tested provider is not automatically zero-cost eligible or production-approved.

All implementation and activation decisions require evidence and explicit approval.
