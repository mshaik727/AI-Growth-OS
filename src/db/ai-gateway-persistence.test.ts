import assert from 'node:assert/strict';
import test from 'node:test';
import { LeadDatabase } from './index';

const evidence = {
  zeroCostSource: 'https://provider.example/pricing',
  accountEligibilitySource: 'https://provider.example/account-eligibility',
  quotaSource: 'https://provider.example/quotas',
  billingHardStopSource: 'https://provider.example/billing-controls',
  commercialUseSource: 'https://provider.example/terms',
  verifiedAt: '2026-12-24T00:00:00.000Z',
  expectedRoutedVia: 'fixture-upstream-route',
};

function approve(db: LeadDatabase, provider: 'freellmapi' | 'openrouter' | 'google-ai-studio', model: string, dailyLimit = 2, requestsPerMinute = 1) {
  assert.equal(db.saveAiModelApproval({
    provider, model, dailyLimit, requestsPerMinute,
    approvedBy: 'automated-test-fixture', evidence,
  }), true);
}

test('AI gateway policy store starts with no approvals', () => {
  const db = new LeadDatabase(':memory:');
  try {
    assert.deepEqual(db.getAiModelApprovals(), []);
  } finally {
    db.close();
  }
});

test('AI gateway approval rejects incomplete or non-HTTPS evidence', () => {
  const db = new LeadDatabase(':memory:');
  try {
    assert.equal(db.saveAiModelApproval({
      provider: 'freellmapi', model: 'fixture-model', dailyLimit: 2, requestsPerMinute: 1,
      approvedBy: 'test', evidence: { ...evidence, billingHardStopSource: 'not-a-url' },
    }), false);
    assert.deepEqual(db.getAiModelApprovals(), []);
  } finally {
    db.close();
  }
});

test('AI gateway persists only exact enabled approvals with evidence', () => {
  const db = new LeadDatabase(':memory:');
  try {
    approve(db, 'freellmapi', 'fixture-model');
    const rows = db.getAiModelApprovals();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].provider, 'freellmapi');
    assert.equal(rows[0].model, 'fixture-model');
    assert.equal(rows[0].enabled, true);
    assert.equal(rows[0].zeroCostVerified, true);
    assert.equal(rows[0].accountQuotaVerified, true);
    assert.equal(rows[0].billingHardStopVerified, true);
    assert.equal(rows[0].commercialUseVerified, true);
    assert.equal(rows[0].dailyLimit, 2);
    assert.equal(rows[0].requestsPerMinute, 1);
  } finally {
    db.close();
  }
});

test('AI gateway quota reservations fail closed without exact approval or positive limits', () => {
  const db = new LeadDatabase(':memory:');
  try {
    const now = Date.UTC(2026, 11, 24, 10, 0, 0);
    assert.equal(db.reserveAiQuotaSlotAtomic('freellmapi', 'fixture-model', 2, 1, now), false);
    approve(db, 'freellmapi', 'fixture-model');
    assert.equal(db.reserveAiQuotaSlotAtomic('freellmapi', 'fixture-model', 0, 1, now), false);
    assert.equal(db.reserveAiQuotaSlotAtomic('freellmapi', 'fixture-model', 2, 0, now), false);
    assert.equal(db.reserveAiQuotaSlotAtomic('freellmapi', 'different-model', 2, 1, now), false);
  } finally {
    db.close();
  }
});

test('AI gateway quota reservations enforce provider-shared daily and per-minute ceilings', () => {
  const db = new LeadDatabase(':memory:');
  try {
    const now = Date.UTC(2026, 11, 24, 10, 0, 0);
    approve(db, 'freellmapi', 'model-a', 2, 1);
    approve(db, 'freellmapi', 'model-b', 2, 1);
    approve(db, 'openrouter', 'model-a', 1, 1);

    assert.equal(db.reserveAiQuotaSlotAtomic('freellmapi', 'model-a', 2, 1, now), true);
    assert.equal(db.reserveAiQuotaSlotAtomic('freellmapi', 'model-b', 2, 1, now + 1000), false,
      'models on the same provider share the per-minute ceiling');
    assert.equal(db.reserveAiQuotaSlotAtomic('openrouter', 'model-a', 1, 1, now + 1000), true,
      'a different provider has an independent quota bucket');
    assert.equal(db.reserveAiQuotaSlotAtomic('freellmapi', 'model-b', 2, 1, now + 61000), true,
      'the provider minute bucket recovers after its window');
    assert.equal(db.reserveAiQuotaSlotAtomic('freellmapi', 'model-a', 2, 1, now + 122000), false,
      'all models on the provider share the daily ceiling');
  } finally {
    db.close();
  }
});


test('OpenRouter approval synchronises only the exact approved model into its legacy catalogue', () => {
  const db = new LeadDatabase(':memory:');
  try {
    const before = db.getOpenRouterModels();
    assert.ok(before.every(model => model.is_free === 0 && model.daily_limit === 0 && model.rate_limit_per_minute === 0));

    approve(db, 'openrouter', 'publisher/verified-model:free', 50, 20);

    const approved = db.getModelInfo('publisher/verified-model:free');
    assert.ok(approved);
    assert.equal(approved.is_free, 1);
    assert.equal(approved.daily_limit, 50);
    assert.equal(approved.rate_limit_per_minute, 20);
    assert.equal(approved.display_name, 'publisher/verified-model:free');

    const unrelated = db.getOpenRouterModels().filter(model => model.model_id !== 'publisher/verified-model:free');
    assert.ok(unrelated.every(model => model.is_free === 0 && model.daily_limit === 0 && model.rate_limit_per_minute === 0));
    assert.equal(db.reserveQuotaSlotAtomic('publisher/verified-model:free'), true);
    assert.equal(db.reserveQuotaSlotAtomic('qwen/qwen3.8-27b:free'), false);
  } finally {
    db.close();
  }
});
