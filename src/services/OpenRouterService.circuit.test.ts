import { OpenRouterService } from './OpenRouterService';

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

  console.log('CircuitBreaker Tests');
  console.log('======================');

  const service = new OpenRouterService('test-key');

  test('isCircuitBreakerOpen returns false initially', () => {
    assert(!service.isCircuitBreakerOpen(), 'circuit breaker should be closed initially');
  });

  test('setOperatorResetRequired sets operator reset flag', () => {
    service.setOperatorResetRequired();
    assert(service.isCircuitBreakerOpen(), 'operator reset flag should be true');
    service.resetOperatorState();
  });

  test('resetOperatorState clears operator reset flag', () => {
    service.setOperatorResetRequired();
    service.resetOperatorState();
    assert(!service.isCircuitBreakerOpen(), 'operator reset flag should be false');
  });

  await asyncTest('operator reset state can be cleared without a provider request', async () => {
    service.setOperatorResetRequired();
    assert(service.isCircuitBreakerOpen(), 'operator reset should block requests');
    service.resetOperatorState();
    assert(!service.isCircuitBreakerOpen(), 'reset should clear the operator block');
  });

  test('getQuotaInfo works correctly', () => {
    const info = service.getQuotaInfo('qwen/qwen3.8-27b:free');
    assert(info.dailyLimit === 0, 'unverified model daily limit must be zero');
    assert(info.usedToday >= 0, 'used today should be non-negative');
  });

  test('isFreeModel validates free model suffix', () => {
    assert(service.isFreeModel('qwen/qwen3.8-27b:free') === false, 'unverified Qwen model must remain disabled');
    assert(service.isFreeModel('openai/gpt-4') === false, 'should not detect non-free model');
  });

  test('getAvailableModels returns models array', () => {
    const models = service.getAvailableModels();
    assert(Array.isArray(models), 'should return array');
    assert(models.every(model => model.is_free === 0 && model.daily_limit === 0 && model.rate_limit_per_minute === 0), 'all unverified model records must remain disabled');
  });

  console.log('=======================');
  console.log(`Results: ${passed} passed, ${failed} failed`);

  if (failed > 0) {
    process.exit(1);
  }
}

export { runTests };
if (require.main === module) {
  runTests().catch(err => {
    console.error('Circuit breaker tests failed:', err);
    process.exit(1);
  });
}
