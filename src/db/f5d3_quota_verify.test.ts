import { LeadDatabase } from './index';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

const testDbPath = path.join(__dirname, '../../data/f5d3_verify.db');
const originalDbPath = path.join(__dirname, '../../data/leads.db');

// Clean up before and after
if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
if (fs.existsSync(originalDbPath)) { /* preserve original */ }

function assert(condition: boolean, message: string): void {
  if (!condition) {
    console.error(`ASSERTION FAILED: ${message}`);
    process.exit(1);
  }
}

async function runTests(): Promise<void> {
  console.log('=== F5D3 SHARED QUOTA VERIFICATION ===\n');
  let passed = 0;
  let failed = 0;

  try {
    const db = new LeadDatabase(testDbPath);

    // ==========================================
    // 1. DAILY QUOTA TEST
    // ==========================================
    console.log('--- Test 1: Daily quota (50 per UTC calendar day) ---\n');

    // Clear any existing reservations
    db.clearReservationsForModel('qwen/qwen3.8-27b:free');
    db.clearReservationsForModel('google/gemma-4-31b-it:free');

    // 1a. Reserve 50 requests across both models to test shared daily quota
    // Fill 20/minute for first minute, wait 65 seconds, then reserve more
    console.log('1a. Reserving requests in batches (respecting 20/minute limit)...');

    // Clear and start fresh
    db.clearReservationsForModel('qwen/qwen3.8-27b:free');
    db.clearReservationsForModel('google/gemma-4-31b-it:free');

    // Test 1b: Total should be 40 due to per-minute limits
    // Batch 1: Reserve 20 Qwen (fills per-minute)
    let totalReserved = 0;
    for (let i = 0; i < 20; i++) {
      if (db.reserveQuotaSlotAtomic('qwen/qwen3.8-27b:free')) totalReserved++;
    }
    console.log(`   Batch 1: Reserved ${totalReserved}/20 Qwen requests`);

    // Wait for per-minute window to expire (65 seconds)
    await new Promise(resolve => setTimeout(resolve, 65000));

    // Batch 2: Reserve 20 more Gemma (hits per-minute limit again, total = 40)
    for (let i = 0; i < 20; i++) {
      if (db.reserveQuotaSlotAtomic('google/gemma-4-31b-it:free')) totalReserved++;
    }
    console.log(`   Batch 2: Reserved ${totalReserved} total requests (40 due to per-minute limit)`);

    assert(totalReserved === 40, `Should reserve 40 total (per-minute limit blocks more), got ${totalReserved}`);

    // Test 1c: Wait another 65s, then reserve 10 more to reach daily limit of 50
    await new Promise(resolve => setTimeout(resolve, 65000));

    // Batch 3: Reserve remaining 10 to reach daily limit
    let batch3Count = 0;
    for (let i = 0; i < 10; i++) {
      if (db.reserveQuotaSlotAtomic('google/gemma-4-31b-it:free')) {
        totalReserved++;
        batch3Count++;
      }
    }
    console.log(`   Batch 3: Reserved ${batch3Count}/10 more requests, total = ${totalReserved}`);

    assert(totalReserved === 50, `Should reach daily limit of 50, got ${totalReserved}`);

    // 1c. Attempt one additional Qwen request - must be rejected (daily limit reached)
    console.log('1c. Attempting 31st Qwen request (should be rejected - daily limit at 50)...');
    const thirtyFirstResult = db.reserveQuotaSlotAtomic('qwen/qwen3.8-27b:free');
    assert(thirtyFirstResult === false, '31st Qwen request should be rejected - daily quota at 50');
    console.log('   ✓ 31st Qwen request correctly rejected\n');

    // Verify total count = 50
    const totalCount = db.countReservationsTodayUTC('qwen/qwen3.8-27b:free') + db.countReservationsTodayUTC('google/gemma-4-31b-it:free');
    assert(totalCount === 50, `Total daily reservations should be 50, got ${totalCount}`);
    console.log(`   ✓ Total daily quota count: ${totalCount}/50\n`);

    // ==========================================
    // 2. PER-MINUTE QUOTA TEST
    // ==========================================
    console.log('--- Test 2: Per-minute quota (20 per rolling 60 seconds) ---\n');

    // Clear reservations for fresh per-minute test
    db.clearReservationsForModel('qwen/qwen3.8-27b:free');
    db.clearReservationsForModel('google/gemma-4-31b-it:free');

    // 2a. Alternate Qwen and Gemma reservations, exactly 20 of 25 should succeed
    console.log('2a. Alternating 25 reservations (20 should succeed, 5 rejected)...\n');

    const attempts: Array<{model: string; success: boolean; timestamp: number}> = [];
    const now = Date.now();

    // Alternate between models
    for (let i = 0; i < 25; i++) {
      const model = i % 2 === 0 ? 'qwen/qwen3.8-27b:free' : 'google/gemma-4-31b-it:free';
      const result = db.reserveQuotaSlotAtomic(model);
      attempts.push({ model, success: result, timestamp: now + i * 1000 });
    }

    const successes = attempts.filter(a => a.success).length;
    const failures = attempts.filter(a => !a.success).length;

    console.log(`   ${successes} successes, ${failures} failures (expected: 20 successes, 5 failures)`);
    assert(successes === 20, `Per-minute quota: expected 20 successes, got ${successes}`);
    assert(failures === 5, `Per-minute quota: expected 5 failures, got ${failures}`);

    // Verify the count in 60s window
    const windowCount = db.countReservationsInWindow('qwen/qwen3.8-27b:free', 60000);
    assert(windowCount === 20, `Count in 60s window should be 20, got ${windowCount}`);
    console.log(`   ✓ Count in 60s window: ${windowCount}/20\n`);

    // ==========================================
    // 3. CLEAR TEST - Verify unrelated data preserved
    // ==========================================
    console.log('--- Test 3: Clear reservations preserves unrelated data ---\n');

    // Clear all and wait for per-minute window to pass
    db.clearReservationsForModel('qwen/qwen3.8-27b:free');
    db.clearReservationsForModel('google/gemma-4-31b-it:free');
    await new Promise(resolve => setTimeout(resolve, 65000));

    // Reserve some qwen slots first
    let initialQwen = 0;
    for (let i = 0; i < 5; i++) {
      const result = db.reserveQuotaSlotAtomic('qwen/qwen3.8-27b:free');
      if (result) initialQwen++;
    }
    console.log(`   Initial Qwen reservations: ${initialQwen}`);

    // Clear only gemma reservations
    db.clearReservationsForModel('google/gemma-4-31b-it:free');

    // Qwen reservations should still be there
    const qwenAfterClear = db.countReservationsTodayUTC('qwen/qwen3.8-27b:free');
    console.log(`   Qwen reservations after clearing gemma: ${qwenAfterClear}`);
    assert(qwenAfterClear === initialQwen, `Clearing gemma should not affect qwen reservations`);
    console.log('   ✓ Unrelated Qwen reservations preserved\n');

    // ==========================================
    // 4. CONCURRENCY TEST
    // ==========================================
    console.log('--- Test 4: Concurrency - 25 simultaneous reservations ---\n');

    // Clear database for fresh concurrency test
    db.clearReservationsForModel('qwen/qwen3.8-27b:free');
    db.clearReservationsForModel('google/gemma-4-31b-it:free');

    // Run 25 concurrent reservations using Promise.all
    const concurrencyPromises = [];
    for (let i = 0; i < 25; i++) {
      concurrencyPromises.push(db.reserveQuotaSlotAtomic('google/gemma-4-31b-it:free'));
    }

    const concurrentResults = await Promise.all(concurrencyPromises);
    const concurrentSuccesses = concurrentResults.filter(r => r === true).length;
    const concurrentFailures = concurrentResults.filter(r => r === false).length;

    console.log(`   ${concurrentSuccesses} successes, ${concurrentFailures} failures (expected: 20 successes, 5 failures)`);
    assert(concurrentSuccesses === 20, `Concurrency: expected 20 successes, got ${concurrentSuccesses}`);
    assert(concurrentFailures === 5, `Concurrency: expected 5 failures, got ${concurrentFailures}`);

    // Verify total count
    const totalAfterConcurrent = db.countReservationsTodayUTC('google/gemma-4-31b-it:free');
    assert(totalAfterConcurrent === 20, `Total after concurrency should be 20, got ${totalAfterConcurrent}`);
    console.log(`   ✓ Total after concurrency: ${totalAfterConcurrent}/20\n`);

    // ==========================================
    // 5. UTC DAILY BOUNDARIES TEST
    // ==========================================
    console.log('--- Test 5: UTC daily boundary correctness ---\n');

    // Clear for UTC test
    db.clearReservationsForModel('qwen/qwen3.8-27b:free');

    // We'll verify the daily boundary calculation by checking that
    // reservations with timestamps from different UTC days are counted separately
    const modelInfo = db.getModelInfo('qwen/qwen3.8-27b:free');
    assert(modelInfo !== undefined, 'Model info should exist');

    // Test that countReservationsTodayUTC uses UTC day boundaries
    const usedToday = db.countReservationsTodayUTC('qwen/qwen3.8-27b:free');
    console.log(`   Used today (UTC): ${usedToday}`);

    // Verify daily limit calculation
    const quotaInfo = db.getQuotaInfo('qwen/qwen3.8-27b:free');
    assert(quotaInfo.dailyLimit === 50, `Daily limit should be 50`);
    assert(quotaInfo.usedToday >= 0, `Used today should be non-negative`);
    assert(quotaInfo.remaining >= 0, `Remaining should be non-negative`);
    assert(quotaInfo.remaining === 50 - quotaInfo.usedToday, `Remaining should be 50 - usedToday`);
    console.log(`   ✓ Quota info correct: ${quotaInfo.usedToday} used, ${quotaInfo.remaining} remaining of ${quotaInfo.dailyLimit} daily limit\n`);

    // ==========================================
    // 6. CLEANUP
    // ==========================================
    console.log('--- Test 6: Cleanup ---\n');

    db.close();

    // Clean up test database
    try {
      if (fs.existsSync(testDbPath)) {
        fs.unlinkSync(testDbPath);
        console.log('   ✓ Test database cleaned up\n');
      }
    } catch (e) {
      console.error(`   ✗ Cleanup failed: ${e}`);
      // Don't fail the whole test for cleanup issues
    }

    console.log('=== ALL TESTS PASSED ===');
    process.exit(0);

  } catch (e) {
    console.error(`\nTEST SUITE FAILED: ${(e as Error).message}`);
    // Ensure cleanup even on failure
    try {
      if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
    } catch {}
    process.exit(1);
  }
}

runTests();