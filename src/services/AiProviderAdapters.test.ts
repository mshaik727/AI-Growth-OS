import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AiGatewayBlockedError,
  AiProviderQuotaExceededError,
  AiProviderRateLimitError,
  AiProviderUnavailableError,
} from './AiGateway';
import { FreeLLMAPIAdapter, GoogleAIStudioAdapter } from './AiProviderAdapters';

const originalFetch = globalThis.fetch;
const request = {
  model: 'approved-fixture-model',
  messages: [{ role: 'user' as const, content: 'fixture prompt' }],
  maxTokens: 64,
};

test('FreeLLMAPI uses the local OpenAI-compatible endpoint and requires an exact routed-via match', async () => {
  let requestedUrl = '';
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requestedUrl = String(input);
    assert.equal((init?.headers as Record<string, string>).Authorization, 'Bearer fixture-key');
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, request.model);
    assert.equal(body.stream, false);
    return new Response(JSON.stringify({
      id: 'fixture-response',
      choices: [{ message: { content: 'verified fixture response' } }],
      usage: { prompt_tokens: 3, completion_tokens: 4, total_tokens: 7 },
    }), { status: 200, headers: { 'content-type': 'application/json', 'x-routed-via': 'google/gemini-flash-free' } });
  }) as typeof fetch;

  try {
    const adapter = new FreeLLMAPIAdapter('fixture-key', 'http://127.0.0.1:31415/v1', {
      [request.model]: 'google/gemini-flash-free',
    });
    const result = await adapter.generate(request);
    assert.equal(requestedUrl, 'http://127.0.0.1:31415/v1/chat/completions');
    assert.equal(result.content, 'verified fixture response');
    assert.equal(result.usage?.totalTokens, 7);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('FreeLLMAPI rejects remote endpoints, dynamic routing and unapproved upstream routes', async () => {
  assert.equal(new FreeLLMAPIAdapter('key', 'https://free-llm-api.com/v1').isConfigured(), false);
  const dynamic = new FreeLLMAPIAdapter('key', 'http://127.0.0.1:31415/v1', {
    auto: 'google/gemini-flash-free',
  });
  await assert.rejects(dynamic.generate({ ...request, model: 'auto' }), AiGatewayBlockedError);

  globalThis.fetch = (async () => new Response(JSON.stringify({
    choices: [{ message: { content: 'must not be accepted' } }],
  }), { status: 200, headers: { 'x-routed-via': 'unknown-provider/unknown-model' } })) as typeof fetch;
  try {
    const pinned = new FreeLLMAPIAdapter('key', 'http://127.0.0.1:31415/v1', {
      [request.model]: 'approved-provider/approved-model',
    });
    await assert.rejects(pinned.generate(request), AiGatewayBlockedError);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('FreeLLMAPI translates only retryable rate and quota errors into typed failover errors', async () => {
  const adapter = new FreeLLMAPIAdapter('key', 'http://127.0.0.1:31415/v1', {
    [request.model]: 'approved-provider/approved-model',
  });
  globalThis.fetch = (async () => new Response(JSON.stringify({
    error: { message: 'free tier quota exhausted' },
  }), { status: 429, headers: { 'content-type': 'application/json' } })) as typeof fetch;
  try {
    await assert.rejects(adapter.generate(request), AiProviderQuotaExceededError);
    globalThis.fetch = (async () => new Response(JSON.stringify({
      error: { message: 'too many requests' },
    }), { status: 429, headers: { 'content-type': 'application/json' } })) as typeof fetch;
    await assert.rejects(adapter.generate(request), AiProviderRateLimitError);
    globalThis.fetch = (async () => new Response(JSON.stringify({
      error: { message: 'invalid API key' },
    }), { status: 401, headers: { 'content-type': 'application/json' } })) as typeof fetch;
    await assert.rejects(adapter.generate(request), AiGatewayBlockedError);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Google AI Studio adapter maps chat messages to Gemini generateContent and parses usage', async () => {
  let body: any;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    assert.match(String(input), /generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-2\.5-flash:generateContent$/);
    assert.equal((init?.headers as Record<string, string>)['x-goog-api-key'], 'fixture-gemini-key');
    body = JSON.parse(String(init?.body));
    return new Response(JSON.stringify({
      responseId: 'gemini-fixture-id',
      candidates: [{ content: { parts: [{ text: 'Gemini fixture result' }] } }],
      usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 6, totalTokenCount: 11 },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;

  try {
    const adapter = new GoogleAIStudioAdapter('fixture-gemini-key');
    const result = await adapter.generate({
      model: 'gemini-2.5-flash',
      messages: [
        { role: 'system', content: 'Follow the policy.' },
        { role: 'user', content: 'Hello' },
      ],
      maxTokens: 128,
    });
    assert.deepEqual(body.systemInstruction.parts[0].text, 'Follow the policy.');
    assert.equal(body.contents[0].role, 'user');
    assert.equal(result.content, 'Gemini fixture result');
    assert.equal(result.usage?.totalTokens, 11);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Google AI Studio does not treat authentication errors as failover candidates', async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({
    error: { message: 'API key invalid' },
  }), { status: 403, headers: { 'content-type': 'application/json' } })) as typeof fetch;
  try {
    await assert.rejects(new GoogleAIStudioAdapter('fixture-key').generate({
      model: 'gemini-2.5-flash',
      messages: request.messages,
    }), AiGatewayBlockedError);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('network and timeout conditions have a typed unavailable classification', () => {
  assert.equal(new AiProviderUnavailableError().name, 'AiProviderUnavailableError');
});
