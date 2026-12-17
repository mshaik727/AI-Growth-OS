import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { registerRoutes } from '../routes';
import { getDatabase, resetDatabase, setTestDatabase } from '../../db';

async function run(): Promise<void> {
  setTestDatabase(':memory:');
  const app = Fastify({ logger: false });
  try {
    const taskId = 'worker-integration-task';
    assert.equal(getDatabase().createResearchTask({
      id: taskId,
      query: 'dentists',
      location: 'Bengaluru, India',
      maxLeads: 5
    }), true);

    registerRoutes(app, {
      APPROVED_ZERO_COST_PROVIDERS: '',
      GEOAPIFY_API_KEY: '',
      GEOAPIFY_FREE_PLAN_CONFIRMED: false,
      CLOUDFLARE_EMBEDDINGS_ENABLED: false,
      CLOUDFLARE_WORKERS_FREE_PLAN_CONFIRMED: false
    }, {
      startResearchWorker: true,
      registry: { searchAll: async () => [], getQuotaInfo: () => [] } as any,
      openRouterService: { generate: async () => { throw new Error('AI provider disabled in offline worker test'); } } as any,
      crawler: {} as any,
      extractor: {} as any
    });

    await app.ready();
    const health = await app.inject({ method: 'GET', url: '/health' });
    assert.equal(health.statusCode, 200);

    const deadline = Date.now() + 5000;
    let task = getDatabase().getResearchTask(taskId);
    while (task?.status !== 'completed' && task?.status !== 'failed' && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 50));
      task = getDatabase().getResearchTask(taskId);
    }
    assert.equal(task?.status, 'completed', 'background worker should claim and finish a queued task even when external AI is unavailable');
    assert.equal(task?.attempt_count, 1, 'worker should claim the task once');
    assert.equal(JSON.parse(String(task?.results_json)).researchStatus, 'analysis_unavailable');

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
