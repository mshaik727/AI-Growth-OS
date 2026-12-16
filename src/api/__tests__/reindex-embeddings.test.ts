import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerRoutes } from '../routes';
import { resetDatabase, setTestDatabase } from '../../db';

async function run(): Promise<void> {
  const directory = mkdtempSync(join(tmpdir(), 'ai-growth-os-reindex-'));
  const dbPath = join(directory, 'leads.db');
  let app: ReturnType<typeof Fastify> | undefined;

  const vector = new Array(1024).fill(0);
  vector[0] = 1;
  let quotaExhausted = true;
  let providerCalls = 0;
  const embeddingService = {
    modelId: '@cf/baai/bge-m3',
    isEnabled: () => true,
    embed: async (texts: string[]) => {
      providerCalls++;
      if (quotaExhausted) {
        throw new Error('Cloudflare embedding application budget exhausted; no paid fallback is configured');
      }
      return texts.map(() => [...vector]);
    }
  };

  try {
    const db = setTestDatabase(dbPath);
    for (let index = 1; index <= 3; index++) {
      db.addLead({
        name: 'Reindex Test Lead ' + index,
        category: 'dentist',
        description: 'Public dental services for reindex regression testing',
        source: 'reindex-test'
      });
    }

    app = Fastify({ logger: false });
    registerRoutes(app, {}, { embeddingService: embeddingService as any, startResearchWorker: false });
    await app.ready();

    const exhausted = await app.inject({
      method: 'POST',
      url: '/leads/reindex-embeddings',
      payload: { limit: 2 }
    });
    assert.equal(exhausted.statusCode, 200);
    assert.deepEqual(exhausted.json(), {
      requested: 2,
      processed: 0,
      remaining: 3,
      model: '@cf/baai/bge-m3'
    });
    assert.equal(providerCalls, 1, 'quota exhaustion should attempt only one bounded batch');

    quotaExhausted = false;
    const firstBatch = await app.inject({
      method: 'POST',
      url: '/leads/reindex-embeddings',
      payload: { limit: 2 }
    });
    assert.equal(firstBatch.statusCode, 200);
    assert.deepEqual(firstBatch.json(), {
      requested: 2,
      processed: 2,
      remaining: 1,
      model: '@cf/baai/bge-m3'
    });

    // Simulate a process restart: close the API/database, reopen the same
    // disposable SQLite file, and resume only records still missing vectors.
    await app.close();
    app = undefined;
    resetDatabase();

    const reopened = setTestDatabase(dbPath);
    assert.equal(reopened.countLeadsMissingEmbeddings(), 1);
    app = Fastify({ logger: false });
    registerRoutes(app, {}, { embeddingService: embeddingService as any, startResearchWorker: false });
    await app.ready();

    const resumed = await app.inject({
      method: 'POST',
      url: '/leads/reindex-embeddings',
      payload: { limit: 2 }
    });
    assert.equal(resumed.statusCode, 200);
    assert.deepEqual(resumed.json(), {
      requested: 1,
      processed: 1,
      remaining: 0,
      model: '@cf/baai/bge-m3'
    });

    const repeated = await app.inject({
      method: 'POST',
      url: '/leads/reindex-embeddings',
      payload: { limit: 2 }
    });
    assert.equal(repeated.statusCode, 200);
    assert.deepEqual(repeated.json(), {
      requested: 0,
      processed: 0,
      remaining: 0,
      model: '@cf/baai/bge-m3'
    });
    assert.equal(reopened.countLeadsMissingEmbeddings(), 0);

    console.log('Embedding reindex quota-stop, restart-resume and idempotency tests passed');
  } finally {
    if (app) await app.close();
    resetDatabase();
    rmSync(directory, { recursive: true, force: true });
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
