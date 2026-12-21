import Fastify from 'fastify';
import fastifyFormbody from '@fastify/formbody';
import fastifyCors from '@fastify/cors';
import { registerRoutes } from './api/routes';
import { getDatabase } from './db';

const config = {
  PORT: process.env.PORT || 3000,
  HOST: process.env.HOST || 'localhost',
  GOOGLE_PLACES_API_KEY: process.env.GOOGLE_PLACES_API_KEY || '',
  GEOAPIFY_API_KEY: process.env.GEOAPIFY_API_KEY || '',
  BRIGHT_DATA_SERP_API_KEY: process.env.BRIGHT_DATA_SERP_API_KEY || '',
  LANGSEARCH_API_KEY: process.env.LANGSEARCH_API_KEY || '',
  BRIGHT_DATA_WEB_SCRAPER_API_KEY: process.env.BRIGHT_DATA_WEB_SCRAPER_API_KEY || '',
  LOCATIONIQ_API_KEY: process.env.LOCATIONIQ_API_KEY || '',
  FREE_LLMAPI_API_KEY: process.env.FREE_LLMAPI_API_KEY || '',
  FREE_LLMAPI_BASE_URL: process.env.FREE_LLMAPI_BASE_URL || 'https://free-llm-api.com/v1',
};

async function createServer() {
  const app = Fastify({
    logger: true,
    bodyLimit: 10 * 1024 * 1024
  });

  try {
    await app.register(fastifyCors, {
      origin: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      credentials: true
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