import assert from 'node:assert/strict';
import test from 'node:test';
import { LeadDatabase } from './index';

test('AI gateway policy store starts with no approvals', () => {
  const db = new LeadDatabase(':memory:');
  try {
    assert.deepEqual(db.getAiModelApprovals(), []);
  } finally {
    db.close();
  }
});

test('AI gateway quota reservations fail closed for zero or invalid limits', () => {
  const db = new LeadDatabase(':memory:');
  try {
    assert.equal(db.reserveAiQuotaSlotAtomic('freellmapi', 'fixture-model', 0, 1), false);
    assert.equal(db.reserveAiQuotaSlotAtomic('freellmapi', 'fixture-model', 1, 0), false);
    assert.equal(db.reserveAiQuotaSlotAtomic('freellmapi', 'fixture-model', 1.5, 1), false);
  } finally {
    db.close();
  }
});

test('AI gateway quota reservations enforce provider/model daily and per-minute limits atomically', () => {
  const db = new LeadDatabase(':memory:');
  try {
    const now = Date.UTC(2026, 11, 24, 10, 0, 0);
    assert.equal(db.reserveAiQuotaSlotAtomic('freellmapi', 'model-a', 2, 1, now), true);
    assert.equal(db.reserveAiQuotaSlotAtomic('freellmapi', 'model-a', 2, 1, now + 1000), false,
      'per-minute limit should block a second reservation');
    assert.equal(db.reserveAiQuotaSlotAtomic('openrouter', 'model-a', 1, 1, now + 1000), true,
      'a different provider has a separate quota bucket');
    assert.equal(db.reserveAiQuotaSlotAtomic('freellmapi', 'model-b', 1, 1, now + 1000), true,
      'a different model has a separate quota bucket');
    assert.equal(db.reserveAiQuotaSlotAtomic('freellmapi', 'model-a', 2, 1, now + 61000), true,
      'per-minute bucket should recover after its window');
    assert.equal(db.reserveAiQuotaSlotAtomic('freellmapi', 'model-a', 2, 2, now + 62000), false,
      'daily limit should remain enforced after the minute window resets');
  } finally {
    db.close();
  }
});
