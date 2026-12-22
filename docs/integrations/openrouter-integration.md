# OpenRouter Integration

> **Current status (V4 branch): IMPLEMENTED ADAPTER, BLOCKED FOR USE.** The backend model allowlist is empty and database model rows are disabled. This document describes the adapter design, not approval that OpenRouter or any model is genuinely free, no-card, account-eligible, commercially permitted, or protected from billing. Do not infer current quota or availability from this guide.



## Overview

OpenRouter provides access to various AI models through a unified API. This integration enables AI Growth OS to route requests to appropriate models based on task requirements.

## Configuration

### Environment Variables

```bash
OPENROUTER_API_KEY=your-api-key-here
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
OPENROUTER_TIMEOUT=30000
```

### Security Notice

- API keys are loaded from environment variables
- Keys are never logged or exposed in error messages
- All requests include proper timeout handling

## API Usage

### Endpoints

| Endpoint | Purpose | Method |
|----------|---------|--------|
| `/v1/chat/completions` | Chat completions | POST |
| `/v1/completions` | Text completions | POST |
| `/v1/models` | List available models | GET |

### Request Headers

```typescript
Authorization: Bearer <OPENROUTER_API_KEY>
HTTP-Referer: http://localhost
X-Title: AI Growth OS
Content-Type: application/json
```

## Model Routing

Models are routed based on task type:

| Task Type | Model | Role |
|-----------|-------|------|
| Reasoning & Research | Qwen | Primary orchestration |
| Analysis & Verification | Gemma | Independent validation |

## Response Handling

- Timeout protection (configurable via `OPENROUTER_TIMEOUT`)
- Response size limits enforced
- Error propagation with security-safe messages

## Rate Limiting

OpenRouter implements rate limiting. The system handles:

- 429 Too Many Requests - retry with exponential backoff
- Connection timeouts - graceful degradation
- Invalid API keys - clear error messaging (key not exposed)

## Error Handling

```typescript
// Timeout handling
const controller = new AbortController();
const timeoutId = setTimeout(() => controller.abort(), OPENROUTER_TIMEOUT);

try {
  const response = await fetch(url, {
    signal: controller.signal,
    headers,
    body: JSON.stringify(payload)
  });
} catch (error) {
  if (error.name === 'AbortError') {
    throw new Error('Request timeout exceeded');
  }
  throw error;
} finally {
  clearTimeout(timeoutId);
}
```

## Security Considerations

1. **API Key Protection**: Never logged, stored only in environment
2. **URL Validation**: All model endpoints validated through DNS proxy
3. **SSRF Protection**: Connection-time DNS validation prevents malicious redirects
4. **Timeouts**: All requests have configurable timeouts
5. **HTTPS Only**: No HTTP endpoints permitted

## Zero-Paid-API Requirement

This integration is designed for open or free-tier model access. Paid API usage is explicitly rejected per system requirements.