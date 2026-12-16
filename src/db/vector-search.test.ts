import assert from 'node:assert/strict';
import * as sqliteVec from 'sqlite-vec';

const Database = require('better-sqlite3');
const db = new Database(':memory:');
try {
  sqliteVec.load(db);
  const version = db.prepare('SELECT vec_version() AS version').get() as { version: string };
  assert.equal(typeof version.version, 'string');
  assert.ok(version.version.length > 0);

  db.exec('CREATE VIRTUAL TABLE vector_smoke USING vec0(embedding float[4])');
  const insert = db.prepare('INSERT INTO vector_smoke(rowid, embedding) VALUES (?, ?)');
  const vector = Buffer.from(new Float32Array([0.1, 0.2, 0.3, 0.4]).buffer);
  insert.run(1, vector);

  const query = Buffer.from(new Float32Array([0.1, 0.2, 0.3, 0.4]).buffer);
  const nearest = db.prepare(`
    SELECT rowid, distance
    FROM vector_smoke
    WHERE embedding MATCH ?
    ORDER BY distance
    LIMIT 1
  `).get(query) as { rowid: number; distance: number };

  assert.equal(nearest.rowid, 1);
  assert.ok(nearest.distance <= 0.00001);
  console.log(`sqlite-vec smoke test passed (version ${version.version})`);
} finally {
  db.close();
}
