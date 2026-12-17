import assert from 'node:assert/strict';
import { setTestDatabase, resetDatabase } from './db';

async function main(): Promise<void> {
  process.env.HOST = 'localhost';
  process.env.API_ACCESS_TOKEN = 'phase1-test-token-0123456789abcdef';
  process.env.RESEARCH_WORKER_ENABLED = 'false';
  setTestDatabase(':memory:');

  const { createServer } = await import('./server');
  const app = await createServer();
  try {
    const health = await app.inject({ method: 'GET', url: '/health' });
    assert.equal(health.statusCode, 200, 'health check remains available without credentials');

    const dashboardDenied = await app.inject({ method: 'GET', url: '/' });
    assert.equal(dashboardDenied.statusCode, 401, 'dashboard requires bearer token when configured');

    const dashboardAllowed = await app.inject({
      method: 'GET',
      url: '/',
      headers: { authorization: 'Bearer phase1-test-token-0123456789abcdef' }
    });
    assert.equal(dashboardAllowed.statusCode, 200, 'dashboard accepts the configured bearer token');

    const apiDenied = await app.inject({ method: 'GET', url: '/providers/quotas' });
    assert.equal(apiDenied.statusCode, 401, 'API routes require bearer token when configured');

    const apiAllowed = await app.inject({
      method: 'GET',
      url: '/providers/quotas',
      headers: { authorization: 'Bearer phase1-test-token-0123456789abcdef' }
    });
    assert.equal(apiAllowed.statusCode, 200, 'API accepts the configured bearer token');

    console.log('Server authentication tests: passed');
  } finally {
    await app.close();
    resetDatabase();
    delete process.env.HOST;
    delete process.env.API_ACCESS_TOKEN;
    delete process.env.RESEARCH_WORKER_ENABLED;
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
