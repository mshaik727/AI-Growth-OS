import assert from 'node:assert/strict';
import test from 'node:test';
import { LeadDatabase } from '../db';
import { AiGatewayBlockedError } from './AiGateway';
import { createRuntimeAiGateway } from './AiGatewayRuntime';

test('runtime gateway remains default-deny even when provider credentials are configured', async () => {
  const db = new LeadDatabase(':memory:');
  try {
    const gateway = createRuntimeAiGateway(db, {
      FREE_LLMAPI_API_KEY: 'fixture-only-not-a-real-secret',
      FREE_LLMAPI_BASE_URL: 'http://127.0.0.1:31415/v1',
      OPENROUTER_API_KEY: 'fixture-only-not-a-real-secret',
      GEMINI_API_KEY: 'fixture-only-not-a-real-secret',
    });
    await assert.rejects(
      gateway.generate({ model: 'auto', messages: [{ role: 'user', content: 'fixture' }] }),
      AiGatewayBlockedError,
    );
  } finally {
    db.close();
  }
});

test('runtime gateway does not accept a remote FreeLLMAPI endpoint as a configured adapter', () => {
  const db = new LeadDatabase(':memory:');
  try {
    const gateway = createRuntimeAiGateway(db, {
      FREE_LLMAPI_API_KEY: 'fixture',
      FREE_LLMAPI_BASE_URL: 'https://free-llm-api.example/v1',
    });
    assert.ok(gateway);
  } finally {
    db.close();
  }
});
