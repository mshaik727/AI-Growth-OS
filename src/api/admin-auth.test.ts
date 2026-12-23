import Fastify from 'fastify';
import { registerAdminAuth } from './admin-auth';

async function run(): Promise<void> {
  const strongToken = 'A'.repeat(43);

  const missingConfig = Fastify({ logger: false });
  registerAdminAuth(missingConfig, '');
  missingConfig.get('/health', async () => ({ status: 'ok' }));
  missingConfig.get('/private', async () => ({ ok: true }));
  const missingHealth = await missingConfig.inject({ method: 'GET', url: '/health' });
  if (missingHealth.statusCode !== 200) throw new Error('health endpoint should remain available without administrator configuration');
  const missingPrivate = await missingConfig.inject({ method: 'GET', url: '/private' });
  if (missingPrivate.statusCode !== 503 || !missingPrivate.body.includes('admin_auth_not_configured')) {
    throw new Error('protected API must fail closed when no administrator token is configured');
  }
  const missingLogin = await missingConfig.inject({ method: 'POST', url: '/auth/session', payload: { token: strongToken } });
  if (missingLogin.statusCode !== 503) throw new Error('login must remain blocked when administrator token is not configured');
  await missingConfig.close();

  const weakConfig = Fastify({ logger: false });
  registerAdminAuth(weakConfig, 'short-secret');
  weakConfig.get('/private', async () => ({ ok: true }));
  const weakResponse = await weakConfig.inject({ method: 'GET', url: '/private' });
  if (weakResponse.statusCode !== 503) throw new Error('weak administrator token must not enable protected APIs');
  await weakConfig.close();

  const protectedApp = Fastify({ logger: false });
  registerAdminAuth(protectedApp, strongToken);
  protectedApp.get('/private', async () => ({ ok: true }));
  protectedApp.post('/leads/:id/contact-checks', async () => ({ ok: true }));
  protectedApp.post('/leads/:id/permission-events', async () => ({ ok: true }));
  const anonymousContactCheck = await protectedApp.inject({
    method: 'POST', url: '/leads/test-lead/contact-checks',
    payload: { channel: 'email', contactValue: 'test@example.test' }
  });
  if (anonymousContactCheck.statusCode !== 401) throw new Error('contact verification writes must require administrator authentication');
  const anonymousPermissionEvent = await protectedApp.inject({
    method: 'POST', url: '/leads/test-lead/permission-events',
    payload: { channel: 'email', eventType: 'opt_out', purpose: 'test' }
  });
  if (anonymousPermissionEvent.statusCode !== 401) throw new Error('consent and opt-out writes must require administrator authentication');
  const anonymous = await protectedApp.inject({ method: 'GET', url: '/private' });
  if (anonymous.statusCode !== 401) throw new Error('anonymous API request must be rejected');
  const wrong = await protectedApp.inject({ method: 'GET', url: '/private', headers: { authorization: 'Bearer wrong' } });
  if (wrong.statusCode !== 401) throw new Error('incorrect bearer token must be rejected');
  const loginWrong = await protectedApp.inject({ method: 'POST', url: '/auth/session', payload: { token: 'wrong' } });
  if (loginWrong.statusCode !== 401) throw new Error('incorrect dashboard login token must be rejected');
  const loginCorrect = await protectedApp.inject({ method: 'POST', url: '/auth/session', payload: { token: strongToken } });
  if (loginCorrect.statusCode !== 200 || JSON.parse(loginCorrect.body).authenticated !== true) {
    throw new Error('correct administrator token should authenticate dashboard login');
  }
  if (loginCorrect.body.includes(strongToken)) throw new Error('login response must never return the administrator secret');
  const authorized = await protectedApp.inject({
    method: 'GET', url: '/private', headers: { authorization: 'Bearer ' + strongToken }
  });
  if (authorized.statusCode !== 200) throw new Error('valid bearer token should authorize protected API');
  const noStore = loginCorrect.headers['cache-control'];
  if (noStore !== 'no-store') throw new Error('login response must not be cached');
  await protectedApp.close();

  const limitedApp = Fastify({ logger: false });
  registerAdminAuth(limitedApp, strongToken);
  limitedApp.get('/private', async () => ({ ok: true }));
  for (let i = 0; i < 5; i++) {
    const attempt = await limitedApp.inject({ method: 'POST', url: '/auth/session', payload: { token: 'wrong' } });
    if (attempt.statusCode !== 401) throw new Error('first five invalid login attempts should be rejected as unauthorized');
  }
  const limited = await limitedApp.inject({ method: 'POST', url: '/auth/session', payload: { token: 'wrong' } });
  if (limited.statusCode !== 429 || !limited.headers['retry-after']) {
    throw new Error('login endpoint must rate-limit repeated invalid attempts');
  }
  await limitedApp.close();

  console.log('Administrator authentication tests passed.');
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
