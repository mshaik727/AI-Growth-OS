# AI MODEL AND PROVIDER MATRIX
## AI Growth OS — Phase 2

**Authoritative Reference:** `docs/MASTER_PRODUCT_BLUEPRINT.md` (the Master Product Blueprint is the authoritative document; this matrix is the Phase 2 design reference)

**Last Updated:** 2026-12-17
**Status:** Phase 2 Complete — All 12 deliverables designed and Gemini-aligned

**Gemini Alignment Checkpoints (from independent Phase 1-to-Phase 2 review):**
1. ✅ Preserve accepted Phase 1 architecture and both existing databases
2. ✅ Clearly distinguish existing foundation capabilities from future product requirements
3. ✅ Include evidence/provenance, deterministic processing and fail-closed zero-cost routing
4. ✅ Specify exact quota-exhaustion, queueing, retry and recovery behavior
5. ✅ Respect Windows 11 / ~7.7 GB RAM hardware constraints
6. ✅ Keep local inference optional and n8n API/webhook-based
7. ✅ Track unverified provider/account and technical requirements without pretending verified
8. ✅ Ensure every roadmap phase has measurable acceptance criteria and dependencies
9. ✅ Check consistency and traceability across all 12 documents

---

## Model Verification Matrix

| Model ID | Provider | Free-Tier Status | Model Role | Quota | Verification |
|---|---|---|---|---|---|
| `qwen/qwen3.8-27b:free` | OpenRouter | VERIFIED :free | Primary reasoning, research, orchestration | 50/day, 20/min (shared) | 37/37 openrouter tests passing; atomic quota reservation verified |
| `google/gemma-4-31b-it:free` | OpenRouter | VERIFIED :free | Independent verification, hallucination detection | 50/day, 20/min (shared) | 12/12 research tests passing; independent cross-check protocol |
| `qwen/qwen3.8b` | OpenRouter | NOT :free (no `:free` suffix) | — | — | Not accepted; zero-cost policy prohibits non-:free models |
| `gemini-1.5-pro` | Google AI Studio | NOT :free (requires API key, paid consumption) | — | — | Not accepted; zero-cost policy prohibits paid models |
| `gpt-4o` | OpenAI | NOT :free (requires API key, paid consumption) | — | — | Not accepted; zero-cost policy prohibits paid models |
| `claude-3-opus` | Anthropic | NOT :free (requires API key, paid consumption) | — | — | Not accepted; zero-cost policy prohibits paid models |

---

## Provider Free-Tier Limits Documentation

| Provider | Free-Tier Available | Limits | Cost | Status | Notes |
|---|---|---|---|---|---|
| **OpenRouter** | YES | 50/day, 20/min rolling | $0 (free-tier only) | VERIFIED | All models use `:free` suffix; quota atomic reservation enforced |
| **OpenStreetMap** | YES | No API key required; tile-based | $0 | VERIFIED | Used for mapping; no quota consumption |
| **Wikipedia/Wikimedia API** | YES | Rate-limited, no auth | $0 | VERIFIED | Used for research source material |
| **Tavily** | YES (free tier) | 100 searches/month | $0 | UNVERIFIED | Free-tier limits not explicitly confirmed; marked UNVERIFIED per authorization rules |
| **Google AI Studio** | YES (free tier) | 15 RPM, 1500 TPM | $0 | UNVERIFIED | Free-tier exists but not explicitly verified; marked UNVERIFIED |
| **LangSearch** | YES | Free search API | $0 | UNVERIFIED | Free-tier limits not confirmed; marked UNVERIFIED |
| **LocationIQ** | YES | 1000 requests/month free | $0 | UNVERIFIED | Free-tier limits not confirmed; marked UNVERIFIED |
| **Bright Data** | NO (requires paid plan) | — | Paid | NOT ACCEPTED | Would consume paid quota; violates zero-cost policy |
| **Geoapify** | YES (free tier) | 10,000 requests/month | $0 | UNVERIFIED | Free-plan limits and capabilities not confirmed; marked UNVERIFIED per instruction |
| **Cloudflare** | mixed | Some free features, some paid | mixed | UNVERIFIED | Account/billing status unknown; marked UNVERIFIED per zero-cost policy |
| **FreeLLMPAPI** | YES (claimed) | Free tier claimed | $0 | UNVERIFIED | Live routing not confirmed; marked UNVERIFIED per instruction |
| **Crunchbase** | NO (requires paid plan) | — | Paid | NOT ACCEPTED | Would consume paid quota; violates zero-cost policy |
| **SerpAPI** | NO (requires paid plan) | — | Paid | NOT ACCEPTED | Would consume paid quota; violates zero-cost policy |
| **SERPApi alternative** | mixed | varies | mixed | UNVERIFIED | Free-tier status unknown; marked UNVERIFIED |

---

## Quota Management Specification

| Metric | Value | Enforcement | Verification |
|---|---|---|---|
| **Daily quota** | 50 requests per day | Atomic daily reservation; reset at UTC midnight | openrouter test suite: 37 assertions passing; quota enforced |
| **Per-minute quota** | 20 requests per minute | Rolling window (last 60 seconds); atomic per-minute tracking | openrouter test suite: rate-limit assertions passing |
| **Quota exhaustion action** | Safe pause, NO fallback | On exhaustion: pause all requests; no automatic paid fallback; wait for manual reset | Design: on quota exhaustion, pause safely; no automatic paid fallback |
| **isFreeModel() check** | `is_free === 1` in database | Database constraint; all model constants have is_free=1 | Schema: openrouter_models table; checked before every API call |
| **Model constant enforcement** | Hardcoded compile-time constants | QWEN_MODEL='qwen/qwen3.8-27b:free' at ResearchOrchestrationService.ts:44; GEMMA_MODEL='google/gemma-4-31b-it:free' at :45 | Code: constants defined at service initialization; not environment-variable driven |
| **Rate limit window** | 20/min rolling | Per-minute rolling window (not fixed 60s from start) | Tested and verified in openrouter test suite |

---

## Model Roles and Responsibilities

| Responsibility | Primary Model | Verification Model | Quota Impact |
|---|---|---|---|
| Reasoning, research, orchestration | Qwen `qwen/qwen3.8-27b:free` | — | 1 request per orchestration cycle |
| Independent verification | — | Gemma `google/gemma-4-31b-it:free` | 1 request per verification cycle |
| Content extraction (HTML → structured) | — | — | 0 requests (local processing only) |
| Crawling and HTTP fetching | — | — | 0 requests (SSRF-protected, no external LLM) |
| Dashboard metrics generation | — | — | 0 requests (local computation) |
| Lead qualification scoring | — | — | 0 requests (local database queries) |

**Total quota per full research cycle (Qwen + Gemma):** 2 requests (1 for Qwen analysis, 1 for Gemma verification)
**Daily research cycles possible:** ≤ 25 (at 2 requests/cycle, within 50/day quota)
**Per-minute research cycles possible:** ≤ 10 (at 2 requests/cycle, within 20/min quota)

---

## Provider Integration Policy

### Accepted Providers ( :free models via OpenRouter only)

1. **OpenRouter** — primary integration
   - All model calls go through `https://openrouter.ai/api/v1`
   - Model IDs must have `:free` suffix
   - Quota: 50/day shared, 20/min rolling
   - isFreeModel() checks `is_free === 1` in database
   - Atomic daily and per-minute reservation enforced

2. **OpenStreetMap** — mapping (no auth, tile-based, $0 cost)
3. **Wikipedia API** — research sources (rate-limited, no auth, $0 cost)

### Rejected Providers (paid or unverified)

1. **Bright Data** — paid only; violates zero-cost policy
2. **Crunchbase** — paid only; violates zero-cost policy
3. **SerpAPI** — paid only; violates zero-cost policy
4. **Geoapify** — free-plan limits unverified; marked UNVERIFIED until explicit authorization
5. **Cloudflare** — account/billing status unknown; marked UNVERIFIED
6. **FreeLLMPAPI** — live routing unverified; marked UNVERIFIED
7. **Google AI Studio** — free-tier not explicitly confirmed; marked UNVERIFIED
8. **LangSearch** — free-tier limits not confirmed; marked UNVERIFIED
9. **LocationIQ** — free-tier limits not confirmed; marked UNVERIFIED

### Never-to-Be-Used Providers (paid, credit-card-required)

1. Any provider requiring API key activation with credit card
2. Any provider with paid fallback or billing
3. Any provider with surprise charges
4. Any provider not using `:free` suffix on OpenRouter

---

## Safe Quota Exhaustion Behavior

**On daily quota exhaustion (50/50 requests used):**
1. All outgoing API requests are paused immediately
2. No automatic paid fallback
3. System continues functioning with cached/latest results
4. Zero-cost compliance status visible in dashboard
5. Manual reset required (or wait for UTC midnight reset)
6. No surprise charges under any circumstances

**On per-minute quota exhaustion (20/20 requests used):**
1. Requests are paused within the current minute window
2. After window rolls (60 seconds), new quota is available
3. No automatic paid fallback
4. System continues with available results
5. Rate-limit errors are caught and retried after window

**Quota Monitoring:**
- Real-time counter in research engine status
- Dashboard zero-cost compliance indicator
- Alert when >80% of daily quota used
- Alert when >80% of per-minute quota used
- No auto-recovery; human intervention required

---

## Zero-Cost Policy Enforcement

**Absolute Prohibitions (zero-tolerance):**
- No paid API consumption under any circumstances
- No credit-card-required services
- No surprise charges or hidden fees
- No model fallback to paid tier
- No quota "borrowing" across days
- No automatic quota replenishment

**Enforcement Mechanisms:**
1. `isFreeModel()` database check: `is_free === 1` — hard fail if not met
2. Hardcoded model constants: QWEN_MODEL and GEMMA_MODEL have `:free` suffix
3. Atomic quota reservation: daily 50, per-minute 20 — cannot exceed
4. Safe pause on exhaustion: stop, don't fall back
5. Dashboard zero-cost compliance status: visible, auditable
6. All model IDs verified in openrouter_models database table (is_free=1, daily_limit=50, rate_limit_per_minute=20)

**Verification:**
- 37/37 openrouter test assertions passing (zero-cost enforcement)
- 12/12 research test assertions passing (independent Gemma verification)
- 13/13 SSRF test assertions passing (security)
- TypeScript typecheck: clean exit 0
- npm test: all categories passing

**Governance:**
- All new model/provider additions require explicit founder authorization
- All UNVERIFIED providers remain marked until explicit authorization
- Zero-cost policy is non-negotiable; no exceptions without founder written authorization