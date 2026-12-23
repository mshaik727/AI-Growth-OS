'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const script = path.resolve(__dirname, 'setup-local-env.cjs');
function runSetup(cwd, input) {
  return spawnSync(process.execPath, [script], {
    cwd,
    input,
    encoding: 'utf8',
    timeout: 10000,
  });
}
function tempProject() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-growth-os-setup-'));
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"test"}\n');
  return dir;
}

test('imports api.env without changing it and creates a local admin token', () => {
  const dir = tempProject();
  const legacy = 'GOOGLE_PLACES_API_KEY=example-local-value\n';
  fs.writeFileSync(path.join(dir, 'api.env'), legacy);
  const result = runSetup(dir, 'y\ny\nn\n');

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(fs.readFileSync(path.join(dir, 'api.env'), 'utf8'), legacy);
  const env = fs.readFileSync(path.join(dir, '.env'), 'utf8');
  assert.match(env, /GOOGLE_PLACES_API_KEY=example-local-value/);
  const match = env.match(/^AI_GROWTH_OS_ADMIN_TOKEN=([A-Za-z0-9_-]{43,})$/m);
  assert.ok(match, 'a strong base64url admin token should be saved');
  assert.ok(!result.stdout.includes(match[1]), 'token must remain hidden when display is declined');
});

test('preserves an existing valid token when rotation is declined', () => {
  const dir = tempProject();
  const token = 'A'.repeat(43);
  const original = 'LANGSEARCH_API_KEY=keep-me\nAI_GROWTH_OS_ADMIN_TOKEN=' + token + '\n';
  fs.writeFileSync(path.join(dir, '.env'), original);
  const result = runSetup(dir, 'n\n');

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(fs.readFileSync(path.join(dir, '.env'), 'utf8'), original);
  assert.ok(!result.stdout.includes(token));
});

test('blocks duplicate administrator-token entries without changing the file', () => {
  const dir = tempProject();
  const original = 'AI_GROWTH_OS_ADMIN_TOKEN=one\nAI_GROWTH_OS_ADMIN_TOKEN=two\n';
  fs.writeFileSync(path.join(dir, '.env'), original);
  const result = runSetup(dir, '');

  assert.equal(result.status, 1);
  assert.equal(fs.readFileSync(path.join(dir, '.env'), 'utf8'), original);
  assert.match(result.stderr, /more than one AI_GROWTH_OS_ADMIN_TOKEN/);
});
