# OpenRouter Integration Architecture

> **Current status (V4 branch): HISTORICAL DESIGN REFERENCE; MODEL USE BLOCKED.** Production model allowlists are empty and database model rows are disabled. Any fixed quota figures in this document are historical application limits, not current OpenRouter account entitlements or billing hard stops. A `:free` suffix or local quota reservation does not prove no-card access or zero billing. Do not use this document to enable a model.



## Overview

The OpenRouter Integration Architecture governs how AI Growth OS interacts with external language model providers via OpenRouter while strictly adhering to the **Zero-Paid-API** requirement. The central component implementing this architecture is `OpenRouterService` (`src/services/OpenRouterService.ts`), which provides robust model routing, atomic quota reservation, circuit breaker resilience, timeout enforcement, and error isolation.

## System Context & Workflow

```
┌──────────────────┐     ┌──────────────────┐     ┌─────────────────────┐
│ AI Orchestrator  │────▶│ OpenRouterService│────▶│ OpenRouter API      │
│ (Qwen / Gemma)   │     │ (Validation &    │     │ (https://openrouter │
└──────────────────┘     │  Resilience)     │     │  .ai/api/v1)        │
                         └──────────────────┘     └─────────────────────┘
                                  │                          │
                                  ▼                          ▼
                         ┌──────────────────┐     ┌─────────────────────┐
                         │ Local SQLite DB  │     │ External Provider   │
                         │ (Quota Tracking) │     │ (Upstream AI Model) │
                         └──────────────────┘     └─────────────────────┘
```

## Core Architecture Components

### 1. OpenRouterService (`src/services/OpenRouterService.ts`)

`OpenRouterService` acts as the exclusive gateway for LLM requests. It encapsulates:
- API authentication and request headers (`Authorization`, `HTTP-Referer`, `X-Title`)
- Free model validation (`:free` suffix and database registration check)
- Atomic daily quota enforcement (maximum 50 requests/day for free tier)
- Circuit breaker protection via `cockatiel`
- Half-open concurrency throttling
- Streaming response size limits (maximum 2MB response size enforcement)

### 2. Zero-Paid-API Enforcement

To guarantee zero paid API usage and protect against surprise charges:
- Only models designated as free (`is_free = 1` in the database and ending with `:free`) are accepted.
- Requests for non-free models or models missing the `:free` suffix are rejected immediately before any network call or quota reservation.
- No billing credentials, credit card details, or payment subscription logic exist in the system.

### 3. Circuit Breaker & Resiliency

Resilience is implemented using `cockatiel` with a consecutive failure strategy:
- **ConsecutiveBreaker(3)**: Trips the circuit after 3 consecutive `ProviderNetworkError` failures.
- **Half-Open Recovery**: After 60 seconds (`halfOpenAfter: 60000`), the circuit enters `HalfOpen` state.
- **Half-Open Gate**: A concurrency gate ensures that only a single test request evaluates recovery during `HalfOpen` state, preventing request flooding.
- **Operator Reset**: Unrecoverable authentication failures (HTTP 401, 402, 403) set an operator reset flag requiring explicit administrative intervention (`resetOperatorState()`).

### 4. Atomic Quota Management

Daily quota tracking prevents quota exhaustion and resource abuse:
- Quota is tracked in the local SQLite database (`leads.db`).
- `reserveQuotaSlotAtomic(modelName)` ensures thread-safe, atomic reservation of quota slots.
- Default daily limit for free models is 50 requests per day (UTC reset).
- Quota reservation occurs **only after** all circuit breaker and model validation checks pass, ensuring blocked requests do not waste quota slots.

## Request Execution Flow

```
1. Caller invokes generate(request)
        │
        ▼
2. Check AbortSignal (cancel early if requested)
        │
        ▼
3. Validate Free Model (must end in `:free` and have `is_free = 1` in DB)
        │
        ▼
4. Check Circuit Breaker State (Reject immediately if OPEN)
        │
        ▼
5. Check Half-Open Gate (Allow single probe request if HALF_OPEN)
        │
        ▼
6. Reserve Quota Atomically (reserveQuotaSlotAtomic)
        │
        ▼
7. Dispatch HTTP Request to OpenRouter API (POST /v1/chat/completions)
        │
        ▼
8. Stream & Validate Response (Enforce 2MB size limit & 30s timeout)
        │
        ▼
9. Return Parsed OpenRouterResponse
```

## Error Handling & Exception Hierarchy

`OpenRouterService` defines explicit error classes for precise error handling:

| Exception Class | Trigger Condition | Handling Strategy |
|-----------------|-------------------|-------------------|
| `ProviderNetworkError` | HTTP error status (except 401/402/403/429), network failure | Feeds consecutive circuit breaker |
| `RequestTimeoutError` | Request exceeds 30s timeout or response > 2MB | Aborts stream, cancels request |
| `QuotaStorageError` | Database quota reservation failure or limit reached | Rejects request before network dispatch |
| `BrokenCircuitError` | Circuit breaker is OPEN or half-open concurrency limit hit | Fails fast without hitting network |

## Configuration & Headers

### Request Headers

Every outbound request to OpenRouter includes strict headers:
```typescript
{
  'Authorization': `Bearer ${this.apiKey}`,
  'HTTP-Referer': 'https://ai-growth-os.local',
  'X-Title': 'AI Growth OS',
  'Content-Type': 'application/json',
}
```

### Timeouts and Limits

- **Internal Timeout**: 30,000 ms (`INTERNAL_TIMEOUT_MS`)
- **Max Response Size**: 2,097,152 bytes (2 MB)
- **Circuit Breaker Threshold**: 3 consecutive failures
- **Circuit Recovery Window**: 60,000 ms

## Testing and Verification

OpenRouter integration tests cover:
- Free model validation and rejection of paid model IDs
- Circuit breaker state transitions (Closed → Open → Half-Open → Closed)
- Atomic quota reservation and daily limit enforcement
- Response size limit enforcement (> 2MB rejection)
- Timeout cancellation handling via `AbortSignal`

## Known Limitations

1. **Upstream Rate Limits**: OpenRouter free tier shared rate limits (HTTP 429) depend on external provider capacity.
2. **Key Rotation**: API key updates require service restart or dynamic key injection.
