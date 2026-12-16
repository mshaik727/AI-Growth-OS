import assert from 'node:assert/strict';
import { setTestDatabase, resetDatabase } from '../db';
import { CloudflareEmbeddingService, CLOUDFLARE_BGE_M3_MODEL_ID } from './CloudflareEmbeddingService';

async function run(): Promise<void> {
  const originalFetch = global.fetch;
  setTestDatabase(':memory:');
  try {
    let requestUrl = '';
    let requestAuthorization = '';
    let requestTexts: string[] = [];
    global.fetch = async (input: any, init?: RequestInit) => {
      requestUrl = String(input);
      requestAuthorization = new Headers(init?.headers).get('Authorization') || '';
      const body = JSON.parse(String(init?.body || '{}'));
      requestTexts = body.text;
      return new Response(JSON.stringify({
        success: true,
        result: {
          shape: [requestTexts.length, 1024],
          data: requestTexts.map(() => new Array(1024).fill(0.01)),
          pooling: 'mean'
        },
        errors: [],
        messages: []
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };

    const service = new CloudflareEmbeddingService({
      enabled: true,
      accountId: 'test-account',
      apiToken: 'test-token',
      dailyCharacterBudget: 1000
    });
    assert.equal(service.isEnabled(), true);
    const texts = ['Category: dentist\nDescription: public dental services'];
    const vectors = await service.embed(texts);
    assert.equal(vectors.length, 1);
    assert.equal(vectors[0].length, 1024);
    assert.equal(requestUrl, `https://api.cloudflare.com/client/v4/accounts/test-account/ai/run/${CLOUDFLARE_BGE_M3_MODEL_ID}`);
    assert.equal(requestAuthorization, 'Bearer test-token');
    assert.deepEqual(requestTexts, texts);

    const capped = new CloudflareEmbeddingService({
      enabled: true,
      accountId: 'test-account',
      apiToken: 'test-token',
      dailyCharacterBudget: 1
    });
    let budgetRejected = false;
    try {
      await capped.embed(['this must not be sent']);
    } catch (error) {
      budgetRejected = String(error).includes('budget exhausted');
    }
    assert.equal(budgetRejected, true, 'must stop before exceeding the local budget');

    let disabledFetchCalled = false;
    global.fetch = async () => {
      disabledFetchCalled = true;
      return new Response('{}', { status: 200 });
    };
    const disabled = new CloudflareEmbeddingService({ enabled: false, accountId: 'x', apiToken: 'y' });
    await assert.rejects(() => disabled.embed(['test']), /disabled/);
    assert.equal(disabledFetchCalled, false, 'disabled embeddings must not call any provider');

    global.fetch = async () => new Response(JSON.stringify({
      success: true,
      result: { data: [[0.1, 0.2]] }
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    const invalid = new CloudflareEmbeddingService({
      enabled: true,
      accountId: 'test-account',
      apiToken: 'test-token',
      dailyCharacterBudget: 1000
    });
    await assert.rejects(() => invalid.embed(['invalid vector fixture']), /invalid dimension/);

    console.log('Cloudflare embedding safety tests passed');
  } finally {
    global.fetch = originalFetch;
    resetDatabase();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
