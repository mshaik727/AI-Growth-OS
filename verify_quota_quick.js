const { LeadDatabase } = require('./dist/db/index.js');
const fs = require('fs');
const path = require('path');

const testDbPath = path.join(__dirname, 'data/quota_quick_test.db');

if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);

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
  console.log('=== QUICK QUOTA VERIFICATION ===\n');

  try {
    const db = new LeadDatabase(testDbPath);
    const qwenModelId = 'qwen/qwen3.8-27b:free';
    const gemmaModelId = 'google/gemma-4-31b-it:free';

    // ==========================================
    // Verify quota scope - only Qwen and Gemma are free
    // ==========================================
    console.log('--- Test 1: Quota scope verification ---\n');

    const openRouterModels = db.getOpenRouterModels();
    const freeModels = openRouterModels.filter(m => m.is_free === 1);
    console.log('   Free models:', freeModels.map(m => m.model_id).join(', '));

    assert(freeModels.length === 2, `Should have 2 free models, got ${freeModels.length}`);
    const modelIds = freeModels.map(m => m.model_id).sort();
    assert(modelIds.includes('qwen/qwen3.8-27b:free'), 'Should include qwen');
    assert(modelIds.includes('google/gemma-4-31b-it:free'), 'Should include gemma');

    // ==========================================
    // Test 2: Daily quota - shared across models
    // ==========================================
    console.log('\n--- Test 2: Daily quota (shared 50) ---\n');

    // Clear all
    db.clearReservationsForModel(qwenModelId);
    db.clearReservationsForModel(gemmaModelId);

    // Reserve 20 Qwen (limited by per-minute quota of 20)
    let qwenCount = 0;
    for (let i = 0; i < 25; i++) {
      if (db.reserveQuotaSlotAtomic(qwenModelId)) qwenCount++;
    }
    console.log(`   Qwen: ${qwenCount}/25 reserved (limited by per-minute quota of 20)`);
    assert(qwenCount === 20, `Qwen should be limited by per-minute quota of 20, got ${qwenCount}`);

    // Wait for per-minute window to pass
    console.log('   Waiting 65 seconds for per-minute window to expire...');
    await sleep(65000);

    // Reserve Gemma - should also be limited by per-minute quota
    let gemmaCount = 0;
    for (let i = 0; i < 25; i++) {
      if (db.reserveQuotaSlotAtomic(gemmaModelId)) gemmaCount++;
    }
    console.log(`   Gemma: ${gemmaCount}/25 reserved (limited by per-minute quota of 20)`);
    assert(gemmaCount === 20, `Gemma should hit per-minute limit, got ${gemmaCount}`);

    // Check total daily
    const dailyQwen = db.countReservationsTodayUTC(qwenModelId);
    const dailyGemma = db.countReservationsTodayUTC(gemmaModelId);
    const totalDaily = dailyQwen + dailyGemma;
    console.log(`   Daily: Qwen=${dailyQwen}, Gemma=${dailyGemma}, Total=${totalDaily}`);

    // ==========================================
    // Test 3: Daily quota shared across models (verify 50 limit)
    // ==========================================
    console.log('\n--- Test 3: Daily quota sharing proof ---\n');

    // Wait for per-minute window to pass
    console.log('   Waiting 65 seconds for per-minute window to expire...');
    await sleep(65000);

    // Reserve 10 more to reach daily limit of 50
    let finalCount = 0;
    for (let i = 0; i < 15; i++) {
      if (db.reserveQuotaSlotAtomic(gemmaModelId)) finalCount++;
    }
    console.log(`   Additional Gemma: ${finalCount}/15 reserved`);

    const finalDailyQwen = db.countReservationsTodayUTC(qwenModelId);
    const finalDailyGemma = db.countReservationsTodayUTC(gemmaModelId);
    const finalTotal = finalDailyQwen + finalDailyGemma;
    console.log(`   Final daily: Qwen=${finalDailyQwen}, Gemma=${finalDailyGemma}, Total=${finalTotal}`);
    assert(finalTotal === 50, `Total should be 50, got ${finalTotal}`);

    // Try one more - should fail
    const extraResult = db.reserveQuotaSlotAtomic(qwenModelId);
    assert(extraResult === false, 'Should not be able to exceed 50 daily limit');
    console.log('   ✓ Daily limit of 50 correctly enforced');

    // ==========================================
    // Test 4: Clear reservations only affects specific model
    // ==========================================
    console.log('\n--- Test 4: Clear reservations isolation ---\n');

    db.clearReservationsForModel(qwenModelId);
    db.clearReservationsForModel(gemmaModelId);

    // Wait for clean state
    console.log('   Waiting 65 seconds for per-minute window to expire...');
    await sleep(65000);

    // Make 10 Qwen reservations
    for (let i = 0; i < 10; i++) {
      db.reserveQuotaSlotAtomic(qwenModelId);
    }

    const qwenBefore = db.countReservationsTodayUTC(qwenModelId);
    const gemmaBefore = db.countReservationsTodayUTC(gemmaModelId);
    console.log(`   Before clear: Qwen=${qwenBefore}, Gemma=${gemmaBefore}`);

    // Clear only Gemma
    db.clearReservationsForModel(gemmaModelId);

    const qwenAfter = db.countReservationsTodayUTC(qwenModelId);
    const gemmaAfter = db.countReservationsTodayUTC(gemmaModelId);
    console.log(`   After clearing Gemma: Qwen=${qwenAfter}, Gemma=${gemmaAfter}`);

    assert(qwenAfter === 10, 'Qwen reservations should be preserved');
    assert(gemmaAfter === 0, 'Gemma reservations should be cleared');
    console.log('   ✓ Clear reservations only affects specified model');

    // ==========================================
    // Test 5: Non-free model rejection
    // ==========================================
    console.log('\n--- Test 5: Non-free model rejection ---\n');

    const fakeModelId = 'openai/gpt-4:free';
    const fakeModelInfo = db.getModelInfo(fakeModelId);
    console.log(`   Fake model info:`, fakeModelInfo);

    const result = db.reserveQuotaSlotAtomic(fakeModelId);
    console.log(`   Reservation for non-free model: ${result}`);
    assert(result === false, 'Non-free model should not get quota reservation');
    console.log('   ✓ Non-free model correctly rejected');

    // ==========================================
    // Test 6: Quota info
    // ==========================================
    console.log('\n--- Test 6: Quota info ---\n');

    const quotaInfo = db.getQuotaInfo(qwenModelId);
    console.log(`   Quota info: ${quotaInfo.usedToday} used, ${quotaInfo.remaining} remaining of ${quotaInfo.dailyLimit} daily limit`);
    assert(quotaInfo.dailyLimit === 50, 'Daily limit should be 50');
    assert(quotaInfo.remaining >= 0, 'Remaining should be non-negative');
    console.log('   ✓ Quota info correct');

    // ==========================================
    // Cleanup
    // ==========================================
    db.close();

    if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
    console.log('\n=== ALL QUICK TESTS PASSED ===');
    process.exit(0);

  } catch (e) {
    console.error('\nTEST SUITE FAILED:', e.message);
    try { if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath); } catch {}
    process.exit(1);
  }
}

runTests();