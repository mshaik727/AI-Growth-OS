# AI Model Roles

**Verification date:** 2026-12-16  
**Status:** Current model IDs verified against OpenRouter's official model pages; availability and provider terms can change.

## Current model assignment

| Model | Application role | Runtime model ID | Provider price status at verification |
|---|---|---|---|
| Qwen3.8 27B | Primary research analysis | `qwen/qwen3.8-27b:free` | Free variant listed by OpenRouter |
| Gemma 4 31B Instruct | Independent verification | `google/gemma-4-31b-it:free` | Free variant listed by OpenRouter |

Official references:
- [Qwen3.8 27B free variant](https://openrouter.ai/qwen/qwen3.8-27b%3Afree)
- [Gemma 4 31B free variant](https://openrouter.ai/google/gemma-4-31b-it%3Afree)
- [OpenRouter free models and limits](https://openrouter.ai/collections/free-models)

OpenRouter currently describes `:free` model variants as zero-priced and documents free-account limits of 50 requests/day and 20 requests/minute. These limits and model availability are provider-controlled and may change. The application conservatively enforces a shared 50/day and 20/minute quota for its configured free models. The database seed values are application controls, not a guarantee that the provider will always serve a model.

## Runtime implementation

The actual model IDs are hardcoded in `src/services/ResearchOrchestrationService.ts` as compile-time constants. The `Qwen_MODEL` and `Gemma_MODEL` examples sometimes shown in older configuration material do not control runtime model selection.

The application validates a requested model by requiring the `:free` suffix and a matching database model record marked free. It does not implement an application-level paid-model fallback. Do not remove the `:free` suffix or configure paid model IDs.

The server reads `OPENROUTER_API_KEY` from the environment. Never commit real credentials. Provider/model free status must be checked again before enabling or changing a model.

## Intended roles

### Qwen — primary analysis

- Synthesize provider search results.
- Identify patterns and missing information.
- Produce a structured research analysis.
- Highlight data-quality concerns.

### Gemma — independent verification

- Review the Qwen analysis against the supplied lead evidence.
- Identify unsupported claims, contradictions and weak evidence.
- Return a verification status and issue lists.

The verifier is only as reliable as the evidence supplied to it. A model-generated verification result is not proof that a business, contact detail or claim is true.

## Reliability and cost safeguards

- Stop when the free-model quota is exhausted; do not upgrade or fall back to a paid model.
- Treat provider errors, rate limits and model unavailability as explicit incomplete/failed research states.
- Do not report a successful verification when the verifier did not return usable content.
- Monitor actual usage and provider-side availability.
- Re-verify pricing, model identifiers, terms and rate limits before production use.

## Performance evidence

No reproducible benchmark or production telemetry is currently published for these configured model IDs in this application. Latency and success-rate figures in older versions of this document were not supported by benchmark evidence and have been removed. Do not infer service-level guarantees from example values.

## Scope limitations

The current orchestration service analyzes and verifies provider search results. It does not by itself complete the full crawl → structured extraction → normalized lead → provenance → human review workflow. See [the current Phase 1 readiness gate](../PROJECT_READINESS_STATUS.md).
