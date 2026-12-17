import assert from 'node:assert/strict';
import * as sqliteVec from 'sqlite-vec';
import { setTestDatabase, resetDatabase } from './index';

const Database = require('better-sqlite3');
const db = new Database(':memory:');
try {
  sqliteVec.load(db);
  const version = db.prepare('SELECT vec_version() AS version').get() as { version: string };
  assert.equal(typeof version.version, 'string');
  assert.ok(version.version.length > 0);

  db.exec('CREATE VIRTUAL TABLE vector_smoke USING vec0(embedding float[4])');
  const insert = db.prepare('INSERT INTO vector_smoke(embedding) VALUES (?)');
  const vector = Buffer.from(new Float32Array([0.1, 0.2, 0.3, 0.4]).buffer);
  insert.run(vector);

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

  const appDb = setTestDatabase(':memory:');
  try {
    const dentist = appDb.addLead({
      name: 'Dentist Alpha',
      category: 'healthcare',
      description: 'General dentistry and preventive dental care',
      source: 'vector-test'
    });
    const clinic = appDb.addLead({
      name: 'Dental Clinic Gamma',
      category: 'healthcare',
      description: 'Family dental clinic and oral health services',
      source: 'vector-test'
    });
    const restaurant = appDb.addLead({
      name: 'Pizza Restaurant Beta',
      category: 'food',
      description: 'Pizza and Italian dining',
      source: 'vector-test'
    });

    const modelId = '@cf/baai/bge-m3';
    const dentistVector = new Array(1024).fill(0);
    dentistVector[0] = 1;
    const clinicVector = new Array(1024).fill(0);
    clinicVector[0] = 0.98;
    clinicVector[1] = 0.2;
    const restaurantVector = new Array(1024).fill(0);
    restaurantVector[1] = 1;

    appDb.storeLeadEmbedding(dentist.id, dentistVector, modelId);
    appDb.storeLeadEmbedding(clinic.id, clinicVector, modelId);
    appDb.storeLeadEmbedding(restaurant.id, restaurantVector, modelId);

    const semantic = appDb.searchLeadVectors(dentistVector, modelId, 3);
    assert.equal(semantic[0]?.leadId, dentist.id);
    assert.equal(semantic[1]?.leadId, clinic.id);

    const hybrid = appDb.searchLeadsHybrid('dentist', dentistVector, modelId, 3);
    assert.equal(hybrid[0]?.id, dentist.id);
    assert.equal(hybrid[1]?.id, clinic.id);
    assert.equal(hybrid[2]?.id, restaurant.id, 'hybrid RRF should retain the third semantic match');

    assert.throws(
      () => appDb.searchLeadVectors(dentistVector, 'different-model', 3),
      /does not match/
    );

    appDb.updateLead(dentist.id, { description: 'Updated business description' });
    const afterUpdate = appDb.searchLeadVectors(dentistVector, modelId, 3);
    assert.ok(!afterUpdate.some(item => item.leadId === dentist.id), 'lead update must invalidate stale vector');

    console.log('Application sqlite-vec persistence and hybrid RRF tests passed');
  } finally {
    resetDatabase();
  }

} finally {
  db.close();
}
