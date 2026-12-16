const { getDatabase } = require('./dist/db/index.js');
const db = getDatabase();
const rawDb = db.db;

// Check what tables exist using prepare
const stmt1 = rawDb.prepare("SELECT name FROM sqlite_master WHERE type='table'");
const tables = stmt1.all();
console.log("Tables:", tables);

// Check FTS tables
const stmt2 = rawDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%fts%'");
const ftables = stmt2.all();
console.log("FTS tables:", ftables);

// Check virtual tables
const stmt3 = rawDb.prepare("SELECT name, type FROM sqlite_master WHERE type='virtual'");
const vtables = stmt3.all();
console.log("Virtual tables:", vtables);

// Check all entries in sqlite_master
const stmt4 = rawDb.prepare("SELECT * FROM sqlite_master");
const all = stmt4.all();
console.log("All sqlite_master entries:", all);

// Try to query FTS
try {
  const results = db.searchLeads("Test");
  console.log("FTS search results:", results.length);
} catch(e) {
  console.log("FTS search error:", e.message);
}

db.close();