import Fastify from 'fastify';
import fastifyFormbody from '@fastify/formbody';
import fastifyCors from '@fastify/cors';
import { registerRoutes } from './api/routes';
import { registerAdminAuth } from './api/admin-auth';
import { getDatabase } from './db';

// Node 24 has a built-in .env loader. Load local credentials before reading
// process.env; missing .env is allowed so the backend can start in blocked mode.
import { existsSync } from 'node:fs';
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

// Keep the API bound to loopback by default. n8n and the backend run locally.
const config = {
  PORT: process.env.PORT || 3000,
  ADMIN_TOKEN: process.env.AI_GROWTH_OS_ADMIN_TOKEN || '',
  HOST: process.env.HOST || '127.0.0.1',
  CORS_ORIGINS: (process.env.CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173,http://localhost:5678,http://127.0.0.1:5678').split(',').map(value => value.trim()).filter(Boolean),

  // Business discovery providers
  GOOGLE_PLACES_API_KEY: process.env.GOOGLE_PLACES_API_KEY || '',
  GEOAPIFY_API_KEY: process.env.GEOAPIFY_API_KEY || '',
  BRIGHT_DATA_SERP_API_KEY: process.env.BRIGHT_DATA_SERP_API_KEY || '',
  LANGSEARCH_API_KEY: process.env.LANGSEARCH_API_KEY || '',
  BRIGHT_DATA_WEB_SCRAPER_API_KEY: process.env.BRIGHT_DATA_WEB_SCRAPER_API_KEY || '',
  LOCATIONIQ_API_KEY: process.env.LOCATIONIQ_API_KEY || '',
  TAVILY_API_KEY: process.env.TAVILY_API_KEY || '',
  SERPAPI_API_KEY: process.env.SERPAPI_API_KEY || '',

  // Current LLM adapter. This does not approve a model as zero-cost.
  OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY || '',
  OPENROUTER_BASE_URL: process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1',
  // Credentials configure adapters only; persistent approvals remain default-deny.
  FREE_LLMAPI_API_KEY: process.env.FREE_LLMAPI_API_KEY || '',
  FREE_LLMAPI_BASE_URL: process.env.FREE_LLMAPI_BASE_URL || 'http://127.0.0.1:31415/v1',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
};

async function createServer() {
  if (!['127.0.0.1', 'localhost', '::1'].includes(String(config.HOST))) {
    throw new Error('AI Growth OS backend must remain bound to loopback. Remote binding is disabled until authentication and authorization are implemented.');
  }

  const app = Fastify({
    logger: true,
    bodyLimit: 10 * 1024 * 1024
  });

  try {
    await app.register(fastifyCors, {
      origin: config.CORS_ORIGINS,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      credentials: true
    });

    // Reject DNS-rebinding/foreign-host requests and browser requests from
    // origins outside the explicit local allowlist. n8n server-to-server calls
    // and local command-line calls without Origin remain supported.
    const allowedHosts = new Set([
      `127.0.0.1:${Number(config.PORT)}`,
      `localhost:${Number(config.PORT)}`,
      `[::1]:${Number(config.PORT)}`,
    ]);
    app.addHook('onRequest', async (request, reply) => {
      const hostHeader = String(request.headers.host || '').toLowerCase();
      if (!allowedHosts.has(hostHeader)) {
        reply.status(403).send({ error: 'Host header is not allowed for the loopback-only backend' });
        return;
      }
      const origin = request.headers.origin;
      if (origin && !config.CORS_ORIGINS.includes(origin)) {
        reply.status(403).send({ error: 'Browser origin is not on the local allowlist' });
        return;
      }
    });

    await app.register(fastifyFormbody);

    // All API routes except health, dashboard shell and token login require a
    // strong local bearer token. n8n must send the same token in its credential.
    registerAdminAuth(app, config.ADMIN_TOKEN);
    registerRoutes(app, config);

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

start().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

export { createServer };
