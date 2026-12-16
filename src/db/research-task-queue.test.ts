import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { getDatabase, resetDatabase, setTestDatabase } from './index';

function run(): void {
  setTestDatabase(':memory:');
  try {
    const db = getDatabase();
    const taskId = randomUUID();
    assert.equal(db.createResearchTask({
      id: taskId,
      query: 'dentists',
      location: 'Bengaluru, India',
      category: 'healthcare.dentist',
      maxLeads: 2500
    }), true);

    const firstClaim = db.claimNextResearchTask(30);
    assert.equal(firstClaim?.id, taskId);
    assert.equal(firstClaim?.attemptCount, 1);
    assert.equal(db.getResearchTask(taskId)?.status, 'processing');
    assert.equal(db.claimNextResearchTask(30), undefined, 'a processing task must not be claimed twice');
    assert.equal(db.renewResearchTaskLease(taskId, 30), true);

    const future = () => new Date(Date.now() + 120_000).toISOString();
    const recoveredFirst = db.recoverExpiredResearchTasks(3, future());
    assert.deepEqual(recoveredFirst, { requeued: 1, failed: 0 });
    assert.equal(db.getResearchTask(taskId)?.status, 'pending');

    const secondClaim = db.claimNextResearchTask(30);
    assert.equal(secondClaim?.id, taskId);
    assert.equal(secondClaim?.attemptCount, 2);
    const recoveredSecond = db.recoverExpiredResearchTasks(3, future());
    assert.deepEqual(recoveredSecond, { requeued: 1, failed: 0 });

    const thirdClaim = db.claimNextResearchTask(30);
    assert.equal(thirdClaim?.id, taskId);
    assert.equal(thirdClaim?.attemptCount, 3);
    const recoveredThird = db.recoverExpiredResearchTasks(3, future());
    assert.deepEqual(recoveredThird, { requeued: 0, failed: 1 });

    const failed = db.getResearchTask(taskId);
    assert.equal(failed?.status, 'failed');
    assert.ok(failed?.completed_at);
    assert.equal(failed?.lease_expires_at, null);
    assert.match(String(failed?.last_error), /maximum attempts/);

    const completedId = randomUUID();
    assert.equal(db.createResearchTask({
      id: completedId,
      query: 'clinics',
      location: 'Bengaluru, India'
    }), true);
    assert.equal(db.claimNextResearchTask(30)?.id, completedId);
    assert.equal(db.updateResearchTaskStatus(completedId, 'completed', { leads: [] }), true);
    const completed = db.getResearchTask(completedId);
    assert.equal(completed?.status, 'completed');
    assert.ok(completed?.completed_at);
    assert.equal(completed?.lease_expires_at, null);
    assert.equal(completed?.started_at, null);

    console.log('Durable research-task queue tests passed');
  } finally {
    resetDatabase();
  }
}

run();
