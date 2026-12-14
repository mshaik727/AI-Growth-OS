import { LeadDatabase } from './index';
import * as fs from 'fs';
import * as path from 'path';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function runTests(): Promise<void> {
  let passed = 0;
  let failed = 0;

  function test(name: string, fn: () => void | Promise<void>): void {
    try {
      fn();
      console.log(`  ✓ ${name}`);
      passed++;
    } catch (e) {
      console.log(`  ✗ ${name}: ${(e as Error).message}`);
      failed++;
    }
  }

  async function asyncTest(name: string, fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
      console.log(`  ✓ ${name}`);
      passed++;
    } catch (e) {
      console.log(`  ✗ ${name}: ${(e as Error).message}`);
      failed++;
    }
  }

  console.log('QuotaRepository Tests');
  console.log('======================');

  const testDbPath = path.join(__dirname, '../../data/quota_test.db');
  if (fs.existsSync(testDbPath)) {
    fs.unlinkSync(testDbPath);
  }

  const db = new LeadDatabase(testDbPath);

  test('countReservationsInWindow returns 0 for new model', () => {
    const count = db.countReservationsInWindow('test-model', 60000);
    assert(count === 0, 'count should be 0');
  });

  test('countReservationsTodayUTC returns 0 for new model', () => {
    const count = db.countReservationsTodayUTC('test-model');
    assert(count === 0, 'count should be 0');
  });

  await asyncTest('reserveQuotaSlotAtomic reserves slot for free model', async () => {
    const result = db.reserveQuotaSlotAtomic('qwen/qwen3.8-27b:free');
    assert(result === true, 'reservation should succeed for free model');
  });

  await asyncTest('countReservationsTodayUTC increments after reservation', async () => {
    db.reserveQuotaSlotAtomic('qwen/qwen3.8-27b:free');
    const count = db.countReservationsTodayUTC('qwen/qwen3.8-27b:free');
    assert(count > 0, 'count should be greater than 0');
  });

  await asyncTest('per-minute rate limit enforced (shared quota)', async () => {
    // Clear existing reservations first
    db.clearReservationsForModel('qwen/qwen3.8-27b:free');
    // Reserve slots for one model - the shared quota should cap at 20
    let reserved = 0;
    for (let i = 0; i < 25; i++) {
      if (db.reserveQuotaSlotAtomic('google/gemma-4-31b-it:free')) {
        reserved++;
      }
    }
    assert(reserved <= 20, `should reserve at most 20 slots (shared quota), got ${reserved}`);
    // Total count should match what we reserved (shared quota, no model filter)
    const count = db.countReservationsInWindow('google/gemma-4-31b-it:free', 60000);
    assert(count === reserved, `count should match reserved count, got ${count}`);
  });

  test('reserveQuotaSlotAtomic returns false for non-free model', () => {
    const result = db.reserveQuotaSlotAtomic('openai/gpt-4');
    assert(result === false, 'reservation should fail for non-free model');
  });

  test('getModelInfo returns correct data for free models', () => {
    const modelInfo = db.getModelInfo('qwen/qwen3.8-27b:free');
    assert(modelInfo !== undefined, 'model info should exist');
    assert(modelInfo?.model_id === 'qwen/qwen3.8-27b:free', 'model_id should match');
    assert(modelInfo?.is_free === 1, 'should be marked as free');
    assert(modelInfo?.daily_limit === 50, 'daily limit should be 50');
    assert(modelInfo?.rate_limit_per_minute === 20, 'rate limit should be 20/min');
  });

  test('getOpenRouterModels returns all models', () => {
    const models = db.getOpenRouterModels();
    const findModel = (id: string) => models.find(m => m.model_id === id);
    assert(findModel('qwen/qwen3.8-27b:free') !== undefined, 'qwen model should exist');
    assert(findModel('google/gemma-4-31b-it:free') !== undefined, 'gemma model should exist');
  });

  test('getQuotaInfo returns correct info for known free model', () => {
    const info = db.getQuotaInfo('qwen/qwen3.8-27b:free');
    assert(info.dailyLimit === 50, 'daily limit should be 50');
    assert(info.usedToday > 0, 'used today should be greater than 0');
    assert(info.remaining >= 0, 'remaining should be non-negative');
  });

  test('clearReservationsForModel removes all reservations', () => {
    // First clear any existing reservations to ensure clean state
    db.clearReservationsForModel('qwen/qwen3.8-27b:free');
    db.clearReservationsForModel('google/gemma-4-31b-it:free');
    // Now create a new reservation
    db.reserveQuotaSlotAtomic('qwen/qwen3.8-27b:free');
    const cleared = db.clearReservationsForModel('qwen/qwen3.8-27b:free');
    assert(cleared > 0, 'should have cleared some reservations');
    const count = db.countReservationsTodayUTC('qwen/qwen3.8-27b:free');
    assert(count === 0, 'count should be 0 after clearing');
  });

  db.close();

  if (fs.existsSync(testDbPath)) {
    fs.unlinkSync(testDbPath);
  }

  console.log('=======================');
  console.log(`Results: ${passed} passed, ${failed} failed`);

  if (failed > 0) {
    process.exit(1);
  }
}

export { runTests };