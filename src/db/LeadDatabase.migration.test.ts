import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LeadDatabase } from './index';

const BetterSqlite3 = require('better-sqlite3');
const directory = mkdtempSync(join(tmpdir(), 'ai-growth-os-migration-'));
const databasePath = join(directory, 'legacy.db');

try {
  const legacy = new BetterSqlite3(databasePath);
  legacy.exec(`
    CREATE TABLE leads (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT, phone TEXT,
      website TEXT, address TEXT, latitude REAL, longitude REAL,
      category TEXT NOT NULL, description TEXT, source TEXT NOT NULL,
      metadata TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP, deleted_at TEXT
    );
    INSERT INTO leads (id, name, category, source)
    VALUES ('internalidtoken', 'Legacy Clinic', 'dental', 'manual');
    CREATE VIRTUAL TABLE leads_fts USING fts5(name, address, description, lead_id);
    INSERT INTO leads_fts (name, address, description, lead_id)
    VALUES ('Legacy Clinic', '', '', 'internalidtoken');
    CREATE TABLE lead_evidence (
      id TEXT PRIMARY KEY, lead_id TEXT NOT NULL, task_id TEXT NOT NULL,
      provider TEXT NOT NULL, discovery_url TEXT, fetched_url TEXT,
      fetched_at TEXT NOT NULL, crawl_success INTEGER NOT NULL,
      page_title TEXT, content_sha256 TEXT,
      structured_entities_json TEXT NOT NULL DEFAULT '[]',
      crawl_error TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);
  legacy.close();

  const database = new LeadDatabase(databasePath);
  const inspect = new BetterSqlite3(databasePath);
  const columns = inspect.prepare('PRAGMA table_info(leads)').all().map((column: { name: string }) => column.name);
  assert.ok(columns.includes('verification_status'));
  assert.ok(columns.includes('confidence'));
  const evidenceColumns = inspect.prepare('PRAGMA table_info(lead_evidence)').all().map((column: { name: string }) => column.name);
  assert.ok(evidenceColumns.includes('field_evidence_json'));
  assert.ok(evidenceColumns.includes('extractor_version'));
  assert.ok(evidenceColumns.includes('security_decisions_json'));

  const legacyRow = inspect.prepare('SELECT * FROM leads WHERE id = ?').get('internalidtoken');
  assert.equal(legacyRow.name, 'Legacy Clinic');
  assert.equal(legacyRow.verification_status, 'pending');
  assert.equal(legacyRow.confidence, null);

  // The old schema indexed lead IDs as searchable content. Migration must
  // rebuild it as UNINDEXED while preserving the canonical lead row.
  const ftsSchema = inspect.prepare(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'leads_fts'"
  ).get() as { sql: string };
  assert.match(ftsSchema.sql, /lead_id\s+UNINDEXED/i);
  assert.equal(database.searchLeads('internalidtoken').some(lead => lead.id === 'internalidtoken'), false);

  // Existing rows must be searchable after the FTS backfill.
  assert.equal(database.searchLeads('Legacy').some(lead => lead.id === 'internalidtoken'), true);

  // FTS must follow searchable-field updates and remove soft-deleted records.
  assert.equal(database.updateLead('internalidtoken', { name: 'Renamed Clinic' }), true);
  assert.equal(database.searchLeads('Legacy').some(lead => lead.id === 'internalidtoken'), false);
  assert.equal(database.searchLeads('Renamed').some(lead => lead.id === 'internalidtoken'), true);
  assert.equal(database.deleteLead('internalidtoken'), true);
  assert.equal(database.searchLeads('Renamed').some(lead => lead.id === 'internalidtoken'), false);

  const evidenceLead = database.addLeadWithEvidence(
    { name: 'Evidence Clinic', category: 'dental', source: 'manual' },
    {
      taskId: 'evidence-task-1',
      provider: 'test-provider',
      discoveryUrl: 'https://example.test',
      fetchedUrl: 'https://example.test/about',
      fetchedAt: '2026-12-16T00:00:00.000Z',
      crawlSuccess: true,
      pageTitle: 'Evidence Clinic',
      contentSha256: 'a'.repeat(64),
      structuredEntities: [{ type: 'LocalBusiness', name: 'Evidence Clinic' }],
      fieldEvidence: { name: { sourceFormat: 'json-ld', pointer: 'structuredData[0].properties.name' } },
      extractorVersion: 'agos-content-extractor/1',
      securityDecisions: { redirects: 'disabled', privateNetworkAccess: 'denied' },
    }
  );
  const evidenceRows = database.getLeadEvidenceByLeadId(evidenceLead.id);
  assert.equal(evidenceRows.length, 1);
  assert.equal(evidenceRows[0].taskId, 'evidence-task-1');
  assert.equal(evidenceRows[0].contentSha256, 'a'.repeat(64));
  assert.deepEqual(evidenceRows[0].fieldEvidence, { name: { sourceFormat: 'json-ld', pointer: 'structuredData[0].properties.name' } });
  assert.equal(evidenceRows[0].extractorVersion, 'agos-content-extractor/1');
  assert.deepEqual(evidenceRows[0].securityDecisions, { redirects: 'disabled', privateNetworkAccess: 'denied' });
  assert.throws(() => inspect.prepare('UPDATE lead_evidence SET provider = ? WHERE id = ?').run('tampered', evidenceRows[0].id), /append-only/);
  assert.throws(() => inspect.prepare('DELETE FROM lead_evidence WHERE id = ?').run(evidenceRows[0].id), /append-only/);

  const newlyAdded = database.addLead({
    name: 'Atomic Search Clinic',
    category: 'dental',
    source: 'manual',
    address: 'Bengaluru',
    description: 'New test lead',
  });
  assert.equal(database.searchLeads('Atomic').some(lead => lead.id === newlyAdded.id), true);
  assert.equal(database.updateLead(newlyAdded.id, { description: 'Updated test description' }), true);
  assert.equal(database.searchLeads('Atomic').some(lead => lead.id === newlyAdded.id), true);

  const insert = inspect.prepare(`
    INSERT INTO leads (id, name, category, source, created_at, verification_status, confidence)
    VALUES (?, ?, 'dental', 'manual', ?, ?, ?)
  `);
  for (let index = 0; index < 105; index += 1) {
    insert.run(`pending-${index}`, `Pending ${index}`, `2026-01-${String((index % 28) + 1).padStart(2, '0')} 00:00:00`, 'pending', null);
  }
  insert.run('verified-1', 'Verified', '2026-12-01 00:00:00', 'verified', 0.9);
  insert.run('deleted-1', 'Deleted', '2026-12-02 00:00:00', 'pending', null);
  inspect.prepare("UPDATE leads SET deleted_at = CURRENT_TIMESTAMP WHERE id = 'deleted-1'").run();

  assert.throws(() => insert.run('bad-confidence', 'Bad', '2026-12-03', 'pending', 1.5));
  const queue = database.getReviewQueue();
  assert.equal(queue.length, 100);
  assert.ok(queue.every(row => row.verification_status === 'pending' && row.deleted_at === null));
  assert.ok(!queue.some(row => row.id === 'verified-1' || row.id === 'deleted-1'));
  assert.ok(queue.every((row, index) => index === 0 || queue[index - 1].created_at >= row.created_at));

  database.close();

  // Reopening an already migrated database must be safe and must preserve rows.
  const reopened = new LeadDatabase(databasePath);
  const reopenedQueue = reopened.getReviewQueue();
  assert.equal(reopenedQueue.length, 100);
  reopened.close();
  inspect.close();

  console.log('LeadDatabase migration/review queue tests: passed');
} finally {
  rmSync(directory, { recursive: true, force: true });
}
