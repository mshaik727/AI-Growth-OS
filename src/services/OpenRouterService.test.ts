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

  console.log('OpenRouterService Tests');
  console.log('=======================');

  test('constructor rejects non-OpenRouter or non-HTTPS API hosts', () => {
    let rejected = false;
    try {
      new OpenRouterService('fixture-key', 'https://attacker.example/api/v1');
    } catch (error) {
      rejected = (error as Error).message.includes('official https://openrouter.ai/api/v1');
    }
    assert(rejected, 'custom API hosts must be rejected before credentials can be sent');
  });

  test('validateFreeModel accepts only the exact verified :free model IDs', () => {
    const service = new OpenRouterService('test-key');
    assert(service.validateFreeModel('qwen/qwen3.8-27b:free') === true, 'verified Qwen free variant should be allowed');
  assert(service.validateFreeModel('google/gemma-4-31b-it:free') === true, 'verified Gemma free variant should be allowed');
  assert(service.validateFreeModel('openai/gpt-4o') === false, 'paid model IDs must remain blocked');
  });

  test('validateFreeModel returns false for models not ending with :free', () => {
    const service = new OpenRouterService('test-key');
    assert(!service.validateFreeModel('openai/gpt-4'), 'model does not end with :free');
  });

  test('getQuotaInfo returns zero for unknown model', () => {
    const service = new OpenRouterService('test-key');
    const info = service.getQuotaInfo('unknown/model:free');
    assert(info.dailyLimit === 0, 'dailyLimit should be 0');
    assert(info.usedToday === 0, 'usedToday should be 0');
    assert(info.remaining === 0, 'remaining should be 0');
  });

  test('isCircuitBreakerOpen returns false initially', () => {
    const service = new OpenRouterService('test-key');
    assert(!service.isCircuitBreakerOpen(), 'circuit breaker should be closed initially');
  });

  test('setOperatorResetRequired sets operator reset flag', () => {
    const service = new OpenRouterService('test-key');
    service.setOperatorResetRequired();
    assert(service.isCircuitBreakerOpen(), 'operator reset flag should be true');
  });

  test('resetOperatorState clears operator reset flag', () => {
    const service = new OpenRouterService('test-key');
    service.setOperatorResetRequired();
    service.resetOperatorState();
    assert(!service.isCircuitBreakerOpen(), 'operator reset flag should be false');
  });

  test('getAvailableModels returns array', () => {
    const service = new OpenRouterService('test-key');
    const models = service.getAvailableModels();
    assert(Array.isArray(models), 'should return array');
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
    console.error('Test execution failed:', err);
    process.exit(1);
  });
}