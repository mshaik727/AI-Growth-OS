import Fastify from 'fastify';
import fastifyFormbody from '@fastify/formbody';
import fastifyCors from '@fastify/cors';
import { registerRoutes } from './api/routes';
import { getDatabase } from './db';

const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);

const config = {
  PORT: process.env.PORT || 3000,
  HOST: process.env.HOST || 'localhost',
  GOOGLE_PLACES_API_KEY: process.env.GOOGLE_PLACES_API_KEY || '',
  GEOAPIFY_API_KEY: process.env.GEOAPIFY_API_KEY || '',
  BRIGHT_DATA_SERP_API_KEY: process.env.BRIGHT_DATA_SERP_API_KEY || '',
  LANGSEARCH_API_KEY: process.env.LANGSEARCH_API_KEY || '',
  BRIGHT_DATA_WEB_SCRAPER_API_KEY: process.env.BRIGHT_DATA_WEB_SCRAPER_API_KEY || '',
  LOCATIONIQ_API_KEY: process.env.LOCATIONIQ_API_KEY || '',
  TAVILY_API_KEY: process.env.TAVILY_API_KEY || '',
  SERPAPI_API_KEY: process.env.SERPAPI_API_KEY || '',
  OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY || '',
};

async function createServer() {
  const app = Fastify({
    logger: true,
    bodyLimit: 10 * 1024 * 1024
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