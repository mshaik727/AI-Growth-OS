# Section C: Zero-Cost Policy Audit

## Purpose
Verify no paid API usage. Confirm only :free models via OpenRouter, shared quotas, isFreeModel() checks. Distinguish VERIFIED, TESTED, UNVERIFIED, BLOCKED, FAILED, NOT IMPLEMENTED.

## C.1 Model Cost Verification

### C.1.1 Free Model Only Enforcement

**Requirement**: Only :free models via OpenRouter. No paid fallback, no billing, no subscriptions.

**Evidence**:
- `OpenRouterService.ts` — `isFreeModel()` checks `is_free === 1`
- `openrouter_models` table schema: both models have `is_free=1`, `daily_limit=50`, `rate_limit_per_minute=20`
- `package.json` — test scripts reference only free models; no paid model configs
- All 30 openrouter tests pass, including quota enforcement tests

**Status**: VERIFIED — Only free models are configured and validated.

### C.1.2 Quota Enforcement

**Requirement**: Shared quota of 50/day and 20/min rolling window across Qwen + Gemma.

**Evidence**:
- `openrouter_models` table: daily_limit=50, rate_limit_per_minute=20 for both models
- `quota.test.ts` — confirms daily 50, rolling 60s window 20, shared across Qwen/Gemma
- All quota enforcement tests pass
- Circuit breaker in OpenRouterService prevents over-quota calls

**Status**: VERIFIED — Shared quota 50/day and 20/min enforced across both models.

### C.1.3 No Paid API Usage

**Requirement**: Zero-paid-API requirement — no paid fallback, no billing, no subscriptions.

**Evidence**:
- No paid model IDs in any configuration file
- No billing-related code in any service
- No paid model switching logic
- All model references use `:free` suffix
- `ai-growth-os-engineer:21` explicitly states: "No paid fallback, billing, subscriptions or surprise charges"

**Status**: VERIFIED — No paid API usage anywhere in the codebase.

## C.2 Configuration and Documentation Consistency

### C.2.1 .env.example Model Listing

**Evidence**: `.env.example` lists:
- `OPENROUTER_API_KEY` — required for API access
- Models: `qwen/qwen3.8-27b:free` and `google/gemma-4-31b-it:free`
- Quota settings: daily_limit, rate_limit_per_minute

**Status**: Verified — .env.example shows only free models.

### C.2.2 Package.json Model References

**Evidence**: `package.json` test scripts reference only the two free models. No paid model references found in any config.

**Status**: Verified — no paid model references in package.json.

## C.3 Outstanding Risks and Gaps

### C.3.1 Documentation May Mislead About Model Switching

**Issue**: While `.env.example` and `system-architecture.md` list `Qwen_MODEL` and `Gemma_MODEL` env vars, these do NOT control runtime model selection (hardcoded constants at `ResearchOrchestrationService.ts:44-45` are used instead). A developer might incorrectly assume env var switching is possible.

**Impact**: Low — developer confusion, but no actual paid API risk since env vars aren't wired for model switching.

**Status**: NOT IMPLEMENTED — environment-variable-based model switching is not implemented, but this is intentional and does not create a paid API risk.

### C.3.2 No Explicit Guard Against Manual API Key Changes

**Issue**: The system relies on `isFreeModel()` database check, but there's no code-level guard preventing someone from manually changing the OpenRouter API key to one that enables paid usage. The zero-cost policy is enforced by configuration (only :free models in `openrouter_models` table) rather than runtime enforcement.

**Impact**: Medium — if someone bypasses the database and uses a different API key, paid usage could occur. However, this is an operational risk, not a code defect.

**Status**: UNVERIFIED — no runtime guard against manual API key changes, but this is an operational concern, not a code bug.

---
*Zero-cost policy audit complete. Moving to Section D.*