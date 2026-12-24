import { LeadDatabase } from './index';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function makeDb(): { db: LeadDatabase; file: string } {
  const file = path.join(os.tmpdir(), `ai-growth-os-leads-${Date.now()}-${Math.random().toString(16).slice(2)}.db`);
  return { db: new LeadDatabase(file), file };
}

function clean(file: string): void {
  for (const suffix of ['', '-shm', '-wal']) {
    const target = file + suffix;
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }
}

function testDatabaseCreatesMissingParentDirectory(): void {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-growth-os-missing-db-parent-'));
  const nestedFile = path.join(root, 'data', 'nested', 'leads.db');
  let db: LeadDatabase | undefined;
  try {
    db = new LeadDatabase(nestedFile);
    assert(fs.existsSync(path.dirname(nestedFile)), 'SQLite parent directory should be created automatically');
  } finally {
    db?.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function runTests(): void {
  testDatabaseCreatesMissingParentDirectory();
  const { db, file } = makeDb();
  try {
    const first = db.addLead({
      name: 'North Star Dental',
      category: 'dentist',
      source: 'geoapify',
      address: '12 Main Road, Bengaluru',
      metadata: {
        providerRecordId: 'place-123', providerSource: 'geoapify', sourceUrl: 'https://source.example/one',
        researchProvenance: { taskId: 'task-1', recordStatus: 'discovery_candidate_unverified', analysisStatus: 'analysis_unavailable', verificationStatus: 'not_run', businessIdentityVerified: false, contactDetailsVerified: false, outreachAuthorized: false },
      },
    });
    const renamed = db.addLead({
      name: 'North Star Dental Clinic',
      category: 'dentist',
      source: 'geoapify',
      address: '12 Main Road, Bengaluru',
      metadata: {
        providerRecordId: 'place-123', providerSource: 'geoapify', sourceUrl: 'https://source.example/two',
        researchProvenance: { taskId: 'task-2', recordStatus: 'discovery_candidate_unverified', analysisStatus: 'analysis_verified', verificationStatus: 'verified', businessIdentityVerified: false, contactDetailsVerified: false, outreachAuthorized: false },
      },
    });
    assert(first.id === renamed.id, 'same provider-native ID must merge even when provider changes the business display name');
    assert(renamed.metadata.automationEligible === false, 'merged CRM record must remain ineligible for outreach');
    assert((renamed.metadata.researchProvenance as any)?.taskId === 'task-2',
      'latest research provenance should be retained when a duplicate candidate is merged');
    assert((renamed.metadata.researchProvenance as any)?.businessIdentityVerified === false &&
      (renamed.metadata.researchProvenance as any)?.contactDetailsVerified === false &&
      (renamed.metadata.researchProvenance as any)?.outreachAuthorized === false,
      'an AI-verified analysis must never mark the business, contact details, or outreach permission as verified');
    assert(Array.isArray(renamed.metadata.discoverySources) && renamed.metadata.discoverySources.length === 2,
      'both discovery observations must be retained');
    const firstEvidence = db.getLeadFieldEvidence(first.id);
    assert(firstEvidence.length === 2 && firstEvidence.every((item: any) => item.fieldName === 'address'), 'both provider observations should create address evidence only');
    assert(firstEvidence.every((item: any) => item.verificationStatus === 'discovered'), 'addresses from provider records must remain unverified');

    const evidenceLead = db.addLead({
      name: 'Evidence Dental',
      category: 'dentist',
      source: 'bright-data-web-scraper',
      email: 'hello@evidence.example',
      phone: '+91 80000 00000',
      website: 'https://evidence.example',
      address: '9 Evidence Street, Bengaluru',
      metadata: {
        providerSource: 'bright-data-web-scraper',
        consentStatus: 'verified',
        sourceUrl: 'https://directory.example/business/evidence-dental?api_key=fixture-secret&region=blr',
        fieldEvidence: { email: { sourceUrl: 'https://evidence.example/contact?token=fixture-secret&view=public' } },
        socialProfiles: ['https://www.linkedin.com/company/evidence-dental'],
      },
    });
    const evidence = db.getLeadFieldEvidence(evidenceLead.id);
    assert(evidence.length === 5, 'website, email, phone, address and social profile candidates should each have evidence rows');
    const emailEvidence = evidence.find((item: any) => item.fieldName === 'email') as any;
    assert(emailEvidence?.sourceUrl === 'https://evidence.example/contact?view=public', 'field-specific source URL should take precedence and credential query parameters must be removed');
    assert(emailEvidence?.evidenceScope === 'field_level', 'field-specific URL should be marked field-level');
    assert(emailEvidence?.verificationStatus === 'discovered', 'new contact evidence must never be marked verified automatically');
    const websiteEvidence = evidence.find((item: any) => item.fieldName === 'website') as any;
    assert(websiteEvidence?.evidenceScope === 'record_level', 'generic provider source must be labelled record-level');
    assert(websiteEvidence?.verificationStatus !== 'verified', 'provider record provenance must not imply verification');
    assert(!JSON.stringify(evidence).includes('fixture-secret'), 'credential-like source URL parameters must not be persisted in evidence');
    assert(evidenceLead.metadata.automationEligible === false, 'field evidence must not enable outreach');
    assert(evidenceLead.metadata.consentStatus === 'not_recorded', 'caller-supplied consent labels must be reset to not_recorded');

    const evidenceRepeat = db.addLead({
      name: 'Evidence Dental',
      category: 'dentist',
      source: 'bright-data-web-scraper',
      email: 'hello@evidence.example',
      phone: '+91 80000 00000',
      website: 'https://evidence.example',
      address: '9 Evidence Street, Bengaluru',
      metadata: {
        providerSource: 'bright-data-web-scraper',
        sourceUrl: 'https://directory.example/business/evidence-dental?api_key=fixture-secret&region=blr',
        fieldEvidence: { email: { sourceUrl: 'https://evidence.example/contact?token=fixture-secret&view=public' } },
        socialProfiles: ['https://www.linkedin.com/company/evidence-dental'],
      },
    });
    assert(evidenceRepeat.id === evidenceLead.id, 'repeat evidence should attach to the same CRM lead');
    assert(db.getLeadFieldEvidence(evidenceLead.id).length === 5, 'identical repeated evidence should not create duplicate rows');

    const newEvidenceObservation = db.addLead({
      name: 'Evidence Dental',
      category: 'dentist',
      source: 'bright-data-web-scraper',
      email: 'hello@evidence.example',
      phone: '+91 80000 00000',
      website: 'https://evidence.example',
      address: '9 Evidence Street, Bengaluru',
      metadata: {
        providerSource: 'bright-data-web-scraper',
        sourceUrl: 'https://directory.example/business/evidence-dental/second-source',
        fieldEvidence: { email: { sourceUrl: 'https://evidence.example/contact/second-source' } },
        socialProfiles: ['https://www.linkedin.com/company/evidence-dental'],
      },
    });
    assert(newEvidenceObservation.id === evidenceLead.id, 'new source observation should attach to the existing CRM lead');
    const allEvidence = db.getLeadFieldEvidence(evidenceLead.id);
    assert(allEvidence.length === 10, 'a genuinely new source URL should append a distinct set of evidence observations');
    assert(allEvidence.some((item: any) => item.sourceUrl === 'https://directory.example/business/evidence-dental/second-source'),
      'the distinct source observation URL should be retained');

    const otherProvider = db.addLead({
      name: 'Another North Star',
      category: 'dentist',
      source: 'tavily',
      metadata: { providerRecordId: 'place-123', providerSource: 'tavily' },
    });
    assert(otherProvider.id !== first.id, 'provider-native IDs must be scoped to their provider');

    const sameAddress = db.addLead({
      name: 'River Dental',
      category: 'dentist',
      source: 'geoapify',
      address: '44 Lake View Road, Bengaluru',
      metadata: { providerRecordId: 'river-1', providerSource: 'geoapify' },
    });
    const crossSourceSameAddress = db.addLead({
      name: 'River Dental',
      category: 'dentist',
      source: 'serpapi',
      address: '44 Lake View Road, Bengaluru',
      metadata: { providerRecordId: 'river-2', providerSource: 'serpapi' },
    });
    assert(sameAddress.id === crossSourceSameAddress.id, 'exact normalized name and address should merge across sources');

    const branchOne = db.addLead({
      name: 'Unity Dental',
      category: 'dentist',
      source: 'geoapify',
      latitude: 12.91001,
      longitude: 77.61001,
      metadata: { providerRecordId: 'unity-1', providerSource: 'geoapify' },
    });
    const branchTwo = db.addLead({
      name: 'Unity Dental',
      category: 'dentist',
      source: 'geoapify',
      latitude: 12.92001,
      longitude: 77.62001,
      metadata: { providerRecordId: 'unity-2', providerSource: 'geoapify' },
    });
    assert(branchOne.id !== branchTwo.id, 'same-name businesses at different coordinates must remain separate');

    const runId = 'discovery-history-test-run';
    assert(db.createDiscoveryRun(runId, { country: 'India', city: 'Bengaluru', categories: ['dentists'] }), 'discovery run should be created');
    assert(db.updateDiscoveryRun(runId, 'completed', { discovery: { raw: 4, accepted: 2 }, providerOutcomes: [{ name: 'fixture', status: 'succeeded', resultCount: 4 }] }), 'discovery run should be completed');
    const storedRun = db.getDiscoveryRun(runId) as any;
    assert(storedRun?.status === 'completed', 'discovery run status should persist');
    assert(storedRun.report?.discovery?.accepted === 2, 'discovery report counts should persist');
    assert(storedRun.report?.providerOutcomes?.[0]?.status === 'succeeded', 'provider outcomes should persist');
    assert(db.listDiscoveryRuns(10, 0).some((run: any) => run.id === runId), 'discovery run should appear in history');

    const failedRunId = 'discovery-history-failed-run';
    assert(db.createDiscoveryRun(failedRunId, { country: 'India', city: 'Mysuru', categories: ['law firms'] }), 'failed discovery run should be created');
    assert(db.updateDiscoveryRun(failedRunId, 'failed', undefined, 'n8n webhook unavailable'), 'failed discovery run should be recorded');
    const failedRun = db.getDiscoveryRun(failedRunId) as any;
    assert(failedRun?.status === 'failed' && failedRun.error === 'n8n webhook unavailable', 'failure status and safe reason should persist');

    assert(!db.recordContactCheck({
      leadId: evidenceLead.id, channel: 'email', contactValue: 'wrong@example.test', status: 'verified',
      method: 'email_challenge', evidenceUrl: 'https://evidence.example/verify', checkedBy: 'test-reviewer'
    }), 'verification must be tied to the current exact CRM contact value');
    assert(!db.recordContactCheck({
      leadId: evidenceLead.id, channel: 'email', contactValue: 'hello@evidence.example', status: 'verified',
      method: 'email_challenge', checkedBy: 'test-reviewer'
    }), 'verified status must require an evidence URL');
    assert(!db.recordPermissionEvent({
      leadId: evidenceLead.id, channel: 'email', eventType: 'consent_granted',
      purpose: 'Requested website proposal', recordedBy: 'test-reviewer'
    }), 'consent grants must require a supporting evidence URL');
    assert(db.recordContactCheck({
      leadId: evidenceLead.id, channel: 'email', contactValue: 'hello@evidence.example', status: 'verified',
      method: 'email_challenge', evidenceUrl: 'https://evidence.example/verify?token=fixture-secret',
      checkedBy: 'test-reviewer'
    }), 'valid contact verification audit event should be recorded');
    assert(db.recordPermissionEvent({
      leadId: evidenceLead.id, channel: 'email', eventType: 'consent_granted',
      purpose: 'Requested website proposal', evidenceUrl: 'https://evidence.example/consent',
      recordedBy: 'test-reviewer'
    }), 'consent grant with evidence should be recorded');
    assert(db.recordPermissionEvent({
      leadId: evidenceLead.id, channel: 'email', eventType: 'opt_out',
      purpose: 'Recipient opted out', recordedBy: 'test-reviewer'
    }), 'opt-out event should be recorded even without a proof URL');
    const controls = db.getLeadContactControls(evidenceLead.id) as any;
    assert(controls.checks.length === 1 && controls.checks[0].status === 'verified', 'contact check audit history should be readable');
    assert(!JSON.stringify(controls).includes('fixture-secret'), 'verification evidence URLs must redact credential-like query parameters');
    assert(controls.permissionEvents.length === 2, 'consent and opt-out events must both be retained');
    assert(controls.permissionEvents.some((event: any) => event.eventType === 'opt_out'), 'opt-out event must remain visible');
    assert(controls.outreachEnabled === false, 'recorded checks and consent must not enable outreach automatically');
    assert((controls.checks[0] as any).currentlyApplies === true, 'verification should apply only while the checked contact value remains current');

    const policyLead = db.addLead({
      name: 'Policy Test Agency', category: 'agency', source: 'manual',
      email: 'owner@policy.example',
    });
    assert(db.recordContactCheck({
      leadId: policyLead.id, channel: 'email', contactValue: 'owner@policy.example', status: 'verified',
      method: 'email_challenge', evidenceUrl: 'https://policy.example/verify', checkedBy: 'reviewer',
    }), 'policy fixture contact should be verifiable');
    assert(db.recordPermissionEvent({
      leadId: policyLead.id, channel: 'email', eventType: 'consent_granted',
      purpose: 'requested_proposal', evidenceUrl: 'https://policy.example/consent', recordedBy: 'reviewer',
      occurredAt: '2026-12-23T10:00:00.000Z',
    }), 'policy fixture consent should be recorded');
    const approvedLookingDecision = db.evaluateOutreachEligibility({
      leadId: policyLead.id, channel: 'email', purpose: 'requested_proposal',
      evaluatedAt: '2026-12-23T11:00:00.000Z',
    }) as any;
    assert(approvedLookingDecision.eligible === false, 'policy must remain default-deny even with a current verified contact and matching consent');
    assert(approvedLookingDecision.reasons.includes('outbound_communication_globally_disabled'), 'global outbound hard stop must be explicit');
    assert(approvedLookingDecision.auditRecorded === true, 'every policy evaluation should be recorded');

    assert(db.recordPermissionEvent({
      leadId: policyLead.id, channel: 'email', eventType: 'opt_out',
      purpose: 'Recipient requested no further contact', recordedBy: 'recipient',
      occurredAt: '2026-12-23T11:30:00.000Z',
    }), 'policy fixture opt-out should be recorded with its own event description');
    const suppressedDecision = db.evaluateOutreachEligibility({
      leadId: policyLead.id, channel: 'email', purpose: 'requested_proposal',
      evaluatedAt: '2026-12-23T12:00:00.000Z',
    }) as any;
    assert(suppressedDecision.eligible === false && suppressedDecision.reasons.includes('permanent_suppression:opt_out'),
      'opted-out contact must remain permanently suppressed even after an earlier consent grant');
    assert(!db.recordPermissionEvent({
      leadId: policyLead.id, channel: 'email', eventType: 'consent_granted',
      purpose: 'requested_proposal', evidenceUrl: 'https://policy.example/consent-again', recordedBy: 'reviewer',
      occurredAt: '2026-12-23T12:30:00.000Z',
    }) || (db.evaluateOutreachEligibility({
      leadId: policyLead.id, channel: 'email', purpose: 'requested_proposal',
      evaluatedAt: '2026-12-23T13:00:00.000Z',
    }) as any).reasons.includes('permanent_suppression:opt_out'),
      'later generic consent must never clear a permanent opt-out suppression');
    const policyControls = db.getLeadContactControls(policyLead.id) as any;
    assert(policyControls.policyAudit.length >= 2, 'policy decisions should appear in CRM audit history');

    const withdrawalLead = db.addLead({
      name: 'Withdrawal Test Studio', category: 'agency', source: 'manual',
      email: 'contact@withdrawal.example',
    });
    assert(db.recordContactCheck({
      leadId: withdrawalLead.id, channel: 'email', contactValue: 'contact@withdrawal.example',
      status: 'verified', method: 'email_challenge', evidenceUrl: 'https://withdrawal.example/verify',
      checkedBy: 'reviewer',
    }), 'withdrawal fixture contact should be verified');
    assert(db.recordPermissionEvent({
      leadId: withdrawalLead.id, channel: 'email', eventType: 'consent_granted',
      purpose: 'requested_proposal', evidenceUrl: 'https://withdrawal.example/consent',
      recordedBy: 'reviewer', occurredAt: '2026-12-23T10:00:00.000Z',
    }), 'withdrawal fixture grant should be recorded');
    assert(db.recordPermissionEvent({
      leadId: withdrawalLead.id, channel: 'email', eventType: 'consent_withdrawn',
      purpose: 'requested_proposal', recordedBy: 'recipient',
      occurredAt: '2026-12-23T10:30:00.000Z',
    }), 'withdrawal fixture withdrawal should be recorded');
    const withdrawnDecision = db.evaluateOutreachEligibility({
      leadId: withdrawalLead.id, channel: 'email', purpose: 'requested_proposal',
      evaluatedAt: '2026-12-23T11:00:00.000Z',
    }) as any;
    assert(withdrawnDecision.reasons.includes('consent_withdrawn'),
      'consent withdrawn after the latest grant must block that purpose');

    assert(db.recordContactCheck({
      leadId: policyLead.id, channel: 'email', contactValue: 'owner@policy.example', status: 'rejected',
      method: 'manual_review', checkedBy: 'reviewer',
    }), 'later negative contact check should be retained');
    assert(db.recordContactCheck({
      leadId: policyLead.id, channel: 'email', contactValue: 'owner@policy.example', status: 'verified',
      method: 'manual_review', evidenceUrl: 'https://policy.example/future-check',
      checkedBy: 'reviewer', checkedAt: '2026-12-24T10:00:00.000Z',
    }), 'future-dated verification fixture should be retained as a historical event');
    const beforeFutureCheck = db.evaluateOutreachEligibility({
      leadId: policyLead.id, channel: 'email', purpose: 'requested_proposal',
      evaluatedAt: '2026-12-23T23:59:00.000Z',
    }) as any;
    assert(beforeFutureCheck.reasons.includes('current_contact_not_verified_or_verification_expired'),
      'a future-dated verification must not apply before its recorded check time');
    let auditAppendOnlyProtected = false;
    try { (db as any).db.prepare('DELETE FROM outreach_policy_audit WHERE lead_id = ?').run(policyLead.id); }
    catch { auditAppendOnlyProtected = true; }
    assert(auditAppendOnlyProtected, 'outreach policy audit must reject destructive deletion');
    const afterRejectedCheck = db.getLeadContactControls(policyLead.id) as any;
    assert(afterRejectedCheck.checks.some((check: any) => check.status === 'verified' && check.currentlyApplies === false),
      'an older verified check must stop applying after a later rejection for the same contact value');
    assert(db.updateLead(evidenceLead.id, { email: 'new-contact@evidence.example' }), 'contact candidate should be updateable');
    const afterContactChange = db.getLeadContactControls(evidenceLead.id) as any;
    assert(afterContactChange.checks[0].currentlyApplies === false, 'a verification must stop applying when the contact value changes');
    let appendOnlyProtected = false;
    try { (db as any).db.prepare('DELETE FROM lead_permission_events WHERE lead_id = ?').run(evidenceLead.id); }
    catch { appendOnlyProtected = true; }
    assert(appendOnlyProtected, 'permission history must reject destructive deletion');

    const legacyFile = path.join(os.tmpdir(), `ai-growth-os-legacy-${Date.now()}-${Math.random().toString(16).slice(2)}.db`);
    const legacySetup = new LeadDatabase(legacyFile);
    (legacySetup as any).db.prepare(`
      INSERT INTO leads (id, name, email, phone, website, address, latitude, longitude, category,
        description, source, metadata, created_at, updated_at, deleted_at)
      VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, NULL, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL)
    `).run(
      'legacy-evidence-lead', 'Legacy Dental', 'legacy@example.com', null,
      'https://legacy.example', '1 Legacy Road', 'dentist', 'geoapify',
      JSON.stringify({ consentStatus: 'verified', discoverySources: [{ provider: 'geoapify', sourceUrl: 'https://directory.example/legacy' }] })
    );
    legacySetup.close();
    const migrated = new LeadDatabase(legacyFile);
    try {
      const legacyEvidence = migrated.getLeadFieldEvidence('legacy-evidence-lead');
      assert(legacyEvidence.length === 3, 'legacy website, email and address candidates should be backfilled from existing CRM values');
      assert(legacyEvidence.every((item: any) => item.verificationStatus === 'discovered'), 'legacy backfill must not upgrade values to verified');
      assert(legacyEvidence.every((item: any) => item.evidenceScope === 'record_level'), 'legacy source URL must be labelled record-level');
      assert(legacyEvidence.every((item: any) => item.sourceUrl === 'https://directory.example/legacy'), 'legacy discovery source URL should be retained');
      const migratedLead = migrated.getLeadById('legacy-evidence-lead');
      assert(migratedLead?.metadata.consentStatus === 'not_recorded', 'legacy self-asserted consent metadata must be reset during migration');
    } finally {
      migrated.close();
      clean(legacyFile);
    }

    console.log('Lead CRM deduplication, evidence and discovery history tests passed.');
  } finally {
    db.close();
    clean(file);
  }
}

if (require.main === module) runTests();
export { runTests };
