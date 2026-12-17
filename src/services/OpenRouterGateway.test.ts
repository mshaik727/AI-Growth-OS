import assert from 'node:assert/strict';
import { setTestDatabase, resetDatabase } from '../db';
import { OpenRouterService } from './OpenRouterService';

async function main(): Promise<void> {
  const originalFetch = global.fetch;
  setTestDatabase(':memory:');
  try {
    let requestedUrl = '';
    let requestedModel = '';
    global.fetch = async (input: any, init?: RequestInit) => {
      requestedUrl = String(input);
      requestedModel = JSON.parse(String(init?.body || '{}')).model;
      return new Response(JSON.stringify({
        id: 'gateway-test',
        object: 'chat.completion',
        created: 1,
        model: requestedModel,
        choices: [{ index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };

    const gateway = new OpenRouterService('test-unified-key', 'http://localhost:3001/v1');
    const response = await gateway.generate({
      model: 'qwen/qwen3.8-27b:free',
      messages: [{ role: 'user', content: 'hello' }]
    });
    assert.equal(requestedUrl, 'http://localhost:3001/v1/chat/completions');
    assert.equal(requestedModel, 'qwen/qwen3.8-27b:free');
    assert.equal(response.choices[0].message.content, 'ok');
    console.log('OpenAI-compatible local gateway test passed');
  } finally {
    global.fetch = originalFetch;
    resetDatabase();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
