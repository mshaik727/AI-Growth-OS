# AI Model Roles

**Verification snapshot:** 2026-12-17  
**Scope:** Current Phase 1 runtime behavior on `fix/phase1-safety-hardening`. Provider availability, price and terms can change and must be rechecked before use.

## Current runtime assignments

| Model | Runtime model ID | Actual application role | Cost control |
|---|---|---|---|
| Qwen3.8 27B | `qwen/qwen3.8-27b:free` | Primary research analysis | Explicit free-model allowlist and shared application quota |
| Gemma 4 31B Instruct | `google/gemma-4-31b-it:free` | AI quality review of aggregate analysis | Explicit free-model allowlist and shared application quota |

The runtime model IDs are compile-time constants in `src/services/ResearchOrchestrationService.ts`. Older references to `Qwen_MODEL` or `Gemma_MODEL` environment variables do not control runtime selection.

Official model references:
- [Qwen3.8 27B free variant](https://openrouter.ai/qwen/qwen3.8-27b%3Afree)
- [Gemma 4 31B free variant](https://openrouter.ai/google/gemma-4-31b-it%3Afree)
- [OpenRouter free models and limits](https://openrouter.ai/collections/free-models)

OpenRouter's public listing and published limits are not proof of the Founder's live account status, availability or continuing free access. The application applies a shared 50-request/day and 20-request/minute ceiling for the configured free variants. These are application safeguards, not provider guarantees.

## Qwen — primary research analysis

The orchestration service uses Qwen to synthesize research-level information and produce structured analysis. It must not be treated as an authoritative source of facts. Claims require traceable source evidence and, where appropriate, human review.

## Gemma — AI quality review only

**Gemma is NOT an independent factual verifier.**

The current implementation sends the analysis and anonymized aggregate counts to Gemma. It intentionally withholds individual lead names, contact details, URLs, street addresses, coordinates, raw metadata, the original query and location. Therefore Gemma cannot inspect the original source material or establish whether individual business facts are true.

Its role is limited to:
- Reviewing whether an analysis is consistent with the aggregate counts supplied.
- Highlighting unsupported statements or internal inconsistencies visible from that limited input.
- Identifying where additional source-level research is needed.
- Returning a review outcome that does not certify factual accuracy.

The runtime result type does not permit a `verified` factual-certification status. A model-generated quality review is not proof that a business, contact detail or claim is true.

## Runtime and configuration facts

- The actual model IDs are defined in `src/services/ResearchOrchestrationService.ts`.
- The server reads `OPENROUTER_API_KEY` from the environment. Never commit credentials.
- The application requires approved free model IDs and does not implement a paid-model fallback.
- Do not remove the `:free` suffix, use auto/fusion routing, or substitute a paid model.
- Model IDs, provider pricing, terms, rate limits and availability must be checked again before use.

## Reliability and cost safeguards

- Stop when the application quota is exhausted; do not upgrade or fall back to paid inference.
- Treat provider errors, rate limits and unavailable models as incomplete/failed research states.
- Do not report factual verification when the model did not inspect source-level evidence.
- Monitor actual provider usage and confirm the account remains eligible for the free route.
- If free access cannot be verified, disable the integration rather than risk charges.

## Performance evidence

No reproducible benchmark or production telemetry is published for these model IDs in this application. Do not infer latency, accuracy or service-level guarantees from example values.

## Scope limitations

AI orchestration is one part of the Phase 1 research workflow. It does not replace provider discovery, bounded crawling, structured extraction, evidence persistence or human review. The complete product-development and n8n automation phases remain planned work; they are not delivered by the current model integration.

See [the current Phase 1 readiness gate](../PROJECT_READINESS_STATUS.md) and [the current system architecture](../architecture/system-architecture.md).
