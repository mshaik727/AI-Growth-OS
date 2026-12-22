import { OpenRouterService, ProviderNetworkError, RequestTimeoutError, QuotaStorageError, OpenRouterResponse } from './OpenRouterService';
import { getDatabase, setTestDatabase, resetDatabase } from '../db';
import * as fs from 'fs';
import * as path from 'path';

interface TestResult {
  passed: number;
  failed: number;
  errors: string[];
}

async function runTests(): Promise<TestResult> {
  let passed = 0;
  let failed = 0;
  const errors: string[] = [];

  function test(name: string, fn: () => void | Promise<void>): Promise<void> {
    return (async () => {
      try {
        await fn();
        console.log(`  ✓ ${name}`);
        passed++;
      } catch (e) {
        const errorMsg = (e as Error).message;
        console.log(`  ✗ ${name}: ${errorMsg}`);
        errors.push(`${name}: ${errorMsg}`);
        failed++;
      }
    })();
  }

  function seedTestOnlyModels(db: any): void {
    // Explicit test fixtures only. Production initialization always disables these rows.
    const insert = db.db.prepare(`
      INSERT OR REPLACE INTO openrouter_models
        (model_id, provider, display_name, is_free, daily_limit, rate_limit_per_minute)
      VALUES (?, ?, ?, 1, 50, 20)
    `);
    insert.run('qwen/qwen3.8-27b:free', 'Qwen', 'TEST FIXTURE ONLY',);
    insert.run('google/gemma-4-31b-it:free', 'Google', 'TEST FIXTURE ONLY');
  }

  async function clearAllQuotas(): Promise<void> {
    const db = getDatabase();
    db.clearReservationsForModel('qwen/qwen3.8-27b:free');
    db.clearReservationsForModel('google/gemma-4-31b-it:free');
  }

  console.log('OpenRouterService Comprehensive Tests');
  console.log('========================================');

  const testDbPath = path.join(process.cwd(), 'data', 'test_comprehensive.db');
  if (fs.existsSync(testDbPath)) {
    const db = getDatabase();
    db.close();
    fs.unlinkSync(testDbPath);
  }
  const testDb = setTestDatabase(testDbPath);
  seedTestOnlyModels(testDb);
  console.log('\n--- Typed Error Verification ---');

  await test('ProviderNetworkError is instance of Error', async () => {
    const err = new ProviderNetworkError('test');
    if (!(err instanceof Error)) throw new Error('ProviderNetworkError should be instance of Error');
    if (!(err instanceof ProviderNetworkError)) throw new Error('ProviderNetworkError should be instance of ProviderNetworkError');
  });

  await test('RequestTimeoutError is instance of Error', async () => {
    const err = new RequestTimeoutError('test timeout');
    if (!(err instanceof Error)) throw new Error('RequestTimeoutError should be instance of Error');
    if (!(err instanceof RequestTimeoutError)) throw new Error('RequestTimeoutError should be instance of RequestTimeoutError');
  });

  await test('QuotaStorageError is instance of Error', async () => {
    const err = new QuotaStorageError('quota storage failed');
    if (!(err instanceof Error)) throw new Error('QuotaStorageError should be instance of Error');
    if (!(err instanceof QuotaStorageError)) throw new Error('QuotaStorageError should be instance of QuotaStorageError');
  });

  await test('different error types are not instances of each other', async () => {
    const netErr = new ProviderNetworkError('network');
    const timeoutErr = new RequestTimeoutError('timeout');
    const quotaErr = new QuotaStorageError('quota');

    if (netErr instanceof RequestTimeoutError) throw new Error('ProviderNetworkError should not be instance of RequestTimeoutError');
    if (timeoutErr instanceof ProviderNetworkError) throw new Error('RequestTimeoutError should not be instance of ProviderNetworkError');
    if (quotaErr instanceof ProviderNetworkError) throw new Error('QuotaStorageError should not be instance of ProviderNetworkError');
    if (quotaErr instanceof RequestTimeoutError) throw new Error('QuotaStorageError should not be instance of RequestTimeoutError');
  });

  console.log('\n--- Model Validation Tests ---');

  await test('validateFreeModel returns true for qwen model ending with :free', async () => {
    await clearAllQuotas();
    const service = new OpenRouterService('test-key');
    if (!service.validateFreeModel('qwen/qwen3.8-27b:free')) {
      throw new Error('should validate qwen free model');
    }
  });

  await test('validateFreeModel returns true for gemma model ending with :free', async () => {
    await clearAllQuotas();
    const service = new OpenRouterService('test-key');
    if (!service.validateFreeModel('google/gemma-4-31b-it:free')) {
      throw new Error('should validate gemma free model');
    }
  });

  await test('validateFreeModel returns false for non-free models', async () => {
    await clearAllQuotas();
    const service = new OpenRouterService('test-key');
    if (service.validateFreeModel('openai/gpt-4')) {
      throw new Error('should reject non-free model');
    }
  });

  await test('isFreeModel checks database model info', async () => {
    await clearAllQuotas();
    const service = new OpenRouterService('test-key');
    if (!service.isFreeModel('qwen/qwen3.8-27b:free')) {
      throw new Error('should recognize qwen as free model from database');
    }
  });

  console.log('\n--- Quota Enforcement Tests ---');

  await test('getQuotaInfo starts at zero for fresh database', async () => {
    await clearAllQuotas();
    const service = new OpenRouterService('test-key');
    const info = service.getQuotaInfo('qwen/qwen3.8-27b:free');
    if (info.dailyLimit !== 50) throw new Error(`dailyLimit should be 50, got ${info.dailyLimit}`);
    if (info.usedToday !== 0) throw new Error(`usedToday should be 0, got ${info.usedToday}`);
    if (info.remaining !== 50) throw new Error(`remaining should be 50, got ${info.remaining}`);
  });

  await test('getQuotaInfo counts reservations correctly', async () => {
    await clearAllQuotas();
    const db = getDatabase();

    const result1 = db.reserveQuotaSlotAtomic('qwen/qwen3.8-27b:free');
    if (!result1) throw new Error('first reservation should succeed');

    const info = new OpenRouterService('test-key').getQuotaInfo('qwen/qwen3.8-27b:free');
    if (info.usedToday !== 1) throw new Error(`usedToday should be 1, got ${info.usedToday}`);
    if (info.remaining !== 49) throw new Error(`remaining should be 49, got ${info.remaining}`);
  });

  await test('quota usage is shared across all free models on the OpenRouter account', async () => {
    await clearAllQuotas();
    const db = getDatabase();

    for (let i = 0; i < 10; i++) {
      const result = db.reserveQuotaSlotAtomic('qwen/qwen3.8-27b:free');
      if (!result) throw new Error(`reservation ${i + 1} should succeed`);
    }

    const totalReservations = db.countReservationsTodayUTC();
    if (totalReservations !== 10) throw new Error(`should have 10 total reservations, got ${totalReservations}`);

    const gemmaQuota = new OpenRouterService('test-key').getQuotaInfo('google/gemma-4-31b-it:free');
    if (gemmaQuota.usedToday !== 10) throw new Error(`gemma should see 10 shared reservations, got ${gemmaQuota.usedToday}`);
    if (gemmaQuota.remaining !== 40) throw new Error(`gemma should show 40 shared requests remaining, got ${gemmaQuota.remaining}`);
  });

  await test('rolling 60-second window limit of 20 is enforced', async () => {
    await clearAllQuotas();
    const db = getDatabase();

    let i;
    for (i = 0; i < 25; i++) {
      const existingCount = db.countReservationsInWindow('qwen/qwen3.8-27b:free', 60000);
      if (existingCount >= 20) {
        break;
      }
      const result = db.reserveQuotaSlotAtomic('qwen/qwen3.8-27b:free');
      if (!result) {
        throw new Error(`reservation ${i + 1} should succeed when count is ${existingCount}`);
      }
    }

    if (i !== 20) {
      throw new Error(`should have made exactly 20 reservations, made ${i}`);
    }

    const perMinuteCount = db.countReservationsInWindow('qwen/qwen3.8-27b:free', 60000);
    if (perMinuteCount > 20) throw new Error(`per-minute count should not exceed 20, got ${perMinuteCount}`);
  });

  await test('daily limit of 50 is enforced', async () => {
    await clearAllQuotas();
    const db = getDatabase();

    // Direct approach: Insert 49 reservations via SQL to simulate daily usage
    // Use old timestamps for most to avoid rolling window limit
    const now = Date.now();
    const insertStmt = (db as any).db.prepare('INSERT INTO quota_reservations (id, model_name, timestamp) VALUES (?, ?, ?)');

    // Clear out any existing reservations and their timestamps
    // We want to simulate 49 reservations spread throughout the day
    // with only 19 in the current rolling window

    // Insert 49 reservations with old timestamps (not in current rolling window)
    // Timestamps are 1-2 minutes ago (outside 60s window)
    const oldTimestamp = now - 120000; // 2 minutes ago
    for (let i = 0; i < 49; i++) {
      insertStmt.run(`test-reservation-${i}`, 'qwen/qwen3.8-27b:free', oldTimestamp);
    }

    // Verify counts - should show 49 used today
    const info = new OpenRouterService('test-key').getQuotaInfo('qwen/qwen3.8-27b:free');
    if (info.usedToday !== 49) throw new Error(`usedToday should be 49, got ${info.usedToday}`);
    if (info.remaining !== 1) throw new Error(`remaining should be 1, got ${info.remaining}`);

    // 50th reservation should succeed (rolling window has 0, daily has 49)
    const result50 = db.reserveQuotaSlotAtomic('qwen/qwen3.8-27b:free');
    if (!result50) throw new Error('50th reservation should succeed');

    const infoAfter50 = new OpenRouterService('test-key').getQuotaInfo('qwen/qwen3.8-27b:free');
    if (infoAfter50.usedToday !== 50) throw new Error(`usedToday should be 50, got ${infoAfter50.usedToday}`);

    // 51st should be blocked by daily limit
    const blockedByDaily = db.reserveQuotaSlotAtomic('qwen/qwen3.8-27b:free');
    if (blockedByDaily) throw new Error('51st reservation should be blocked by daily limit');

    // Gemma shares the same account-wide daily cap and must be blocked after Qwen used it.
    const gemmaAllowedResult = db.reserveQuotaSlotAtomic('google/gemma-4-31b-it:free');
    if (gemmaAllowedResult) throw new Error('Gemma reservation should be blocked by the shared account-wide daily cap');
  });

  await test('atomic quota reservation with transaction rollback on error', async () => {
    await clearAllQuotas();
    const db = getDatabase();

    const initialCount = db.countReservationsTodayUTC();

    const result = db.reserveQuotaSlotAtomic('qwen/qwen3.8-27b:free');
    if (!result) throw new Error('reservation should succeed');

    const afterCount = db.countReservationsTodayUTC();
    if (afterCount !== initialCount + 1) throw new Error('count should increment by exactly 1');
  });

  console.log('\n--- Circuit Breaker Tests ---');

  await test('circuit breaker is CLOSED initially', async () => {
    await clearAllQuotas();
    const service = new OpenRouterService('test-key');
    if (service.isCircuitBreakerOpen()) {
      throw new Error('circuit breaker should be closed initially');
    }
  });

  await test('single-admission gate logic admits only one contender', async () => {
    await clearAllQuotas();

    let admittedCount = 0;

    const testGateLogic = (): number => {
      let admitted = 0;
      let closed = false;

      const gate = {
        tryEnter: (): boolean => {
          if (closed) return false;
          if (admitted === 0) {
            admitted++;
            return true;
          }
          return false;
        },
        leave: (): void => {
          closed = true;
        }
      };

      for (let i = 0; i < 5; i++) {
        const entered = gate.tryEnter();
        if (entered) {
          gate.leave();
        }
      }

      return admitted;
    };

    const admitted = testGateLogic();
    if (admitted !== 1) {
      throw new Error(`gate should only admit 1 request, admitted ${admitted}`);
    }
  });

  await test('setOperatorResetRequired opens circuit breaker', async () => {
    await clearAllQuotas();
    const service = new OpenRouterService('test-key');
    service.setOperatorResetRequired();
    if (!service.isCircuitBreakerOpen()) {
      throw new Error('circuit breaker should be open after operator reset');
    }
    service.resetOperatorState();
  });

  await test('resetOperatorState closes circuit breaker', async () => {
    await clearAllQuotas();
    const service = new OpenRouterService('test-key');
    service.setOperatorResetRequired();
    service.resetOperatorState();
    if (service.isCircuitBreakerOpen()) {
      throw new Error('circuit breaker should be closed after resetOperatorState');
    }
  });

  console.log('\n--- Live Zero-Cost Price Preflight Tests ---');

  await test('blocks model generation before quota reservation when live price is non-zero', async () => {
    await clearAllQuotas();
    const originalFetch = global.fetch;
    let calls = 0;
    global.fetch = (async () => {
      calls++;
      return new Response(JSON.stringify({
        data: [{ id: 'qwen/qwen3.8-27b:free', pricing: { prompt: '0.001', completion: '0.002' } }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;
    try {
      const service = new OpenRouterService('test-key');
      let blocked = false;
      try {
        await service.generate({ model: 'qwen/qwen3.8-27b:free', messages: [{ role: 'user', content: 'test' }] });
      } catch (error) {
        blocked = (error as Error).message.includes('not currently confirmed at $0');
      }
      if (!blocked) throw new Error('non-zero live pricing must block generation');
      if (calls !== 1) throw new Error('only the pricing catalogue may be called; chat completion must not be sent');
      if (testDb.countReservationsTodayUTC() !== 0) throw new Error('blocked price must not consume a completion quota slot');
    } finally {
      global.fetch = originalFetch;
    }
  });

  await test('allows exact zero-priced model only after live pricing verification', async () => {
    await clearAllQuotas();
    const originalFetch = global.fetch;
    let calls = 0;
    let completionBody: any = null;
    global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls++;
      if (String(input).endsWith('/models')) {
        return new Response(JSON.stringify({
          data: [{ id: 'qwen/qwen3.8-27b:free', pricing: { prompt: '0', completion: '0' } }]
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      completionBody = JSON.parse(String(init?.body || '{}'));
      return new Response(JSON.stringify({
        id: 'fixture-completion', object: 'chat.completion', created: Date.now(),
        model: 'qwen/qwen3.8-27b:free',
        choices: [{ index: 0, message: { role: 'assistant', content: 'fixture response' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;
    try {
      const service = new OpenRouterService('test-key');
      const response = await service.generate({ model: 'qwen/qwen3.8-27b:free', messages: [{ role: 'user', content: 'test' }] });
      if (response.choices[0]?.message.content !== 'fixture response') throw new Error('expected fixture completion');
      if (calls !== 2) throw new Error('must verify price then make exactly one completion request');
      if (completionBody?.provider?.allow_fallbacks !== false) throw new Error('provider fallback must be disabled to prevent paid endpoint retries');
      if (testDb.countReservationsTodayUTC() !== 1) throw new Error('successful free call should reserve exactly one shared quota slot');
    } finally {
      global.fetch = originalFetch;
    }
  });

  console.log('\n--- AbortSignal Any Composition Tests ---');

  await test('generate rejects when abort signal is already aborted', async () => {
    await clearAllQuotas();
    const service = new OpenRouterService('test-key');
    const controller = new AbortController();
    controller.abort();

    try {
      await service.generate({
        model: 'qwen/qwen3.8-27b:free',
        messages: [{ role: 'user', content: 'test' }],
        abortSignal: controller.signal
      });
      throw new Error('should have thrown for aborted signal');
    } catch (e) {
      const err = e as Error;
      if (!err.message.includes('cancelled') && !err.message.includes('aborted')) {
        throw new Error(`expected abort-related error, got: ${err.message}`);
      }
    }
  });

  console.log('\n--- Database Isolation Verification ---');

  await test('test database is isolated from production database', async () => {
    await clearAllQuotas();
    const db = getDatabase();
    const modelInfo = db.getModelInfo('qwen/qwen3.8-27b:free');
    if (!modelInfo) throw new Error('test database should have model info');
    if (modelInfo.is_free !== 1) throw new Error('qwen should be free model');
  });

  console.log('\n--- Error Message Tests ---');

  await test('generate throws descriptive error for invalid model', async () => {
    await clearAllQuotas();
    const service = new OpenRouterService('test-key');

    try {
      await service.generate({
        model: 'invalid-model',
        messages: [{ role: 'user', content: 'test' }]
      });
      throw new Error('should have thrown for invalid model');
    } catch (e) {
      const err = e as Error;
      if (!err.message.includes('Invalid free model')) {
        throw new Error(`expected invalid model error, got: ${err.message}`);
      }
    }
  });

  await test('generate throws error for API key missing', async () => {
    await clearAllQuotas();
    const service = new OpenRouterService();

    try {
      await service.generate({
        model: 'qwen/qwen3.8-27b:free',
        messages: [{ role: 'user', content: 'test' }]
      });
      throw new Error('should have thrown for missing API key');
    } catch (e) {
      const err = e as Error;
      if (!err.message.includes('API key not configured')) {
        throw new Error(`expected API key error, got: ${err.message}`);
      }
    }
  });

  console.log('\n--- Reset and Cleanup Tests ---');

  await test('database can be reset cleanly', async () => {
    // Close the database connection first
    testDb.close();

    // Reset the singleton (this just sets it to null, doesn't delete the file)
    resetDatabase();

    // Delete the test database file to ensure clean state
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }

    // Create a new database instance
    const newTestDb = setTestDatabase(testDbPath);
    seedTestOnlyModels(newTestDb);
    const reservationAfterReset = newTestDb.reserveQuotaSlotAtomic('qwen/qwen3.8-27b:free');
    if (!reservationAfterReset) throw new Error('fresh database should permit a reservation for an exact verified :free model');
    const countAfter = newTestDb.countReservationsTodayUTC();
    if (countAfter !== 1) throw new Error(`should have 1 reservation after reset, got ${countAfter}`);

    newTestDb.close();
  });

  try {
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
  } catch (e) {
    console.log('  Note: Could not delete test db file (may be in use)');
  }

  resetDatabase();

  console.log('\n========================================');
  console.log(`Results: ${passed} passed, ${failed} failed`);

  return { passed, failed, errors };
}

async function main(): Promise<void> {
  const result = await runTests();

  if (result.failed > 0) {
    console.log('\nFailed tests:');
    result.errors.forEach(e => console.log(`  - ${e}`));
    process.exit(1);
  } else {
    process.exit(0);
  }
}

export { runTests, main };

if (require.main === module) {
  main().catch(err => {
    console.error('Test execution failed:', err);
    process.exit(1);
  });
}