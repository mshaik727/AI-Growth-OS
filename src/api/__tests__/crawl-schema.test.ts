import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { setTestDatabase, resetDatabase } from '../../db';
import { registerRoutes } from '../routes';

async function run(): Promise<void> {
  setTestDatabase(':memory:');
  const app = Fastify({ logger: false, ajv: { customOptions: { removeAdditional: false } } });
  let receivedOptions: Record<string, unknown> | undefined;
  try {
    registerRoutes(app, {}, {
      registry: { searchAll: async () => [], getQuotaInfo: () => [] } as any,
      openRouterService: { generate: async () => { throw new Error('not used'); } } as any,
      crawler: {
        crawlMultiple: async (_urls: string[], options: Record<string, unknown>) => {
          receivedOptions = options;
          return [];
        }
      } as any,
      extractor: {} as any,
      startResearchWorker: false
    });
    await app.ready();

    const localHostOverride = await app.inject({
      method: 'POST',
      url: '/crawl',
      payload: { urls: ['https://example.test'], options: { allowLocalHost: true } }
    });
    assert.equal(localHostOverride.statusCode, 400, 'caller must not supply an SSRF local-host override');

    const unknownOption = await app.inject({
      method: 'POST',
      url: '/crawl',
      payload: { urls: ['https://example.test'], options: { arbitrary: 'value' } }
    });
    assert.equal(unknownOption.statusCode, 400, 'unknown crawler options must be rejected');

    const valid = await app.inject({
      method: 'POST',
      url: '/crawl',
      payload: {
        urls: ['https://example.test'],
        options: { timeout: 5000, batchSize: 2, delay: 100, maxResponseSize: 4096 }
      }
    });
    assert.equal(valid.statusCode, 200);
    assert.deepEqual(receivedOptions, { timeout: 5000, batchSize: 2, delay: 100, maxResponseSize: 4096 });

    const outOfRange = await app.inject({
      method: 'POST',
      url: '/crawl',
      payload: { urls: ['https://example.test'], options: { batchSize: 500 } }
    });
    assert.equal(outOfRange.statusCode, 400, 'crawler concurrency must be bounded by schema');

    console.log('Crawler API option validation tests passed');
  } finally {
    await app.close();
    resetDatabase();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
