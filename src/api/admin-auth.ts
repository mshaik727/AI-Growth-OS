import { createHash, timingSafeEqual } from 'node:crypto';
import { FastifyInstance } from 'fastify';

const MIN_ADMIN_TOKEN_LENGTH = 43;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 5;

function constantTimeTokenMatch(expected: string, candidate: unknown): boolean {
  if (typeof candidate !== 'string' || candidate.length > 512) return false;
  const expectedBytes = Buffer.from(expected, 'utf8');
  const candidateBytes = Buffer.from(candidate, 'utf8');
  if (expectedBytes.length !== candidateBytes.length) {
    // Perform a fixed-size comparison even for different lengths.
    const padded = Buffer.alloc(expectedBytes.length);
    candidateBytes.copy(padded, 0, 0, Math.min(candidateBytes.length, padded.length));
    timingSafeEqual(expectedBytes, padded);
    return false;
  }
  return timingSafeEqual(expectedBytes, candidateBytes);
}

export function registerAdminAuth(app: FastifyInstance, configuredToken: string | undefined): void {
  const token = typeof configuredToken === 'string' ? configuredToken : '';
  const tokenReady = token.length >= MIN_ADMIN_TOKEN_LENGTH && /^[A-Za-z0-9_-]+$/.test(token);
  const attempts = new Map<string, { count: number; startedAt: number }>();

  app.addHook('preHandler', async (request, reply) => {
    const path = request.url.split('?')[0];
    if (request.method === 'OPTIONS' || path === '/health' || path === '/dashboard' || path === '/auth/session') return;

    if (!tokenReady) {
      reply.header('Cache-Control', 'no-store');
      return reply.status(503).send({
        error: 'admin_auth_not_configured',
        message: 'Protected API access is disabled until a strong local administrator token is configured.'
      });
    }

    const authorization = request.headers.authorization || '';
    const supplied = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!constantTimeTokenMatch(token, supplied)) {
      reply.header('Cache-Control', 'no-store');
      return reply.status(401).send({ error: 'unauthorized', message: 'Administrator authentication is required.' });
    }
  });

  app.post('/auth/session', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    reply.header('Pragma', 'no-cache');
    if (!tokenReady) {
      return reply.status(503).send({
        error: 'admin_auth_not_configured',
        message: 'Create a strong local administrator token in .env before signing in.'
      });
    }

    const now = Date.now();
    const key = request.ip || 'local';
    const previous = attempts.get(key);
    const state = !previous || now - previous.startedAt >= LOGIN_WINDOW_MS
      ? { count: 0, startedAt: now }
      : previous;
    if (state.count >= MAX_LOGIN_ATTEMPTS) {
      const retryAfter = Math.max(1, Math.ceil((LOGIN_WINDOW_MS - (now - state.startedAt)) / 1000));
      reply.header('Retry-After', String(retryAfter));
      return reply.status(429).send({ error: 'login_rate_limited', retryAfterSeconds: retryAfter });
    }

    const body = request.body as { token?: unknown } | undefined;
    if (!constantTimeTokenMatch(token, body?.token)) {
      state.count += 1;
      attempts.set(key, state);
      return reply.status(401).send({ error: 'invalid_credentials', message: 'Administrator token was not accepted.' });
    }

    attempts.delete(key);
    // Do not return or persist the secret. The browser keeps it in memory only.
    return reply.send({ authenticated: true });
  });
}
