import assert from 'node:assert/strict';
import { setTestDatabase, resetDatabase } from '../db';
import { GeoapifyProvider } from './GeoapifyProvider';

async function run(): Promise<void> {
  setTestDatabase(':memory:');
  try {
    let current = new Date('2026-12-17T23:59:00.000Z');
    const provider = new GeoapifyProvider('test-key', () => new Date(current));

    assert.equal(provider.getQuotaInfo().usedToday, 0);
    assert.equal(provider.getQuotaInfo().remaining, 3000);

    // Exhaust the in-memory and persisted application budget before midnight.
    provider.incrementUsage('test', 3000);
    assert.equal(provider.isAvailable(), false);
    assert.equal(provider.getQuotaInfo().remaining, 0);

    // A long-running process must refresh at the UTC boundary without restart.
    current = new Date('2026-12-18T00:00:00.000Z');
    const afterRollover = provider.getQuotaInfo();
    assert.equal(afterRollover.usedToday, 0);
    assert.equal(afterRollover.remaining, 3000);
    assert.equal(provider.isAvailable(), true);
    assert.equal(afterRollover.resetsAt.toISOString(), '2026-12-19T00:00:00.000Z');

    // New-day reservations are recorded separately from yesterday's usage.
    provider.incrementUsage('geocoding', 1);
    assert.equal(provider.getQuotaInfo().usedToday, 1);
    assert.equal(provider.getQuotaInfo().remaining, 2999);

    console.log('Geoapify UTC quota rollover tests passed');
  } finally {
    resetDatabase();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
