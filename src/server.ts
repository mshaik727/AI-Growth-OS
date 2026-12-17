import Fastify from 'fastify';
import { timingSafeEqual } from 'node:crypto';
import fastifyFormbody from '@fastify/formbody';
import fastifyCors from '@fastify/cors';
import { registerRoutes } from './api/routes';
import { registerDashboard } from './api/dashboard';
import { getDatabase } from './db';

const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);

const config = {
  PORT: process.env.PORT || 3000,
  RESEARCH_WORKER_ENABLED: process.env.RESEARCH_WORKER_ENABLED !== 'false',
  HOST: process.env.HOST || 'localhost',
  GEOAPIFY_API_KEY: process.env.GEOAPIFY_API_KEY || '',
  GEOAPIFY_FREE_PLAN_CONFIRMED: process.env.GEOAPIFY_FREE_PLAN_CONFIRMED === 'true',
  APPROVED_ZERO_COST_PROVIDERS: process.env.APPROVED_ZERO_COST_PROVIDERS || '',
  OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY || process.env.LLM_GATEWAY_API_KEY || '',
  OPENROUTER_BASE_URL: process.env.OPENROUTER_BASE_URL || process.env.LLM_GATEWAY_BASE_URL || 'https://openrouter.ai/api/v1',
  CLOUDFLARE_EMBEDDINGS_ENABLED: process.env.CLOUDFLARE_EMBEDDINGS_ENABLED === 'true',
  CLOUDFLARE_WORKERS_FREE_PLAN_CONFIRMED: process.env.CLOUDFLARE_WORKERS_FREE_PLAN_CONFIRMED === 'true',
  CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID || '',
  CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN || '',
  CLOUDFLARE_EMBEDDING_DAILY_CHAR_BUDGET: Number(process.env.CLOUDFLARE_EMBEDDING_DAILY_CHAR_BUDGET || 3000000),
  API_ACCESS_TOKEN: process.env.API_ACCESS_TOKEN || '',
};

function isLoopbackBindHost(host: string): boolean {
  const normalized = host.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '::1';
}

export function assertSafeBindHost(host: string, accessToken: string): void {
  if (!isLoopbackBindHost(host) && !accessToken) {
    throw new Error('Refusing to bind the API to a non-loopback interface without API_ACCESS_TOKEN. Keep HOST=localhost for local-only use.');
  }
  if (!isLoopbackBindHost(host) && Buffer.byteLength(accessToken, 'utf8') < 32) {
    throw new Error('API_ACCESS_TOKEN must contain at least 32 UTF-8 bytes for non-loopback binding.');
  }
}

export function validateAllowedOrigins(origins: string[]): void {
  for (const origin of origins) {
    if (origin === '*') {
      throw new Error('Wildcard CORS origins are not permitted. Configure exact origins only.');
    }
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`Invalid CORS origin: ${origin}`);
    }
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      parsed.origin !== origin || parsed.username || parsed.password) {
      throw new Error(`CORS entry must be an exact HTTP(S) origin without credentials or path: ${origin}`);
    }
  }
}

async function createServer() {
  assertSafeBindHost(String(config.HOST), config.API_ACCESS_TOKEN);
  validateAllowedOrigins(allowedOrigins);

  const app = Fastify({
    logger: true,
    bodyLimit: 10 * 1024 * 1024,
    ajv: { customOptions: { removeAdditional: false } }
  });

  try {
    // CORS is deny-by-default. Configure exact browser origins through
    // CORS_ALLOWED_ORIGINS (comma-separated); never reflect arbitrary origins.
    // Credentialed cross-origin requests remain disabled until an authenticated
    // session design explicitly requires them.
    await app.register(fastifyCors, {
      origin: allowedOrigins.length > 0 ? allowedOrigins : false,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      credentials: false,
    });

    await app.register(fastifyFormbody);

    // A local-only bind is the safe default for the single-user MVP.
    // Any configured API token is enforced on every route except health.
    if (config.API_ACCESS_TOKEN) {
      app.addHook('preHandler', async (request, reply) => {
        if (request.url.split('?')[0] === '/health') return;
        const authorization = request.headers.authorization || '';
        const supplied = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
        const expectedBuffer = Buffer.from(config.API_ACCESS_TOKEN, 'utf8');
        const suppliedBuffer = Buffer.from(supplied, 'utf8');
        const matches = suppliedBuffer.length === expectedBuffer.length &&
          timingSafeEqual(suppliedBuffer, expectedBuffer);
        if (!matches) {
          return reply.status(401).send({ error: 'Unauthorized' });
        }
      });
    }

    registerRoutes(app, config, { startResearchWorker: config.RESEARCH_WORKER_ENABLED });
    registerDashboard(app);

    return app;
  } catch (error) {
    app.log.error(error);
    throw error;
  }
}

async function start() {
  const app = await createServer();

  const db = getDatabase();

  const host = config.HOST;
  const port = Number(config.PORT) as number;

  app.listen({ port, host }).then(() => {
    app.log.info(`Server listening on http://${host}:${port}`);
  }).catch(err => {
    app.log.error(err);
    process.exit(1);
  });

  process.on('SIGTERM', () => {
    app.close();
    process.exit(0);
  });

  process.on('SIGINT', () => {
    app.close();
    process.exit(0);
  });
}

if (require.main === module) {
  start().catch(err => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

export { createServer };