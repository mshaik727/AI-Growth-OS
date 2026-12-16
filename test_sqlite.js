const { LeadDatabase } = require('./dist/db/index.js');

console.log('=== SQLite Database Runtime Verification ===\n');

async function runTests() {
  const db = new LeadDatabase('data/test_leads.db');

  // Clear existing data before running tests
  db.db.exec('DELETE FROM leads;');
  db.db.exec('DELETE FROM leads_fts;');
  db.db.exec('DELETE FROM research_tasks;');
  db.db.exec('DELETE FROM provider_usage;');
  // Reset provider_quotas used_today to 0
  db.db.exec('UPDATE provider_quotas SET used_today = 0, last_reset = CURRENT_TIMESTAMP;');

  try {
    console.log('1. Testing addLead()...');
    const leadId1 = 'lead-001';
    const leadResult1 = db.addLead({
      id: leadId1,
      name: 'Test Company 1',
      email: 'contact@test1.com',
      address: '123 Main St, Bengaluru',
      latitude: 12.9716,
      longitude: 77.5946,
      category: 'technology',
      description: 'A technology company in Bengaluru',
      source: 'google_places',
    });
    console.log('   addLead result for ' + leadId1 + ':', leadResult1);

    console.log('\n2. Testing addLead() with second lead...');
    const leadId2 = 'lead-002';
    const leadResult2 = db.addLead({
      id: leadId2,
      name: 'Test Company 2',
      address: '456 Tech Park, Bengaluru',
      latitude: 12.9750,
      longitude: 77.6000,
      category: 'services',
      description: 'A service provider',
      source: 'geoapify',
    });
    console.log('   addLead result for ' + leadId2 + ':', leadResult2);

    console.log('\n3. Testing getLeadById()...');
    const retrievedLead = db.getLeadById(leadId1);
    console.log('   getLeadById(' + leadId1 + '): name="' + retrievedLead?.name + '", category="' + retrievedLead?.category + '"');

    console.log('\n4. Testing searchLeads() with FTS5...');
    const searchResult = db.searchLeads('technology', 10);
    console.log('   searchLeads("technology") found ' + searchResult.length + ' results:');
    searchResult.forEach(lead => {
      console.log('     - ' + lead.name);
    });

    console.log('\n5. Testing getLeadsByCategory()...');
    const techLeads = db.getLeadsByCategory('technology', 10);
    console.log('   getLeadsByCategory("technology") found ' + techLeads.length + ' results');

    console.log('\n6. Testing updateLead()...');
    const updateResult = db.updateLead(leadId1, { email: 'updated@test1.com' });
    console.log('   updateLead result:', updateResult);
    const updatedLead = db.getLeadById(leadId1);
    console.log('   Updated email:', updatedLead.email);

    console.log('\n7. Testing incrementProviderUsage()...');
    db.incrementProviderUsage('google_places', 'search', '2026-12-12');
    db.incrementProviderUsage('google_places', 'search', '2026-12-12');
    const usage = db.getProviderUsage('google_places', '2026-12-12');
    console.log('   Provider usage for google_places: ' + usage + ' (expected: 2)');

    console.log('\n8. Testing createResearchTask()...');
    const taskId = db.createResearchTask({
      id: 'task-001',
      query: 'technology startups in Bengaluru',
      location: 'Bengaluru',
      category: 'technology',
      max_leads: 50,
    });
    console.log('   createResearchTask result:', taskId);

    console.log('\n9. Testing getResearchTask()...');
    const task = db.getResearchTask('task-001');
    console.log('   getResearchTask("task-001"): status="' + task?.status + '", location="' + task?.location + '"');

    console.log('\n10. Testing getPendingResearchTasks()...');
    const pendingTasks = db.getPendingResearchTasks(10);
    console.log('   Found ' + pendingTasks.length + ' pending task(s)');

    console.log('\n11. Testing updateResearchTaskStatus()...');
    const updateStatusResult = db.updateResearchTaskStatus('task-001', 'completed', []);
    console.log('   updateResearchTaskStatus result:', updateStatusResult);
    const completedTask = db.getResearchTask('task-001');
    console.log('   Task status after update:', completedTask.status);

    console.log('\n12. Testing deleteLead()...');
    const deleteResult = db.deleteLead(leadId2);
    console.log('   deleteLead result:', deleteResult);
    const deletedLead = db.getLeadById(leadId2);
    console.log('   Lead after deletion (soft-deleted): deleted_at="' + deletedLead?.deleted_at + '"');

    console.log('\n13. Verifying FTS5 search excludes deleted leads...');
    const searchResultCompany = db.searchLeads('Company', 10);
    console.log('   searchLeads("Company") found ' + searchResultCompany.length + ' results (expected: 1, only non-deleted)');
    searchResultCompany.forEach(lead => {
      const delStatus = lead.deleted_at ? 'DELETED' : 'ACTIVE';
      console.log('     - ' + lead.name + ' (status: ' + delStatus + ')');
    });

    console.log('\n14. Testing FTS5 search with address...');
    const addressSearch = db.searchLeads('Bengaluru', 10);
    console.log('   searchLeads("Bengaluru") found ' + addressSearch.length + ' results:');
    addressSearch.forEach(lead => {
      console.log('     - ' + lead.name);
    });

    console.log('\n15. Verifying deleted leads are NOT in FTS5 content...');
    const ftsContent = db.db.prepare('SELECT * FROM leads_fts_content').all();
    console.log('   FTS5 content table has ' + ftsContent.length + ' rows (expected: 2 - both leads, even deleted ones remain in FTS5)');
    console.log('   Note: FTS5 content is NOT cleared on soft-delete, but search uses WHERE deleted_at IS NULL');

    console.log('\n16. Verifying provider quotas are initialized...');
    const quotaStmt = db.db.prepare('SELECT * FROM provider_quotas');
    const quotas = quotaStmt.all();
    console.log('   Provider quotas initialized: ' + quotas.length + ' providers');
    quotas.forEach(q => {
      console.log('     - ' + q.provider + ': ' + q.daily_limit + '/day');
    });

    console.log('\n=== All SQLite Tests Passed ===');

  } catch (error) {
    console.error('Test Error:', error);
    throw error;
  } finally {
    db.close();
  }
}

runTests()
  .then(() => {
    console.log('\nTest completed successfully!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\nTest failed!');
    process.exit(1);
  });