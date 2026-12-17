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

    let hardCapFetchCalled = false;
    global.fetch = async () => {
      hardCapFetchCalled = true;
      return new Response('{}', { status: 200 });
    };
    const hardCap = new CloudflareEmbeddingService({
      enabled: true,
      accountId: 'test-account',
      apiToken: 'test-token',
      dailyCharacterBudget: 600_000
    });
    await assert.rejects(() => hardCap.embed(Array.from({ length: 64 }, () => 'x'.repeat(8000))), /budget exhausted/);
    assert.equal(hardCapFetchCalled, false, 'hard application ceiling must block the request before network access');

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


    let concurrentFetches = 0;
    global.fetch = async (_input: any, _init?: RequestInit) => {
      concurrentFetches++;
      return new Response(JSON.stringify({
        success: true,
        result: { data: [new Array(1024).fill(0.02)] }
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    const concurrentA = new CloudflareEmbeddingService({
      enabled: true, accountId: 'test-account', apiToken: 'test-token', dailyCharacterBudget: 1000
    });
    const concurrentB = new CloudflareEmbeddingService({
      enabled: true, accountId: 'test-account', apiToken: 'test-token', dailyCharacterBudget: 1000
    });
    const outcomes = await Promise.all([
      concurrentA.embed(['a'.repeat(600)]).then(() => true, () => false),
      concurrentB.embed(['b'.repeat(600)]).then(() => true, () => false)
    ]);
    assert.equal(outcomes.filter(Boolean).length, 1, 'atomic budget reservation must allow only one concurrent request');
    assert.equal(concurrentFetches, 1, 'the over-budget concurrent request must not reach Cloudflare');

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
