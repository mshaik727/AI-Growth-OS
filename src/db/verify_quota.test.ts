import { LeadDatabase } from './index';
import * as fs from 'fs';
import * as path from 'path';

const testDbPath = path.join(__dirname, '../../data/verify_quota.db');

// Clean up
if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);

const db = new LeadDatabase(testDbPath);

console.log('=== DATABASE VERIFICATION ===\n');

// Check models table
console.log('OpenRouter Models:');
const models = db.getOpenRouterModels();
models.forEach(m => console.log('  ', m.model_id, '- is_free:', m.is_free));

console.log('\n=== QUOTA SHARED VERIFICATION ===\n');

// Test daily limit shared quota
console.log('Test 1: Daily limit shared quota (50 for all :free models)');

let successCount = 0;
for (let i = 0; i < 30; i++) {
  const result = db.reserveQuotaSlotAtomic('qwen/qwen3.8-27b:free');
  if (result) successCount++;
}
console.log('  Reserved 30 from qwen: ', successCount === 30 ? 'SUCCESS' : 'FAILED');

// Now try to reserve from gemma - should be blocked by daily limit
let gemmaSuccess = 0;
for (let i = 0; i < 10; i++) {
  const result = db.reserveQuotaSlotAtomic('google/gemma-4-31b-it:free');
  if (result) gemmaSuccess++;
}
console.log('  Tries to reserve from gemma:', gemmaSuccess, '(should be 0 - daily limit reached)');

// Test per-minute limit
console.log('\nTest 2: Per-minute limit shared quota (20 for all :free models)');

// Clear and test fresh
db.clearReservationsForModel('qwen/qwen3.8-27b:free');

let perMinSuccess = 0;
for (let i = 0; i < 25; i++) {
  const result = db.reserveQuotaSlotAtomic('google/gemma-4-31b-it:free');
  if (result) perMinSuccess++;
}
console.log('  Reserved 25 as fast as possible:', perMinSuccess, '(should be 20)');

console.log('\n=== VERIFICATION COMPLETE ===');

db.close();

if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);

if (perMinSuccess !== 20 || gemmaSuccess !== 0) {
  console.log('\n!!! VERIFICATION FAILED !!!');
  process.exit(1);
}