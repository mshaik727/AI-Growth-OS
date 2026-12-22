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
    assert(info.dailyLimit === 50, 'verified free model daily limit should be 50');
    assert(info.usedToday >= 0, 'used today should be non-negative');
  });

  test('isFreeModel validates free model suffix', () => {
    assert(service.isFreeModel('qwen/qwen3.8-27b:free') === true, 'verified Qwen free model should be enabled');
    assert(service.isFreeModel('openai/gpt-4') === false, 'should not detect non-free model');
  });

  test('getAvailableModels returns models array', () => {
    const models = service.getAvailableModels();
    assert(Array.isArray(models), 'should return array');
    assert(models.length >= 2 && models.filter(model => model.model_id.endsWith(':free')).every(model => model.is_free === 1), 'only verified free variants should be enabled');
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
