const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.RESEARCH_WORKER_ENABLED = 'false';

// Keep the startup smoke test isolated from the Founder’s real data/leads.db.
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-growth-os-smoke-'));
const tempDatabasePath = path.join(tempDir, 'smoke.db');
const { setTestDatabase, resetDatabase } = require('../dist/db');
const { createServer } = require('../dist/server.js');

(async () => {
  let app;
  try {
    setTestDatabase(tempDatabasePath);
    app = await createServer();
    await app.ready();
    await app.close();
    app = undefined;
    resetDatabase();
    process.stdout.write('Production server startup smoke test passed (isolated temporary database)\n');
  } finally {
    if (app) {
      await app.close();
    }
    resetDatabase();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
})().catch(error => {
  process.stderr.write(String(error && error.stack ? error.stack : error) + '\n');
  process.exitCode = 1;
});
