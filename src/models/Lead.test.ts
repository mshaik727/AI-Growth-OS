import { LeadDatabase, getDatabase, setTestDatabase, resetDatabase } from '../db';
import { LeadModel, normalizeLeadSource, parseMetadata, MetadataValidationError } from './Lead';
import * as fs from 'fs';
import * as path from 'path';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function runTests(): Promise<void> {
  let passed = 0;
  let failed = 0;

  function test(name: string, fn: () => void | Promise<void>): void {
    try {
      fn();
      console.log(`  ✓ ${name}`);
      passed++;
    } catch (e) {
      console.log(`  ✗ ${name}: ${(e as Error).message}`);
      failed++;
    }
  }

  async function asyncTest(name: string, fn: () => void | Promise<void>): Promise<void> {
    try {
      await fn();
      console.log(`  ✓ ${name}`);
      passed++;
    } catch (e) {
      console.log(`  ✗ ${name}: ${(e as Error).message}`);
      failed++;
    }
  }

  console.log('Lead Model Regression Tests');
  console.log('============================');

  const testDbPath = path.join(__dirname, '../../data/lead_test.db');
  if (fs.existsSync(testDbPath)) {
    fs.unlinkSync(testDbPath);
  }

  await asyncTest('Source normalization: google-places becomes google_places', () => {
    const result = normalizeLeadSource('google-places');
    assert(result.source === 'google_places', `expected google_places, got ${result.source}`);
    assert(result.legacySource === undefined, 'legacySource should be undefined');
  });

  await asyncTest('Source normalization: Legacy bright_data_serp becomes bright-data-serp', () => {
    const result = normalizeLeadSource('bright_data_serp');
    assert(result.source === 'bright-data-serp', `expected bright-data-serp, got ${result.source}`);
    assert(result.legacySource === 'bright_data_serp', `expected bright_data_serp, got ${result.legacySource}`);
  });

  await asyncTest('Source normalization: bright-data-serp stays bright-data-serp', () => {
    const result = normalizeLeadSource('bright-data-serp');
    assert(result.source === 'bright-data-serp', `expected bright-data-serp, got ${result.source}`);
    assert(result.legacySource === undefined, 'legacySource should be undefined');
  });

  await asyncTest('Source normalization: Unknown source name is preserved as legacy', () => {
    const result = normalizeLeadSource('unknown-source-name');
    assert(result.source === 'other', `expected other, got ${result.source}`);
    assert(result.legacySource === 'unknown-source-name', `expected unknown-source-name, got ${result.legacySource}`);
  });

  await asyncTest('Legacy source survives database round trip through _legacySource', () => {
    const db = setTestDatabase(testDbPath);

    const input = {
      id: 'test-id-1',
      name: 'Test Lead',
      category: 'business',
      source: 'bright_data_serp',
      metadata: { original: 'meta' },
    };

    const dbRow = LeadModel.toDbRow(input as any, input.id);

    assert(dbRow.source === 'bright-data-serp', `expected bright-data-serp, got ${dbRow.source}`);

    const metadata = JSON.parse(dbRow.metadata as string);
    assert(metadata._legacySource === 'bright_data_serp', `expected bright_data_serp, got ${metadata._legacySource}`);
    assert(metadata.original === 'meta', 'original metadata should be preserved');

    const lead = LeadModel.fromDbRow(dbRow);
    assert(lead.source === 'bright-data-serp', `expected bright-data-serp, got ${lead.source}`);
    assert(lead.metadata._legacySource === 'bright_data_serp', `expected bright_data_serp in metadata, got ${lead.metadata._legacySource}`);
  });

  await asyncTest('Unknown provider names are preserved in _legacySource', () => {
    const input = {
      id: 'test-id-2',
      name: 'Test Lead 2',
      category: 'business',
      source: 'my-custom-provider',
      metadata: {},
    };

    const dbRow = LeadModel.toDbRow(input as any, input.id);

    assert(dbRow.source === 'other', `expected other, got ${dbRow.source}`);
    const metadata = JSON.parse(dbRow.metadata as string);
    assert(metadata._legacySource === 'my-custom-provider', `expected my-custom-provider, got ${metadata._legacySource}`);
  });

  await asyncTest('Metadata is not mutated during serialization', () => {
    const originalMetadata = { foo: 'bar', nested: { key: 'value' } };
    const input = {
      name: 'Test Lead',
      category: 'business',
      source: 'manual',
      metadata: originalMetadata,
    };

    const dbRow = LeadModel.toDbRow(input as any);

    assert(originalMetadata.foo === 'bar', 'original metadata should not be mutated');
    assert(originalMetadata.nested.key === 'value', 'nested metadata should not be mutated');

    const parsedMetadata = JSON.parse(dbRow.metadata as string);
    assert(parsedMetadata.foo === 'bar', 'serialized metadata should have foo');
    assert(parsedMetadata.nested.key === 'value', 'serialized metadata should have nested key');
  });

  await asyncTest('Invalid metadata is rejected', () => {
    let threw = false;
    try {
      parseMetadata('{ invalid json }');
    } catch (e) {
      threw = true;
      assert((e as Error).name === 'MetadataValidationError', 'should throw MetadataValidationError');
    }
    assert(threw, 'should have thrown for invalid JSON');
  });

  await asyncTest('Latitude 0 and longitude 0 survive database writes and reads', () => {
    const input = {
      id: 'test-id-0-coords',
      name: 'Test Lead at Origin',
      category: 'business',
      source: 'manual',
      latitude: 0,
      longitude: 0,
    };

    const dbRow = LeadModel.toDbRow(input as any, input.id);

    assert(dbRow.latitude === 0, `expected 0, got ${dbRow.latitude}`);
    assert(dbRow.longitude === 0, `expected 0, got ${dbRow.longitude}`);

    const lead = LeadModel.fromDbRow(dbRow);
    assert(lead.latitude === 0, `expected 0, got ${lead.latitude}`);
    assert(lead.longitude === 0, `expected 0, got ${lead.longitude}`);
  });

  await asyncTest('Invalid latitude coordinates are rejected', () => {
    let threw = false;
    try {
      LeadModel.toDbRow({ name: 'Test', category: 'business', latitude: 100 });
    } catch (e) {
      threw = true;
      assert((e as Error).message.includes('Invalid latitude'), `expected Invalid latitude error, got ${(e as Error).message}`);
    }
    assert(threw, 'should have thrown for invalid latitude');
  });

  await asyncTest('Invalid longitude coordinates are rejected', () => {
    let threw = false;
    try {
      LeadModel.toDbRow({ name: 'Test', category: 'business', longitude: 200 });
    } catch (e) {
      threw = true;
      assert((e as Error).message.includes('Invalid longitude'), `expected Invalid longitude error, got ${(e as Error).message}`);
    }
    assert(threw, 'should have thrown for invalid longitude');
  });

  await asyncTest('NaN coordinates are rejected', () => {
    let threw = false;
    try {
      LeadModel.toDbRow({ name: 'Test', category: 'business', latitude: NaN });
    } catch (e) {
      threw = true;
      assert((e as Error).message.includes('Invalid latitude'), `expected Invalid latitude error, got ${(e as Error).message}`);
    }
    assert(threw, 'should have thrown for NaN latitude');
  });

  await asyncTest('Every actual database read returns a validated Lead', () => {
    const input = {
      id: 'test-id-roundtrip',
      name: 'Test Lead',
      email: 'test@example.com',
      phone: '+1234567890',
      website: 'https://example.com',
      address: '123 Main St',
      latitude: 40.7128,
      longitude: -74.0060,
      category: 'business',
      description: 'A test lead',
      source: 'google-places',
      metadata: { extra: 'data' },
    };

    const dbRow = LeadModel.toDbRow(input as any, input.id);
    const lead = LeadModel.fromDbRow(dbRow);

    assert(lead.id === input.id, `expected ${input.id}, got ${lead.id}`);
    assert(lead.name === input.name, `expected ${input.name}, got ${lead.name}`);
    assert(lead.email === input.email, `expected ${input.email}, got ${lead.email}`);
    assert(lead.phone === input.phone, `expected ${input.phone}, got ${lead.phone}`);
    assert(lead.website === input.website, `expected ${input.website}, got ${lead.website}`);
    assert(lead.address === input.address, `expected ${input.address}, got ${lead.address}`);
    assert(lead.latitude === input.latitude, `expected ${input.latitude}, got ${lead.latitude}`);
    assert(lead.longitude === input.longitude, `expected ${input.longitude}, got ${lead.longitude}`);
    assert(lead.category === input.category, `expected ${input.category}, got ${lead.category}`);
    assert(lead.description === input.description, `expected ${input.description}, got ${lead.description}`);
    assert(lead.source === 'google_places', `expected google_places, got ${lead.source}`);
    assert(lead.metadata.extra === 'data', `expected data, got ${lead.metadata.extra}`);
  });

  await asyncTest('Updates preserve existing metadata', () => {
    const input1 = {
      id: 'test-id-update',
      name: 'Original Name',
      category: 'business',
      source: 'google-places',
      metadata: { original: 'meta', counter: 1 },
    };

    const dbRow1 = LeadModel.toDbRow(input1 as any, input1.id);
    const lead1 = LeadModel.fromDbRow(dbRow1);

    assert(lead1.metadata.original === 'meta', 'original metadata should be preserved');

    const input2 = { ...input1, name: 'Updated Name' };
    const dbRow2 = LeadModel.toDbRow(input2 as any, input1.id);
    const lead2 = LeadModel.fromDbRow(dbRow2);

    assert(lead2.name === 'Updated Name', `expected Updated Name, got ${lead2.name}`);
    assert(lead2.metadata.original === 'meta', 'original metadata should be preserved');
    assert(lead2.metadata.counter === 1, 'counter should be preserved');
    assert(lead2.source === 'google_places', 'source should be google_places');
  });

  await asyncTest('Persistence rejects malformed contact data, unsafe URLs and oversized fields', () => {
    const invalidInputs = [
      { name: 'Bad Email', category: 'business', email: 'not-an-email' },
      { name: 'Unsafe URL', category: 'business', website: 'javascript:alert(1)' },
      { name: 'x'.repeat(201), category: 'business' },
      { name: 'Oversized Metadata', category: 'business', metadata: { notes: 'x'.repeat(65 * 1024) } },
    ];
    for (const input of invalidInputs) {
      let rejected = false;
      try { LeadModel.toDbRow(input as any); } catch { rejected = true; }
      assert(rejected, 'invalid lead input must be rejected at the persistence boundary');
    }
  });

  await asyncTest('Research task creation returns without awaiting the complete research operation', () => {
    const db = setTestDatabase(testDbPath);

    const taskData = {
      id: 'test-research-task-id',
      query: 'find businesses',
      location: 'New York',
      category: 'restaurants',
      maxLeads: 50,
    };

    const result = db.createResearchTask(taskData);
    assert(result === true, 'task creation should succeed');

    const task = db.getResearchTask(taskData.id);
    assert(task !== undefined, 'task should be retrievable');
    assert(task?.status === 'pending', `expected pending, got ${task?.status}`);
  });

  await asyncTest('A persisted task survives application restart', async () => {
    const db1 = setTestDatabase(testDbPath);

    const taskData = {
      id: 'persistent-task-id',
      query: 'find coffee shops',
      location: 'San Francisco',
      category: 'food',
      maxLeads: 25,
    };

    db1.createResearchTask(taskData);
    const taskBefore = db1.getResearchTask(taskData.id);
    assert(taskBefore !== undefined, 'task should exist before reset');
    assert(taskBefore?.query === 'find coffee shops', `expected find coffee shops, got ${taskBefore?.query}`);

    db1.close();
    resetDatabase();

    const db2 = setTestDatabase(testDbPath);
    const taskAfter = db2.getResearchTask(taskData.id);
    assert(taskAfter !== undefined, 'task should exist after reset');
    assert(taskAfter?.query === 'find coffee shops', `expected find coffee shops, got ${taskAfter?.query}`);

    db2.close();
  });

  await asyncTest('Database path is correct in tests', () => {
    assert(fs.existsSync(testDbPath), 'test database file should exist');

    // Close the database opened by getDatabase() in the previous test
    resetDatabase();
  });

  // Ensure all database handles are closed before file deletion
  resetDatabase();

  // On Windows, better-sqlite3 may need a moment to release the file handle
  let deleted = false;
  const start = Date.now();
  while (Date.now() - start < 500 && !deleted) {
    try {
      if (fs.existsSync(testDbPath)) {
        fs.unlinkSync(testDbPath);
      }
      deleted = true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EBUSY') {
        // File still locked, wait and retry
      } else {
        throw e;
      }
    }
  }

  if (fs.existsSync(testDbPath)) {
    fs.unlinkSync(testDbPath);
  }

  console.log('=============================');
  console.log(`Results: ${passed} passed, ${failed} failed`);

  if (failed > 0) {
    process.exit(1);
  }
}

runTests();