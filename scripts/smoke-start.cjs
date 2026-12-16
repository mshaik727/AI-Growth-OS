process.env.RESEARCH_WORKER_ENABLED = 'false';
const { createServer } = require('../dist/server.js');
const { getDatabase } = require('../dist/db');

(async () => {
  const app = await createServer();
  await app.ready();
  await app.close();
  getDatabase().close();
  process.stdout.write('Production server startup smoke test passed\n');
})().catch(error => {
  process.stderr.write(String(error && error.stack ? error.stack : error) + '\n');
  process.exitCode = 1;
});
