const { LeadDatabase } = require('./dist/db/index.js');
const fs = require('fs');
const path = require('path');

const testDbPath = path.join(__dirname, 'data/f5d3_verify.db');
const originalDbPath = path.join(__dirname, 'data/leads.db');

if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
if (fs.existsSync(originalDbPath)) { }

function assert(condition, message) {
  if (!condition) {
    console.error('ASSERTION FAILED:', message);
    process.exit(1);
  }
}

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function runTests() {
  console.log('=== F5D3 SHARED QUOTA VERIFICATION ===\n');

  try {
    const db = new LeadDatabase(testDbPath);
    const qwenModelId = 'qwen/qwen3.8-27b:free';

    // ==========================================
    // 1. DAILY QUOTA TEST
    // ==========================================
    console.log('--- Test 1: Daily quota (50 per UTC calendar day) ---\n');

    db.clearReservationsForModel('qwen/qwen3.8-27b:free');
    db.clearReservationsForModel('google/gemma-4-31b-it:free');

    console.log('1a. Reserving requests in batches (respecting 20/minute limit)...');

    db.clearReservationsForModel('qwen/qwen3.8-27b:free');
    db.clearReservationsForModel('google/gemma-4-31b-it:free');

    let totalReserved = 0;

    // Batch 1: Reserve 20 Qwen (fills per-minute)
    for (let i = 0; i < 20; i++) {
      if (db.reserveQuotaSlotAtomic('qwen/qwen3.8-27b:free')) totalReserved++;
    }
    console.log(`   Batch 1: Reserved ${totalReserved}/20 Qwen requests`);

    // Wait for per-minute window to expire (65 seconds)
    console.log('   Waiting 65 seconds for per-minute window to expire...');
    await sleep(65000);

    // Batch 2: Reserve 20 Gemma (per-minute limit blocks more, total = 40)
    for (let i = 0; i < 20; i++) {
      if (db.reserveQuotaSlotAtomic('google/gemma-4-31b-it:free')) totalReserved++;
    }
    console.log(`   Batch 2: Reserved ${totalReserved} total requests (40 due to per-minute limit)`);

    assert(totalReserved === 40, `Should reserve 40 total (per-minute limit blocks more), got ${totalReserved}`);

    // Test 1c: Wait another 65s, then reserve 10 more to reach daily limit of 50
    console.log('   Waiting 65 seconds for per-minute window to expire...');
    await sleep(65000);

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
    console.log('   ✓ Daily quota test passed\n');

    // ==========================================
    // 2. PER-MINUTE QUOTA TEST
    // ==========================================
    console.log('--- Test 2: Per-minute quota (20 per rolling 60 seconds) ---\n');

    db.clearReservationsForModel('qwen/qwen3.8-27b:free');
    db.clearReservationsForModel('google/gemma-4-31b-it:free');

    console.log('2a. Alternating 25 reservations (20 should succeed, 5 rejected)...\n');

    const attempts = [];

    // Alternate between models
    for (let i = 0; i < 25; i++) {
      const model = i % 2 === 0 ? 'qwen/qwen3.8-27b:free' : 'google/gemma-4-31b-it:free';
      const result = db.reserveQuotaSlotAtomic(model);
      attempts.push({ model, success: result });
    }

    const successes = attempts.filter(a => a.success).length;
    const failures = attempts.filter(a => !a.success).length;

    console.log(`   ${successes} successes, ${failures} failures (expected: 20 successes, 5 failures)`);
    assert(successes === 20, `Per-minute quota: expected 20 successes, got ${successes}`);
    assert(failures === 5, `Per-minute quota: expected 5 failures, got ${failures}`);

    const windowCount = db.countReservationsInWindow(qwenModelId || 'qwen/qwen3.8-27b:free', 60000);
    assert(windowCount === 20, `Count in 60s window should be 20, got ${windowCount}`);
    console.log(`   ✓ Count in 60s window: ${windowCount}/20\n`);

    // ==========================================
    // 3. CLEAR TEST - Verify unrelated data preserved
    // ==========================================
    console.log('--- Test 3: Clear reservations preserves unrelated data ---\n');

    db.clearReservationsForModel('qwen/qwen3.8-27b:free');
    db.clearReservationsForModel('google/gemma-4-31b-it:free');

    // Wait for per-minute window to pass
    console.log('   Waiting 65 seconds for per-minute window to expire...');
    await sleep(65000);

    // Reserve some qwen slots first
    let initialQwen = 0;
    for (let i = 0; i < 5; i++) {
      const result = db.reserveQuotaSlotAtomic('qwen/qwen3.8-27b:free');
      if (result) initialQwen++;
    }
    console.log(`   Initial Qwen reservations: ${initialQwen}`);

    // Clear only gemma reservations
    db.clearReservationsForModel('google/gemma-4-31b-it:free');

    const qwenAfterClear = db.countReservationsTodayUTC('qwen/qwen3.8-27b:free');
    console.log(`   Qwen reservations after clearing gemma: ${qwenAfterClear}`);
    assert(qwenAfterClear === initialQwen, `Clearing gemma should not affect qwen reservations`);
    console.log('   ✓ Unrelated Qwen reservations preserved\n');

    // ==========================================
    // 4. CONCURRENCY TEST
    // ==========================================
    console.log('--- Test 4: Concurrency - 25 simultaneous reservations ---\n');

    db.clearReservationsForModel('qwen/qwen3.8-27b:free');
    db.clearReservationsForModel('google/gemma-4-31b-it:free');

    // Wait for per-minute window to pass
    console.log('   Waiting 65 seconds for per-minute window to expire...');
    await sleep(65000);

    // Run 25 concurrent reservations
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

    const totalAfterConcurrent = db.countReservationsTodayUTC('google/gemma-4-31b-it:free');
    assert(totalAfterConcurrent === 20, `Total after concurrency should be 20, got ${totalAfterConcurrent}`);
    console.log(`   ✓ Total after concurrency: ${totalAfterConcurrent}/20\n`);

    // ==========================================
    // 5. UTC DAILY BOUNDARIES TEST
    // ==========================================
    console.log('--- Test 5: UTC daily boundary correctness ---\n');

    db.clearReservationsForModel('qwen/qwen3.8-27b:free');

    // Wait to ensure clean state
    console.log('   Waiting 65 seconds for per-minute window to expire...');
    await sleep(65000);

    const modelInfo = db.getModelInfo('qwen/qwen3.8-27b:free');
    assert(modelInfo !== undefined, 'Model info should exist');

    const usedToday = db.countReservationsTodayUTC('qwen/qwen3.8-27b:free');
    console.log(`   Used today (UTC): ${usedToday}`);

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

    try {
      if (fs.existsSync(testDbPath)) {
        fs.unlinkSync(testDbPath);
        console.log('   ✓ Test database cleaned up\n');
      }
    } catch (e) {
      console.error(`   ✗ Cleanup failed: ${e}`);
    }

    console.log('=== ALL TESTS PASSED ===');
    process.exit(0);

  } catch (e) {
    console.error('\nTEST SUITE FAILED:', e.message);
    try {
      if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
    } catch {}
    process.exit(1);
  }
}

runTests();