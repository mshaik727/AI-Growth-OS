import assert from 'node:assert/strict';
import testRunner from 'node:test';
import {
  AiGateway,
  AiGatewayBlockedError,
  AiProviderAdapter,
  AiProviderQuotaExceededError,
  AiProviderUnavailableError,
  AiQuotaReservation,
} from './AiGateway';

const approval = (provider: 'google-ai-studio' | 'openrouter' | 'freellmapi', model: string) => ({
  provider, model, enabled: true, zeroCostVerified: true, accountQuotaVerified: true,
  billingHardStopVerified: true, commercialUseVerified: true, dailyLimit: 10, requestsPerMinute: 2,
});

function adapter(
  id: 'google-ai-studio' | 'openrouter' | 'freellmapi',
  generate: AiProviderAdapter['generate'],
): AiProviderAdapter {
  return { id, isConfigured: () => true, generate };
}

const quota: AiQuotaReservation = { reserve: async () => true };
const request = { model: 'ignored-by-gateway', messages: [{ role: 'user' as const, content: 'fixture' }] };

testRunner('default gateway is fail-closed', async () => {
  const gateway = new AiGateway([], [], quota);
  await assert.rejects(gateway.generate(request), AiGatewayBlockedError);
});

testRunner('requires quota reservation implementation', async () => {
  const gateway = new AiGateway([adapter('google-ai-studio', async () => ({ content: 'ok' }))], [approval('google-ai-studio', 'gemini-fixture')]);
  await assert.rejects(gateway.generate(request), /quota reservation service is unavailable/);
});

testRunner('uses FreeLLMAPI → OpenRouter → Google AI Studio priority and fails over only on typed availability errors', async () => {
  const calls: string[] = [];
  const gateway = new AiGateway([
    adapter('google-ai-studio', async () => { calls.push('google'); return { content: 'unused' }; }),
    adapter('openrouter', async () => { calls.push('openrouter'); return { content: 'ok' }; }),
    adapter('freellmapi', async () => { calls.push('freellmapi'); throw new AiProviderUnavailableError(); }),
  ], [
    approval('google-ai-studio', 'gemini-model'),
    approval('openrouter', 'openrouter-model'),
    approval('freellmapi', 'local-model'),
  ], quota);

  const result = await gateway.generate(request);
  assert.deepEqual(calls, ['freellmapi', 'openrouter']);
  assert.equal(result.provider, 'openrouter');
  assert.deepEqual(result.attempts.map(item => item.outcome), ['unavailable', 'success']);
});

testRunner('does not fail over on authentication or billing errors', async () => {
  let fallbackCalled = false;
  const gateway = new AiGateway([
    adapter('google-ai-studio', async () => { throw new Error('HTTP 401 unauthorized'); }),
    adapter('openrouter', async () => { fallbackCalled = true; return { content: 'should not run' }; }),
  ], [
    approval('google-ai-studio', 'gemini-model'),
    approval('openrouter', 'openrouter-model'),
  ], quota);

  await assert.rejects(gateway.generate(request), /401/);
  assert.equal(fallbackCalled, false);
});

testRunner('skips models without every zero-cost and billing approval', async () => {
  let called = false;
  const incomplete = { ...approval('google-ai-studio', 'gemini-model'), billingHardStopVerified: false };
  const gateway = new AiGateway([
    adapter('google-ai-studio', async () => { called = true; return { content: 'should not run' }; }),
  ], [incomplete], quota);
  await assert.rejects(gateway.generate(request), AiGatewayBlockedError);
  assert.equal(called, false);
});

testRunner('moves to next provider when local quota reservation is denied', async () => {
  let secondCalled = false;
  const reservations: AiQuotaReservation = {
    reserve: async provider => provider === 'openrouter',
  };
  const gateway = new AiGateway([
    adapter('google-ai-studio', async () => ({ content: 'unused' })),
    adapter('openrouter', async () => { secondCalled = true; return { content: 'ok' }; }),
  ], [
    approval('google-ai-studio', 'gemini-model'),
    approval('openrouter', 'openrouter-model'),
  ], reservations);
  const result = await gateway.generate(request);
  assert.equal(secondCalled, true);
  assert.equal(result.provider, 'openrouter');
  assert.equal(result.attempts[0].outcome, 'quota_exhausted');
});

testRunner('does not call providers for quota-exhausted or unapproved models', async () => {
  const gateway = new AiGateway([
    adapter('google-ai-studio', async () => { throw new AiProviderQuotaExceededError(); }),
  ], [{ ...approval('google-ai-studio', 'gemini-model'), zeroCostVerified: false }], quota);
  await assert.rejects(gateway.generate(request), AiGatewayBlockedError);
});

testRunner('unavailable provider can be skipped without exposing secrets', async () => {
  const gateway = new AiGateway([
    { id: 'google-ai-studio', isConfigured: () => false, generate: async () => { throw new Error('must not run'); } },
    adapter('openrouter', async () => ({ content: 'ok' })),
  ], [
    approval('google-ai-studio', 'gemini-model'),
    approval('openrouter', 'openrouter-model'),
  ], quota);
  const result = await gateway.generate(request);
  assert.equal(result.provider, 'openrouter');
  assert.equal(result.attempts[0].outcome, 'unavailable');
});
