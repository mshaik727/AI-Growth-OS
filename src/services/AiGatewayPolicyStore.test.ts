import assert from 'node:assert/strict';
import test from 'node:test';
import { LeadDatabase } from '../db';
import { AiGatewayPolicyStore } from './AiGatewayPolicyStore';

function withDatabase(run: (db: LeadDatabase, store: AiGatewayPolicyStore) => void | Promise<void>) {
  return async () => {
    const db = new LeadDatabase(':memory:');
    try {
      await run(db, new AiGatewayPolicyStore(db));
    } finally {
      db.close();
    }
  };
}

test('empty approval registry returns no enabled models and blocks quota reservation', withDatabase(async (db, store) => {
  assert.deepEqual(store.getApprovals(), []);
  assert.equal(await store.reserve('freellmapi', 'pinned-model', 10, 2), false);
}));

test('quota reservation requires an exact enabled, fully verified provider/model approval', withDatabase(async (db, store) => {
  const raw = (db as any).db;
  raw.prepare(`
    INSERT INTO ai_model_approvals (
      provider, model, enabled, zero_cost_verified, account_quota_verified,
      billing_hard_stop_verified, commercial_use_verified, daily_limit, requests_per_minute
    ) VALUES (?, ?, 1, 1, 1, 1, 1, 2, 1)
  `).run('freellmapi', 'pinned-model');

  assert.equal(store.getApprovals().length, 1);
  assert.equal(await store.reserve('freellmapi', 'different-model', 2, 1), false);
  assert.equal(await store.reserve('freellmapi', 'pinned-model', 3, 1), false);
  assert.equal(await store.reserve('freellmapi', 'pinned-model', 2, 1), true);
  assert.equal(await store.reserve('freellmapi', 'pinned-model', 2, 1), false);
}));

test('a provider cannot spend another provider model quota', withDatabase(async (db, store) => {
  const raw = (db as any).db;
  raw.prepare(`
    INSERT INTO ai_model_approvals (
      provider, model, enabled, zero_cost_verified, account_quota_verified,
      billing_hard_stop_verified, commercial_use_verified, daily_limit, requests_per_minute
    ) VALUES (?, ?, 1, 1, 1, 1, 1, 5, 5)
  `).run('openrouter', 'pinned-model');

  assert.equal(await store.reserve('freellmapi', 'pinned-model', 5, 5), false);
  assert.equal(await store.reserve('openrouter', 'pinned-model', 5, 5), true);
}));
