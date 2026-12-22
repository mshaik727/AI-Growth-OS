# AI Orchestration

> **Current status (V4 branch): DESIGN REFERENCE, NOT CURRENT RUNTIME APPROVAL.** The Qwen/Gemma roles below describe the intended orchestration pattern. Production model allowlists are empty, the backend blocks generation, and current model account eligibility/billing terms are unverified. Some examples are conceptual pseudocode, not implemented API contracts.



## Overview

AI Growth OS uses a two-model orchestration approach with explicit roles:

- **Qwen**: Primary reasoning, research, and orchestration model
- **Gemma**: Independent analysis and verification model

This design ensures both comprehensive processing and verification of results.

## Model Roles

| Model | Role | Use Cases |
|-------|------|-----------|
| Qwen | Reasoning & Orchestration | Research, complex analysis, decision making, task routing |
| Gemma | Analysis & Verification | Fact checking, result validation, independent corroboration |

## Orchestration Pattern

### Research Workflow

```
┌─────────────────┐
│  User Query     │
└─────────────────┘
         │
         ▼
┌─────────────────┐      ┌─────────────────┐
│  Qwen Analyze   │─────▶│  Gemma Verify   │
│  & Plan         │      │  & Validate     │
└─────────────────┘      └─────────────────┘
         │                       │
         └───────────┬───────────┘
                     ▼
          ┌─────────────────┐
          │  Consolidate    │
          │  Results        │
          └─────────────────┘
                     │
                     ▼
              [Final Output]
```

### Implementation Pattern

```typescript
// 1. Primary analysis with Qwen
const primaryResult = await aiService.processWithQwen(prompt);

// 2. Independent verification with Gemma
const verificationResult = await aiService.verifyWithGemma(
  primaryResult,
  originalData
);

// 3. Consolidation
const finalResult = consolidateResults({
  primary: primaryResult,
  verification: verificationResult,
  confidence: calculateConfidence(primaryResult, verificationResult)
});
```

## Task Routing Logic

### Classification

Tasks are classified by type:

```typescript
interface Task {
  type: 'research' | 'analysis' | 'verification' | 'orchestration';
  priority: 'high' | 'medium' | 'low';
  complexity: number; // 1-10
}
```

### Routing Algorithm

```typescript
function routeTask(task: Task): ModelChoice {
  switch (task.type) {
    case 'research':
    case 'orchestration':
      return { model: 'qwen', role: 'primary' };

    case 'analysis':
      return { model: 'qwen', role: 'primary' };

    case 'verification':
      return { model: 'gemma', role: 'verify' };

    default:
      return { model: 'qwen', role: 'primary' };
  }
}
```

## Conversation Context Management

### Context Window Handling

```typescript
interface ConversationContext {
  messages: Array<{ role: 'user' | 'assistant', content: string }>;
  maxTokens: number;
  currentTokens: number;
}

function trimContext(context: ConversationContext): ConversationContext {
  if (context.currentTokens > context.maxTokens * 0.8) {
    // Remove oldest assistant responses, keep user queries
    return compactMessages(context.messages);
  }
  return context;
}
```

### Memory Preservation

- User queries are always preserved
- System prompts marked with special tokens for restoration
- Intermediate reasoning steps kept for audit

## Result Verification

### Cross-Model Agreement

```typescript
function verifyResults(
  qwenResult: ModelResponse,
  gemmaResult: ModelResponse
): VerificationResult {
  const agreementScore = calculateAgreement(qwenResult, gemmaResult);

  return {
    consistent: agreementScore > 0.8,
    confidence: Math.min(qwenResult.confidence, gemmaResult.confidence),
    discrepancies: findDiscrepancies(qwenResult, gemmaResult)
  };
}
```

## Zero-Paid-API Requirement

### Fallback Behavior

When the primary model fails or exceeds limits:

1. **First attempt**: Qwen
2. **On failure**: Gemma with simpler prompt
3. **On continued failure**: Error with safe retry guidance

**No paid fallbacks are permitted.**

### Handling Limits

```typescript
async function processWithModel(
  model: string,
  prompt: string
): Promise<ModelResponse> {
  try {
    return await apiCall(model, prompt);
  } catch (error) {
    if (isRateLimitError(error)) {
      throw new Error('Model temporarily unavailable - try later');
    }
    if (isQuotaExceededError(error)) {
      throw new Error('Model quota exceeded - cannot proceed');
    }
    throw error;
  }
}
```

## Response Aggregation

### Confidence Scoring

```typescript
function calculateConfidence(
  primary: ModelResponse,
  verification: ModelResponse
): number {
  const agreement = similarityScore(primary.output, verification.output);
  const quality = Math.min(primary.quality, verification.quality);

  return (agreement + quality) / 2;
}
```

### Output Formatting

```typescript
interface AggregatedOutput {
  answer: string;
  sources: string[];
  confidence: number;
  reasoning: string;
  verification_notes: string[];
}
```

## Error Handling

### Model Unavailability

When a model is unavailable:

1. Log the error (without exposing API details)
2. Fall back to alternative approach
3. Notify user with safe messaging

### Timeout Handling

```typescript
const controller = new AbortController();
const timeoutId = setTimeout(() => controller.abort(), MODEL_TIMEOUT);

try {
  const response = await fetch(modelEndpoint, {
    signal: controller.signal,
    ...
  });
} catch (error) {
  if (error.name === 'AbortError') {
    throw new Error('Analysis timed out - model took too long');
  }
} finally {
  clearTimeout(timeoutId);
}
```

## Performance Optimization

### Parallel Processing

```typescript
// Process multiple verification items in parallel
const verificationResults = await Promise.allSettled(
  items.map(item => verifyWithGemma(item))
);

// Handle partial failures
const successfulVerifications = verificationResults
  .filter(result => result.status === 'fulfilled')
  .map(result => (result as PromiseFulfilledResult<ModelResponse>).value);
```

### Caching Strategy

- Model responses cached for 5 minutes
- Cache keys based on prompt hash
- Cache bypass on verification failures

## Monitoring

### Key Metrics

- Model response time
- Verification agreement rate
- Fallback trigger count
- Error rates by model

### Logging

Structured logging with:
- Task ID for tracing
- Model used
- Response time
- Confidence score
- No sensitive data in logs