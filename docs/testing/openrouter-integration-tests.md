# OpenRouter Integration Tests

> **Historical test documentation — not current test evidence.** The test counts and pass statements below refer to an earlier source snapshot. The V4 branch has since changed model database defaults, policy gates and tests. The current test suite has not been executed against this branch in the user's Windows environment. Current status: UNVERIFIED; model generation remains blocked by default.



## Overview

This document describes the test suite for OpenRouter integration, verifying the Zero-Paid-API enforcement, circuit breaker resilience, atomic quota management, and error handling implemented in `src/services/OpenRouterService.ts`.

## Test Structure

Three test files cover distinct aspects of the OpenRouter integration:

| Test File | Tests | Focus |
|-----------|-------|-------|
| `OpenRouterService.test.ts` | 7 | Basic service functionality |
| `OpenRouterService.comprehensive.test.ts` | 23 | Full integration with database, circuit breaker, quota |
| `OpenRouterService.circuit.test.ts` | 7 | Circuit breaker specific behavior |

**Total: 37 tests**

## Test Categories

### 1. Basic Service Tests (`OpenRouterService.test.ts`)

| Test | Description |
|------|-------------|
| `validateFreeModel returns true for free models ending with :free` | Validates free model suffix check |
| `validateFreeModel returns false for models not ending with :free` | Rejects non-free models (e.g., `openai/gpt-4`) |
| `getQuotaInfo returns zero for unknown model` | Unknown models show zero quota |
| `isCircuitBreakerOpen returns false initially` | Circuit breaker starts CLOSED |
| `setOperatorResetRequired sets operator reset flag` | Operator intervention opens circuit |
| `resetOperatorState clears operator reset flag` | Manual reset closes circuit |
| `getAvailableModels returns array` | Model registry accessible |

### 2. Comprehensive Integration Tests (`OpenRouterService.comprehensive.test.ts`)

#### Typed Error Verification (4 tests)
- `ProviderNetworkError` is instance of Error
- `RequestTimeoutError` is instance of Error
- `QuotaStorageError` is instance of Error
- Different error types are not instances of each other

#### Model Validation Tests (4 tests)
- `validateFreeModel` accepts `qwen/qwen3.8-27b:free`
- `validateFreeModel` accepts `google/gemma-4-31b-it:free`
- `validateFreeModel` rejects `openai/gpt-4`
- `isFreeModel` checks database `is_free` column

#### Quota Enforcement Tests (6 tests)
- `getQuotaInfo` starts at zero (fresh database, dailyLimit=50)
- `getQuotaInfo` counts reservations correctly
- Shared quota across Qwen and Gemma models (single pool)
- Rolling 60-second window limit of 20 requests enforced
- Daily limit of 50 requests enforced
- Atomic quota reservation with transaction rollback on error

#### Circuit Breaker Tests (3 tests)
- Circuit breaker is CLOSED initially
- Single-admission gate logic admits only one contender during Half-Open
- `setOperatorResetRequired` opens circuit; `resetOperatorState` closes it

#### AbortSignal Tests (1 test)
- `generate` rejects when AbortSignal is already aborted

#### Database Isolation Test (1 test)
- Test database isolated from production `leads.db`

#### Error Message Tests (2 tests)
- `generate` throws descriptive error for invalid model
- `generate` throws error for missing API key

#### Reset and Cleanup Test (1 test)
- Database can be reset cleanly between test runs

### 3. Circuit Breaker Specific Tests (`OpenRouterService.circuit.test.ts`)

| Test | Description |
|------|-------------|
| `isCircuitBreakerOpen returns false initially` | Initial state CLOSED |
| `setOperatorResetRequired sets operator reset flag` | HTTP 401/402/403 triggers operator reset |
| `resetOperatorState clears operator reset flag` | Manual admin intervention |
| `operator reset state can be cleared without provider request` | Independent of network calls |
| `getQuotaInfo works correctly` | Quota info accessible |
| `isFreeModel validates free model suffix` | Suffix + DB check |
| `getAvailableModels returns models array` | At least 2 free models registered |

## Running the Tests

```bash
# Run all OpenRouter tests
npm run test:openrouter

# Run individual test files
tsx src/services/OpenRouterService.test.ts
tsx src/services/OpenRouterService.comprehensive.test.ts
tsx src/services/OpenRouterService.circuit.test.ts
```

## Test Evidence

### Zero-Paid-API Enforcement
```typescript
// Test: validateFreeModel rejects non-free models
service.validateFreeModel('openai/gpt-4') // false
service.validateFreeModel('qwen/qwen3.8-27b:free') // true
service.validateFreeModel('google/gemma-4-31b-it:free') // true
```

### Atomic Quota Management
```typescript
// Shared quota pool across all free models
db.reserveQuotaSlotAtomic('qwen/qwen3.8-27b:free') // uses shared counter
db.reserveQuotaSlotAtomic('google/gemma-4-31b-it:free') // same pool

// Daily limit: 50, Rolling window (60s): 20
// Both enforced atomically via SQLite transactions
```

### Circuit Breaker (cockatiel)
```typescript
// ConsecutiveBreaker(3) - trips after 3 ProviderNetworkError failures
// halfOpenAfter: 60000ms (60s)
// HalfOpen gate: single-admission concurrency control
```

### Error Hierarchy
```typescript
class ProviderNetworkError extends Error { }      // HTTP errors, network failures
class RequestTimeoutError extends Error { }       // >30s timeout, >2MB response
class QuotaStorageError extends Error { }         // DB quota failure, limit reached
class BrokenCircuitError extends Error { }        // Circuit OPEN, half-open gate full
```

## Coverage Summary

| Feature | Tests | Status |
|---------|-------|--------|
| Free model validation | 4 | ✅ |
| Quota tracking (daily + rolling) | 6 | ✅ |
| Circuit breaker state machine | 7 | ✅ |
| Error type discrimination | 4 | ✅ |
| AbortSignal handling | 1 | ✅ |
| Database isolation | 1 | ✅ |
| Error messages | 2 | ✅ |
| Cleanup/reset | 2 | ✅ |
| **Total** | **37** | **✅ All Pass** |

## CI Integration

Run in CI pipeline:
```bash
npm run typecheck  # TypeScript compilation
npm run test       # All tests including OpenRouter (37), Research (12), Routes E2E (46)
```

All 95 tests pass with zero failures.