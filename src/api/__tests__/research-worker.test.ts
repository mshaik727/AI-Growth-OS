import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { registerRoutes } from '../routes';
import { resetDatabase, setTestDatabase } from '../../db';

async function run(): Promise<void> {
  setTestDatabase(':memory:');
  const app = Fastify({ logger: false });
  try {
    registerRoutes(app, {
      APPROVED_ZERO_COST_PROVIDERS: '',
      GEOAPIFY_API_KEY: '',
      GEOAPIFY_FREE_PLAN_CONFIRMED: false,
      CLOUDFLARE_EMBEDDINGS_ENABLED: false,
      CLOUDFLARE_WORKERS_FREE_PLAN_CONFIRMED: false
    }, {
      startResearchWorker: true,
      registry: { searchAll: async () => [], getQuotaInfo: () => [] } as any,
      openRouterService: { generate: async () => ({}) } as any,
      crawler: {} as any,
      extractor: {} as any
    });

    await app.ready();
    const health = await app.inject({ method: 'GET', url: '/health' });
    assert.equal(health.statusCode, 200);
    await app.close();
    console.log('Research worker lifecycle test passed');
  } finally {
    if (!app.server.listening) {
      try { await app.close(); } catch {}
    }
    resetDatabase();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
