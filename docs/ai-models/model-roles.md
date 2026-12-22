# AI Model Roles

> **Current status (V4 branch): BLOCKED.** The Qwen and Gemma IDs below describe the existing code's intended roles only. They are not approved zero-cost services. Production model allowlists are empty, database model records are disabled at startup, and no AI request is currently authorized. A `:free` suffix is not proof of no-card access, account eligibility, commercial permission, quota or billing protection.


## Model Assignment Strategy

AI Growth OS employs a two-model system with clearly defined, non-overlapping responsibilities:

| Model | Role | Model ID | Primary Use |
|-------|------|----------|-------------|
| Qwen | Reasoning & Orchestration | qwen/qwen3.8-27b:free (or configured) | Primary analysis, planning, complex tasks |
| Gemma | Analysis & Verification | google/gemma-4-31b-it:free | Fact checking, result validation, independent corroboration |

## Qwen - Reasoning & Orchestration

### Role Definition

Qwen serves as the primary reasoning engine, responsible for:
- Complex analysis and problem solving
- Research planning and strategy
- Decision making and recommendation
- Task decomposition and orchestration
- Conversational understanding and context management

### Usage Patterns

```typescript
// Research task
const researchPlan = await qwen.complete({
  system: 'You are a research strategist. Plan comprehensive information gathering.',
  user: `Research topic: ${topic}`
});

// Complex analysis
const analysis = await qwen.analyze({
  system: 'You are an expert analyst. Extract key insights from the data.',
  user: jsonData
});
```

### Strengths

- Strong reasoning capabilities
- Good at following complex instructions
- Handles ambiguous queries well
- Maintains conversation context effectively

## Gemma - Analysis & Verification

### Role Definition

Gemma acts as the independent verification layer, responsible for:
- Fact checking and validation
- Cross-referencing results
- Identifying inconsistencies
- Providing alternative perspectives
- Simple analysis tasks requiring objective evaluation

### Usage Patterns

```typescript
// Verification task
const verification = await gemma.verify({
  system: 'You are an independent fact checker. Verify the claims against the evidence.',
  user: `Claims: ${claims}\nEvidence: ${evidence}`
});

// Data validation
const validation = await gemma.validate({
  system: 'You are a data validator. Check for anomalies and inconsistencies.',
  user: dataToValidate
});
```

### Strengths

- Independent analysis perspective
- Good at identifying errors in reasoning
- Objective and less prone to bias
- Efficient for simple verification tasks

## Zero-cost requirement — current enforcement status

The application must not call any model until the exact model ID and the user's account have been verified for no-card access, commercial/API permission, current $0 input/output price, quota/reset rules, exhaustion behavior, and a no-charge hard stop. Unknown means BLOCKED.

The production backend currently has an empty model allowlist and blocks model generation. It does not have a verified no-card or billing-hard-stop guarantee. Do not manually mark model rows free or open the policy gate. Paid fallback and automatic upgrades are prohibited.

The two IDs below are hard-coded in the current research orchestration implementation and V4 workflow as implementation dependencies. Their presence in source code is not a claim that they are currently free or usable.

## Model Selection Criteria

### Primary Model Selection (Qwen)

Used when:
- Task complexity is high
- Multiple steps required
- Creative or interpretive analysis needed
- Research planning or strategy

### Verification Model Selection (Gemma)

Used when:
- Results need independent validation
- Fact checking is required
- Simple analysis needed
- Cross-verification of primary output

## Interaction Patterns

### Pattern 1: Research → Verify

```
User: "Research topic X and summarize findings"

1. Qwen: Analyze topic, identify key sources, draft summary
2. Gemma: Verify key facts, check for errors in reasoning
3. Combine outputs with confidence score
```

### Pattern 2: Analyze → Cross-check

```
User: "What are the implications of Y?"

1. Qwen: Provide comprehensive analysis of implications
2. Gemma: Identify assumptions and potential blind spots
3. Present balanced conclusion
```

### Pattern 3: Plan → Validate

```
User: "What's the best strategy for Z?"

1. Qwen: Develop multiple strategic options
2. Gemma: Evaluate each strategy's assumptions
3. Recommend with caveats highlighted
```

## Response Handling

### Format Consistency

All model responses are normalized to:

```typescript
interface ModelResponse {
  content: string;
  reasoning: string;  // Chain of thought if applicable
  confidence: number; // 0-1 scale
  sources?: string[]; // If applicable
}
```

### Error Handling

When models fail:

```typescript
try {
  const response = await model.complete(prompt);
  return normalizeResponse(response);
} catch (error) {
  if (isRateLimitError(error)) {
    // Use cached result if available, otherwise safe error
    if (cached) return cached;
    throw new Error('Analysis temporarily unavailable');
  }
  throw error;
}
```

## Model Configuration

### Current Configuration

```bash
# Qwen settings
Qwen_MODEL=qwen/qwen3.8-27b:free
Qwen_TEMPERATURE=0.3
Qwen_MAX_TOKENS=4000
Qwen_TIMEOUT=30000

# Gemma settings
Gemma_MODEL=google/gemma-4-31b-it:free
Gemma_TEMPERATURE=0.1
Gemma_MAX_TOKENS=2000
Gemma_TIMEOUT=15000
```

### Model Configuration

Runtime model selection uses hardcoded compile-time constants in `src/services/ResearchOrchestrationService.ts:44-45`.

- **Runtime Qwen model**: `qwen/qwen3.8-27b:free`
- **Runtime Gemma model**: `google/gemma-4-31b-it:free`

Both model IDs are currently selected through hardcoded constants in `src/services/ResearchOrchestrationService.ts:44-45`. The `Qwen_MODEL` and `Gemma_MODEL` environment variables do not control runtime selection. The backend production gate is closed and these IDs are not approved for use.

Environment-variable-based model switching is not currently implemented.

## Monitoring Model Performance

### Key Metrics

| Metric | Qwen | Gemma |
|--------|------|-------|
| Average response time | ~2-5s | ~1-3s |
| Rate limit threshold | 100 req/min | 200 req/min |
| Typical success rate | 98% | 99% |

### Health Checks

```typescript
function checkModelHealth(model: string): ModelHealth {
  return {
    available: isModelAvailable(model),
    lastResponse: getLatency(model),
    errorRate: getErrorRate(model),
    rateLimitRemaining: getRateLimitInfo(model)
  };
}
```

## Security Considerations

### API Key Handling

- Never store API keys in code
- Load from environment variables only
- Never log or expose in error messages
- Rotate keys automatically when possible

### Request Sanitization

```typescript
// Sanitize prompts before sending to models
function sanitizePrompt(prompt: string): string {
  // Remove potential injection patterns
  return prompt.replace(/[<>]/g, '');
}
```