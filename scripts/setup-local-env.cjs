#!/usr/bin/env node
'use strict';

// Local-only setup helper. It never sends secrets anywhere; display is opt-in and one-time.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const readline = require('node:readline');

const root = process.cwd();
const envPath = path.join(root, '.env');
const examplePath = path.join(root, '.env.example');
const legacyPath = path.join(root, 'api.env');
const key = 'AI_GROWTH_OS_ADMIN_TOKEN';
const tokenPattern = /^[A-Za-z0-9_-]{43,}$/;

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const answerQueue = [];
const answerWaiters = [];
rl.on('line', line => {
  const waiter = answerWaiters.shift();
  if (waiter) waiter(line);
  else answerQueue.push(line);
});
function nextAnswer() {
  if (answerQueue.length) return Promise.resolve(answerQueue.shift());
  return new Promise(resolve => answerWaiters.push(resolve));
}
async function ask(question, defaultYes = true) {
  const suffix = defaultYes ? ' [Y/n] ' : ' [y/N] ';
  process.stdout.write(question + suffix);
  const answer = await nextAnswer();
  const value = answer.trim().toLowerCase();
  if (!value) return defaultYes;
  return ['y', 'yes'].includes(value);
}
function stop(message) {
  console.error('\nSETUP BLOCKED: ' + message);
  rl.close();
  process.exitCode = 1;
}

async function main() {
  if (!fs.existsSync(path.join(root, 'package.json'))) {
    stop('Run this command from the AI Growth OS project folder (the folder containing package.json).');
    return;
  }

  if (!fs.existsSync(envPath)) {
    if (fs.existsSync(legacyPath)) {
      const useLegacy = await ask('I found api.env but no .env. Use api.env as the starting local configuration? Existing file will be kept unchanged.', true);
      if (!useLegacy) {
        console.log('No files changed. Move or copy your configuration to .env yourself, then run setup again.');
        rl.close();
        return;
      }
      fs.copyFileSync(legacyPath, envPath, fs.constants.COPYFILE_EXCL);
      console.log('Created .env from api.env. The original api.env was not changed.');
    } else if (fs.existsSync(examplePath)) {
      fs.copyFileSync(examplePath, envPath, fs.constants.COPYFILE_EXCL);
      console.log('Created .env from .env.example. Add provider credentials locally when required.');
    } else {
      stop('Neither .env, api.env, nor .env.example exists. Restore .env.example and retry.');
      return;
    }
  }

  let content = fs.readFileSync(envPath, 'utf8');
  const lines = content.split(/\r?\n/);
  const matches = [];
  for (let i = 0; i < lines.length; i++) {
    if (new RegExp('^\\s*' + key + '\\s*=').test(lines[i])) matches.push(i);
  }
  if (matches.length > 1) {
    stop('.env contains more than one ' + key + ' entry. No token changes were made; remove duplicate entries manually and retry.');
    return;
  }

  if (matches.length === 1) {
    const current = lines[matches[0]].slice(lines[matches[0]].indexOf('=') + 1).trim();
    if (tokenPattern.test(current)) {
      const rotate = await ask('A valid administrator token already exists. Generate and save a fresh replacement token? (Choose No to keep the existing token)', false);
      if (!rotate) {
        console.log('Existing administrator token preserved. Its value was not displayed.');
        rl.close();
        return;
      }
    } else {
      const replace = await ask('The administrator-token entry is empty or invalid. Generate and save a secure token now?', true);
      if (!replace) {
        console.log('No token changes made. Protected API access will remain unavailable until a valid token is configured.');
        rl.close();
        return;
      }
    }
  } else {
    const create = await ask('Generate and save a secure local administrator token now?', true);
    if (!create) {
      console.log('No token changes made. Protected API access will remain unavailable until a valid token is configured.');
      rl.close();
      return;
    }
  }

  const token = crypto.randomBytes(32).toString('base64url');
  const entry = key + '=' + token;
  if (matches.length === 1) {
    lines[matches[0]] = entry;
    content = lines.join('\n');
  } else {
    content = content.replace(/\s*$/, '') + '\n' + entry + '\n';
  }

  // Write atomically and restrict permissions where the platform supports it.
  const tempPath = envPath + '.tmp-' + process.pid;
  try {
    fs.writeFileSync(tempPath, content, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    fs.renameSync(tempPath, envPath);
  } catch (error) {
    try { if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath); } catch {}
    throw error;
  }

  console.log('\nSUCCESS: A new administrator token was generated and saved in the local .env file.');
  const reveal = await ask('Display the new token once in this terminal so you can copy it into the local dashboard/n8n credential? Keep your screen private.', false);
  if (reveal) {
    console.log('\nLOCAL ADMIN TOKEN (do not share or paste into chat):');
    console.log(token);
    console.log('Copy it now, then clear the terminal or close this window.');
  } else {
    console.log('Token value not displayed. Keep .env private; never commit or upload it.');
  }
  console.log('Existing provider API-key lines were preserved. No provider/model zero-cost gate was changed.');
  console.log('Next: run npm run dev. Keep the V4 n8n workflow inactive.');
  rl.close();
}

main().catch(error => {
  console.error('\nSETUP FAILED: ' + (error && error.message ? error.message : 'Unknown error'));
  rl.close();
  process.exitCode = 1;
});
