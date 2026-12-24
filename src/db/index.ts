import { Lead, LeadInput, LeadDbRow, LeadModel } from '../models/Lead';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export class LeadDatabase {
  private db: any;

  constructor(dbPath: string = 'data/leads.db') {
    // A clean checkout may not contain the ignored runtime data directory.
    // Create the parent directory before SQLite opens a file-backed database.
    // Preserve SQLite's special in-memory mode without creating a literal folder.
    if (dbPath !== ':memory:' && !dbPath.startsWith('file:')) {
      mkdirSync(dirname(resolve(dbPath)), { recursive: true });
    }
    this.db = require('better-sqlite3')(dbPath);
    this.initialize();
  }

  private initialize(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS leads (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT,
        phone TEXT,
        website TEXT,
        address TEXT,
        latitude REAL,
        longitude REAL,
        category TEXT NOT NULL,
        description TEXT,
        source TEXT NOT NULL,
        metadata TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
        deleted_at TEXT
      );

      CREATE VIRTUAL TABLE IF NOT EXISTS leads_fts USING fts5(
        name, address, description, lead_id
      );

      CREATE TABLE IF NOT EXISTS lead_field_evidence (
        id TEXT PRIMARY KEY,
        lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
        field_name TEXT NOT NULL CHECK (field_name IN ('website', 'email', 'phone', 'address', 'latitude', 'longitude', 'social_profile')),
        field_value TEXT NOT NULL,
        provider TEXT NOT NULL,
        source_url TEXT,
        evidence_scope TEXT NOT NULL CHECK (evidence_scope IN ('field_level', 'record_level', 'unattributed')),
        verification_status TEXT NOT NULL DEFAULT 'discovered' CHECK (verification_status IN ('discovered', 'candidate', 'verified', 'rejected', 'stale')),
        observed_at TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_lead_field_evidence_lead ON lead_field_evidence(lead_id, field_name, observed_at DESC);

      CREATE TABLE IF NOT EXISTS lead_contact_checks (
        id TEXT PRIMARY KEY,
        lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
        channel TEXT NOT NULL CHECK (channel IN ('email', 'phone')),
        contact_value TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('candidate', 'verified', 'rejected', 'stale')),
        method TEXT NOT NULL CHECK (method IN ('business_website_confirmation', 'email_challenge', 'phone_otp', 'manual_review', 'other')),
        evidence_url TEXT,
        checked_by TEXT NOT NULL,
        checked_at TEXT NOT NULL,
        expires_at TEXT,
        notes TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_lead_contact_checks_latest ON lead_contact_checks(lead_id, channel, checked_at DESC);
      CREATE TRIGGER IF NOT EXISTS lead_contact_checks_no_update
        BEFORE UPDATE ON lead_contact_checks BEGIN SELECT RAISE(ABORT, 'contact check history is append-only'); END;
      CREATE TRIGGER IF NOT EXISTS lead_contact_checks_no_delete
        BEFORE DELETE ON lead_contact_checks BEGIN SELECT RAISE(ABORT, 'contact check history is append-only'); END;

      CREATE TABLE IF NOT EXISTS lead_permission_events (
        id TEXT PRIMARY KEY,
        lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
        channel TEXT NOT NULL CHECK (channel IN ('email', 'phone', 'whatsapp', 'social', 'all')),
        event_type TEXT NOT NULL CHECK (event_type IN ('consent_granted', 'consent_withdrawn', 'opt_out', 'complaint', 'do_not_contact')),
        purpose TEXT NOT NULL,
        evidence_url TEXT,
        recorded_by TEXT NOT NULL,
        occurred_at TEXT NOT NULL,
        notes TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_lead_permission_events_latest ON lead_permission_events(lead_id, channel, occurred_at DESC);
      CREATE TRIGGER IF NOT EXISTS lead_permission_events_no_update
        BEFORE UPDATE ON lead_permission_events BEGIN SELECT RAISE(ABORT, 'permission history is append-only'); END;
      CREATE TRIGGER IF NOT EXISTS lead_permission_events_no_delete
        BEFORE DELETE ON lead_permission_events BEGIN SELECT RAISE(ABORT, 'permission history is append-only'); END;

      CREATE TABLE IF NOT EXISTS outreach_policy_audit (
        id TEXT PRIMARY KEY,
        lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
        channel TEXT NOT NULL CHECK (channel IN ('email', 'phone', 'whatsapp', 'social')),
        purpose TEXT NOT NULL,
        eligible INTEGER NOT NULL DEFAULT 0 CHECK (eligible = 0),
        reasons_json TEXT NOT NULL,
        evaluated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_outreach_policy_audit_lead ON outreach_policy_audit(lead_id, evaluated_at DESC);
      CREATE TRIGGER IF NOT EXISTS outreach_policy_audit_no_update
        BEFORE UPDATE ON outreach_policy_audit BEGIN SELECT RAISE(ABORT, 'outreach policy audit is append-only'); END;
      CREATE TRIGGER IF NOT EXISTS outreach_policy_audit_no_delete
        BEFORE DELETE ON outreach_policy_audit BEGIN SELECT RAISE(ABORT, 'outreach policy audit is append-only'); END;

      CREATE TABLE IF NOT EXISTS research_tasks (
        id TEXT PRIMARY KEY,
        query TEXT NOT NULL,
        location TEXT NOT NULL,
        category TEXT,
        max_leads INTEGER DEFAULT 50,
        status TEXT DEFAULT 'pending',
        results_json TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        completed_at TEXT
      );


      CREATE TABLE IF NOT EXISTS discovery_runs (
        id TEXT PRIMARY KEY,
        request_json TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('processing', 'completed', 'failed')),
        report_json TEXT,
        error_message TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        completed_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_discovery_runs_created_at ON discovery_runs(created_at DESC);

      CREATE TABLE IF NOT EXISTS provider_quotas (
        provider TEXT PRIMARY KEY,
        daily_limit INTEGER NOT NULL,
        used_today INTEGER DEFAULT 0,
        last_reset TEXT
      );

      CREATE TABLE IF NOT EXISTS provider_usage (
        provider TEXT NOT NULL,
        endpoint TEXT NOT NULL,
        count INTEGER DEFAULT 1,
        date TEXT NOT NULL,
        PRIMARY KEY (provider, endpoint, date)
      );

      -- Legacy quota table is not authoritative. Keep it disabled so no
      -- provider can be treated as approved from stale hard-coded limits.
      INSERT OR IGNORE INTO provider_quotas (provider, daily_limit) VALUES
        ('google_places', 0),
        ('geoapify', 0),
        ('openstreetmap', 0),
        ('bright_data_serp', 0),
        ('langsearch', 0),
        ('bright_data_scraper', 0),
        ('locationiq', 0);
      UPDATE provider_quotas SET daily_limit = 0;

      CREATE TABLE IF NOT EXISTS quota_reservations (
        id TEXT PRIMARY KEY,
        model_name TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );

      -- Provider-neutral gateway policy is persistent and default-deny. No
      -- rows are seeded; all verification flags and quota limits default closed.
      CREATE TABLE IF NOT EXISTS ai_model_approvals (
        provider TEXT NOT NULL CHECK (provider IN ('freellmapi', 'openrouter', 'google-ai-studio')),
        model TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
        zero_cost_verified INTEGER NOT NULL DEFAULT 0 CHECK (zero_cost_verified IN (0, 1)),
        account_quota_verified INTEGER NOT NULL DEFAULT 0 CHECK (account_quota_verified IN (0, 1)),
        billing_hard_stop_verified INTEGER NOT NULL DEFAULT 0 CHECK (billing_hard_stop_verified IN (0, 1)),
        commercial_use_verified INTEGER NOT NULL DEFAULT 0 CHECK (commercial_use_verified IN (0, 1)),
        daily_limit INTEGER NOT NULL DEFAULT 0 CHECK (daily_limit >= 0),
        requests_per_minute INTEGER NOT NULL DEFAULT 0 CHECK (requests_per_minute >= 0),
        evidence_json TEXT NOT NULL DEFAULT '{}',
        approved_by TEXT,
        approved_at TEXT,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (provider, model)
      );

      CREATE TABLE IF NOT EXISTS ai_quota_reservations (
        id TEXT PRIMARY KEY,
        provider TEXT NOT NULL CHECK (provider IN ('freellmapi', 'openrouter', 'google-ai-studio')),
        model TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_ai_quota_provider_model_time
        ON ai_quota_reservations(provider, model, timestamp);

      CREATE TABLE IF NOT EXISTS openrouter_models (
        model_id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        display_name TEXT NOT NULL,
        is_free INTEGER DEFAULT 0,
        daily_limit INTEGER NOT NULL DEFAULT 50,
        rate_limit_per_minute INTEGER NOT NULL DEFAULT 20,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );

      -- Model catalogue entries are informational only. No model is approved by
      -- its name or a :free suffix. Existing records are forcibly disabled until
      -- a separately reviewed zero-cost verification process approves exact IDs.
      INSERT OR IGNORE INTO openrouter_models (model_id, provider, display_name, is_free, daily_limit, rate_limit_per_minute) VALUES
        ('qwen/qwen3.8-27b:free', 'Qwen', 'Qwen (UNVERIFIED - DISABLED)', 0, 0, 0),
        ('google/gemma-4-31b-it:free', 'Google', 'Gemma (UNVERIFIED - DISABLED)', 0, 0, 0);

      UPDATE openrouter_models
      SET is_free = 0, daily_limit = 0, rate_limit_per_minute = 0,
          display_name = 'UNVERIFIED - DISABLED';

      CREATE INDEX IF NOT EXISTS idx_leads_category ON leads(category);
      CREATE INDEX IF NOT EXISTS idx_leads_source ON leads(source);
      CREATE INDEX IF NOT EXISTS idx_leads_location ON leads(latitude, longitude);

      CREATE INDEX IF NOT EXISTS idx_quota_reservations_timestamp ON quota_reservations(timestamp);
      CREATE INDEX IF NOT EXISTS idx_quota_reservations_model ON quota_reservations(model_name);
    `);

    // Migrate pre-existing CRM records too: historical metadata may contain
    // caller-supplied outreach flags from before the persistence guard existed.
    const legacyLeads = this.db.prepare('SELECT id, metadata FROM leads').all();
    const updateLeadMetadata = this.db.prepare('UPDATE leads SET metadata = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?');
    const migrateOutreachDefaults = this.db.transaction(() => {
      for (const row of legacyLeads) {
        let metadata: Record<string, unknown> = {};
        try {
          const parsed = row.metadata ? JSON.parse(row.metadata) : {};
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) metadata = parsed;
        } catch {
          metadata = { legacyMetadataParseError: true };
        }
        const reason = 'Contact ownership, deliverability and permission have not been verified by an approved workflow.';
        if (
          metadata.automationEligible === false &&
          metadata.outreachEligibility === 'blocked' &&
          metadata.outreachEligibilityReason === reason &&
          metadata.consentStatus === 'not_recorded'
        ) continue;
        metadata.consentStatus = 'not_recorded';
        metadata.automationEligible = false;
        metadata.outreachEligibility = 'blocked';
        metadata.outreachEligibilityReason = reason;
        updateLeadMetadata.run(JSON.stringify(metadata), row.id);
      }
    });
    migrateOutreachDefaults();
    // Backfill legacy leads only from their existing record-level source metadata.
    // This never upgrades old contact values to verified status.
    this.backfillLegacyLeadEvidence();
  }

  addLead(input: LeadInput): Lead {
    // A discovered/public contact candidate is not permission to contact. Keep
    // outreach disabled at the persistence boundary until a dedicated,
    // auditable consent/ownership verification flow exists.
    const initialMetadata = input.metadata ?? {};
    const initialProvider = String(initialMetadata.providerSource ?? input.source ?? 'manual').toLowerCase();
    const initialProviderId = initialMetadata.providerRecordId ?? initialMetadata.placeId ??
      initialMetadata.place_id ?? initialMetadata.osm_id ?? initialMetadata.feature_id ?? null;
    const initialSourceUrl = typeof initialMetadata.sourceUrl === 'string' ? initialMetadata.sourceUrl :
      (typeof initialMetadata.sourceEvidence === 'string' ? initialMetadata.sourceEvidence : null);
    const safeInput: LeadInput = {
      ...input,
      metadata: {
        ...initialMetadata,
        discoverySources: Array.isArray(initialMetadata.discoverySources) ? initialMetadata.discoverySources : [{
          provider: initialProvider,
          providerRecordId: initialProviderId === null ? null : String(initialProviderId),
          sourceUrl: initialSourceUrl,
          observedAt: new Date().toISOString(),
        }],
        consentStatus: 'not_recorded',
        automationEligible: false,
        outreachEligibility: 'blocked',
        outreachEligibilityReason: 'Contact ownership, deliverability and permission have not been verified by an approved workflow.',
      },
    };
    const dbRow = LeadModel.toDbRow(safeInput);

    // Conservatively merge repeat discoveries into the shared CRM. Matching is
    // based on a provider-native identifier, exact normalized name+address, or
    // exact normalized name+coordinates. Name-only matching is never allowed.
    const incomingMetadata = JSON.parse(String(dbRow.metadata)) as Record<string, unknown>;
    const incomingProvider = String(incomingMetadata.providerSource ?? dbRow.source).toLowerCase();
    const incomingProviderId = incomingMetadata.providerRecordId ?? incomingMetadata.placeId ??
      incomingMetadata.place_id ?? incomingMetadata.osm_id ?? incomingMetadata.feature_id;
    const normalizeIdentity = (value: unknown): string =>
      String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const incomingName = normalizeIdentity(dbRow.name);
    const incomingAddress = normalizeIdentity(dbRow.address);
    // Search by exact name for conservative cross-provider identity matching,
    // and independently by provider-native ID so a provider changing a display
    // name does not create a second CRM record. Metadata matches are only
    // candidates: the provider name and ID are compared again below.
    const providerIdKeys = ['providerRecordId', 'placeId', 'place_id', 'osm_id', 'feature_id'];
    const candidateParams: string[] = [dbRow.name];
    const providerIdClauses: string[] = [];
    if (incomingProviderId !== undefined && incomingProviderId !== null) {
      const id = String(incomingProviderId).replace(/!/g, '!!').replace(/%/g, '!%').replace(/_/g, '!_');
      for (const key of providerIdKeys) {
        providerIdClauses.push('(metadata LIKE ? ESCAPE \'!\' OR metadata LIKE ? ESCAPE \'!\')');
        candidateParams.push('%"' + key + '":"' + id + '"%');
        candidateParams.push('%"' + key + '":' + id + '%');
      }
    }
    const candidateSql = providerIdClauses.length
      ? `SELECT * FROM leads WHERE deleted_at IS NULL AND (LOWER(name) = LOWER(?) OR ${providerIdClauses.join(' OR ')})`
      : 'SELECT * FROM leads WHERE deleted_at IS NULL AND LOWER(name) = LOWER(?)';
    const candidateRows = this.db.prepare(candidateSql).all(...candidateParams);

    let duplicate: LeadDbRow | undefined;
    for (const candidate of candidateRows as LeadDbRow[]) {
      let existingMetadata: Record<string, unknown> = {};
      try {
        const parsed = candidate.metadata ? JSON.parse(String(candidate.metadata)) : {};
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) existingMetadata = parsed;
      } catch {
        existingMetadata = {};
      }
      const existingProvider = String(existingMetadata.providerSource ?? candidate.source).toLowerCase();
      const existingProviderId = existingMetadata.providerRecordId ?? existingMetadata.placeId ??
        existingMetadata.place_id ?? existingMetadata.osm_id ?? existingMetadata.feature_id;
      const sameProviderRecord = incomingProviderId !== undefined && incomingProviderId !== null &&
        existingProviderId !== undefined && existingProviderId !== null &&
        incomingProvider === existingProvider && String(incomingProviderId) === String(existingProviderId);
      const sameNameAddress = Boolean(incomingAddress) &&
        incomingName === normalizeIdentity(candidate.name) &&
        incomingAddress === normalizeIdentity(candidate.address);
      const sameNameCoordinates = !incomingAddress &&
        incomingName === normalizeIdentity(candidate.name) &&
        typeof dbRow.latitude === 'number' && typeof dbRow.longitude === 'number' &&
        typeof candidate.latitude === 'number' && typeof candidate.longitude === 'number' &&
        dbRow.latitude.toFixed(5) === candidate.latitude.toFixed(5) &&
        dbRow.longitude.toFixed(5) === candidate.longitude.toFixed(5);
      if (sameProviderRecord || sameNameAddress || sameNameCoordinates) {
        duplicate = candidate;
        break;
      }
    }

    if (duplicate) {
      let existingMetadata: Record<string, unknown> = {};
      try {
        const parsed = duplicate.metadata ? JSON.parse(String(duplicate.metadata)) : {};
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) existingMetadata = parsed;
      } catch {
        existingMetadata = {};
      }
      const discoverySources = Array.isArray(existingMetadata.discoverySources)
        ? existingMetadata.discoverySources.filter(item => item && typeof item === 'object').slice(0, 49)
        : [{
            provider: String(existingMetadata.providerSource ?? duplicate.source).toLowerCase(),
            providerRecordId: (existingMetadata.providerRecordId ?? existingMetadata.placeId ??
              existingMetadata.place_id ?? existingMetadata.osm_id ?? existingMetadata.feature_id ?? null) === null
              ? null
              : String(existingMetadata.providerRecordId ?? existingMetadata.placeId ??
                existingMetadata.place_id ?? existingMetadata.osm_id ?? existingMetadata.feature_id),
            sourceUrl: typeof existingMetadata.sourceUrl === 'string' ? existingMetadata.sourceUrl :
              (typeof existingMetadata.sourceEvidence === 'string' ? existingMetadata.sourceEvidence : null),
            observedAt: duplicate.created_at,
          }];
      const sourceRecord = {
        provider: incomingProvider,
        providerRecordId: incomingProviderId === undefined ? null : String(incomingProviderId),
        sourceUrl: typeof incomingMetadata.sourceUrl === 'string' ? incomingMetadata.sourceUrl :
          (typeof incomingMetadata.sourceEvidence === 'string' ? incomingMetadata.sourceEvidence : null),
        observedAt: new Date().toISOString(),
      };
      const sourceKey = sourceRecord.provider + '|' + String(sourceRecord.providerRecordId ?? '') + '|' + String(sourceRecord.sourceUrl ?? '');
      const alreadyRecorded = discoverySources.some(item => {
        const value = item as Record<string, unknown>;
        return String(value.provider ?? '') + '|' + String(value.providerRecordId ?? '') + '|' + String(value.sourceUrl ?? '') === sourceKey;
      });
      if (!alreadyRecorded) discoverySources.push(sourceRecord);
      const incomingResearchProvenance = incomingMetadata.researchProvenance;
      const mergedMetadata = {
        ...existingMetadata,
        discoverySources,
        ...(incomingResearchProvenance && typeof incomingResearchProvenance === 'object' &&
            !Array.isArray(incomingResearchProvenance)
          ? { researchProvenance: incomingResearchProvenance }
          : {}),
      };
      const updates: Record<string, unknown> = { metadata: mergedMetadata };
      for (const field of ['email', 'phone', 'website', 'address', 'latitude', 'longitude', 'description'] as const) {
        const existingValue = duplicate[field];
        const incomingValue = dbRow[field];
        if ((existingValue === null || existingValue === undefined || existingValue === '') &&
            incomingValue !== null && incomingValue !== undefined && incomingValue !== '') {
          updates[field] = incomingValue;
        }
      }
      if (!this.updateLead(duplicate.id, updates)) {
        throw new Error('Failed to merge repeat discovery into the existing CRM lead');
      }
      this.recordLeadFieldEvidence(duplicate.id, dbRow, incomingMetadata, incomingProvider);
      const merged = this.getLeadById(duplicate.id);
      if (!merged) throw new Error('Merged CRM lead could not be read back');
      return merged;
    }

    const stmt = this.db.prepare(`
      INSERT INTO leads (id, name, email, phone, website, address, latitude, longitude, category, description, source, metadata, created_at, updated_at, deleted_at)
      VALUES (@id, @name, @email, @phone, @website, @address, @latitude, @longitude, @category, @description, @source, @metadata, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL)
    `);

    try {
      const info = stmt.run(dbRow);

      if (info.changes > 0) {
        const ftsStmt = this.db.prepare(`
          INSERT INTO leads_fts(name, address, description, lead_id)
          VALUES (?, ?, ?, ?)
        `);
        ftsStmt.run(dbRow.name, dbRow.address ?? '', dbRow.description ?? '', dbRow.id);
        this.recordLeadFieldEvidence(dbRow.id, dbRow, incomingMetadata, incomingProvider);
        return LeadModel.fromDbRow(dbRow as LeadDbRow);
      }
      throw new Error('Failed to insert lead');
    } catch (e) {
      console.error('Error adding lead:', e);
      throw e;
    }
  }

  getAllLeads(limit: number = 50, offset: number = 0): Lead[] {
    const safeLimit = Math.min(500, Math.max(1, Math.floor(limit) || 50));
    const safeOffset = Math.max(0, Math.floor(offset) || 0);
    const stmt = this.db.prepare(`
      SELECT * FROM leads
      WHERE deleted_at IS NULL
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `);
    return stmt.all(safeLimit, safeOffset).map((row: LeadDbRow) => LeadModel.fromDbRow(row));
  }

  getLeadStats(): {
    total: number;
    withWebsite: number;
    withEmailCandidate: number;
    withPhoneCandidate: number;
    qualified: number;
    needsReview: number;
    new: number;
  } {
    const rows = this.db.prepare('SELECT website, email, phone, metadata FROM leads WHERE deleted_at IS NULL').all();
    const stats = { total: rows.length, withWebsite: 0, withEmailCandidate: 0, withPhoneCandidate: 0, qualified: 0, needsReview: 0, new: 0 };
    for (const row of rows) {
      if (row.website) stats.withWebsite++;
      if (row.email) stats.withEmailCandidate++;
      if (row.phone) stats.withPhoneCandidate++;
      let metadata: any = {};
      try { metadata = row.metadata ? JSON.parse(row.metadata) : {}; } catch { metadata = {}; }
      const status = String(metadata.crmStatus || metadata.lifecycleStage || 'new').toLowerCase();
      if (status === 'qualified') stats.qualified++;
      else if (status === 'needs_review' || status === 'needs review') stats.needsReview++;
      else if (status === 'new') stats.new++;
    }
    return stats;
  }

  searchLeads(query: string, limit: number = 50, offset: number = 0): Lead[] {
    const searchStmt = this.db.prepare(`
      SELECT l.* FROM leads l
      WHERE l.id IN (
        SELECT lead_id FROM leads_fts
        WHERE leads_fts MATCH ?
      )
      AND l.deleted_at IS NULL
      ORDER BY l.created_at DESC
      LIMIT ? OFFSET ?
    `);

    const rows = searchStmt.all(query.replace(/'/g, "''"), limit, offset);
    return rows.map((row: LeadDbRow) => LeadModel.fromDbRow(row));
  }

  getLeadsByCategory(category: string, limit: number = 50): Lead[] {
    const stmt = this.db.prepare(`
      SELECT * FROM leads
      WHERE category = ? AND deleted_at IS NULL
      ORDER BY created_at DESC
      LIMIT ?
    `);
    const rows = stmt.all(category, limit);
    return rows.map((row: LeadDbRow) => LeadModel.fromDbRow(row));
  }

  getLeadById(id: string): Lead | undefined {
    const stmt = this.db.prepare('SELECT * FROM leads WHERE id = ? AND deleted_at IS NULL');
    const row = stmt.get(id);
    if (!row) return undefined;
    return LeadModel.fromDbRow(row as LeadDbRow);
  }

  private backfillLegacyLeadEvidence(): void {
    const rows = this.db.prepare('SELECT * FROM leads WHERE deleted_at IS NULL').all() as LeadDbRow[];
    for (const row of rows) {
      let metadata: Record<string, unknown> = {};
      try {
        const parsed = row.metadata ? JSON.parse(String(row.metadata)) : {};
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) metadata = parsed;
      } catch { metadata = {}; }
      const sources = Array.isArray(metadata.discoverySources) ? metadata.discoverySources : [];
      const latestSource = sources.length > 0 && sources[sources.length - 1] &&
        typeof sources[sources.length - 1] === 'object'
        ? sources[sources.length - 1] as Record<string, unknown>
        : {};
      if (typeof metadata.sourceUrl !== 'string' && typeof latestSource.sourceUrl === 'string') {
        metadata.sourceUrl = latestSource.sourceUrl;
      }
      const provider = String(metadata.providerSource ?? latestSource.provider ?? row.source ?? 'other');
      this.recordLeadFieldEvidence(row.id, row, metadata, provider);
    }
  }

  private recordLeadFieldEvidence(
    leadId: string,
    row: LeadDbRow,
    metadata: Record<string, unknown>,
    provider: string
  ): void {
    const fieldEvidence = metadata.fieldEvidence && typeof metadata.fieldEvidence === 'object' &&
      !Array.isArray(metadata.fieldEvidence)
      ? metadata.fieldEvidence as Record<string, unknown>
      : {};
    const recordSourceUrl = typeof metadata.sourceUrl === 'string' ? metadata.sourceUrl :
      (typeof metadata.sourceEvidence === 'string' ? metadata.sourceEvidence : null);
    const safeProvider = String(provider || 'other').slice(0, 120);
    const now = new Date().toISOString();
    const fields: Array<{ name: string; value: unknown }> = [
      { name: 'website', value: row.website },
      { name: 'email', value: row.email },
      { name: 'phone', value: row.phone },
      { name: 'address', value: row.address },
      { name: 'latitude', value: row.latitude },
      { name: 'longitude', value: row.longitude },
    ];
    const socials = Array.isArray(metadata.socialProfiles)
      ? metadata.socialProfiles.filter(value => typeof value === 'string')
      : [];
    for (const value of socials) fields.push({ name: 'social_profile', value });

    const insert = this.db.prepare(`
      INSERT INTO lead_field_evidence
        (id, lead_id, field_name, field_value, provider, source_url, evidence_scope, verification_status, observed_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, 'discovered', ?
      WHERE NOT EXISTS (
        SELECT 1 FROM lead_field_evidence
        WHERE lead_id = ? AND field_name = ? AND field_value = ? AND provider = ?
          AND IFNULL(source_url, '') = IFNULL(?, '')
      )
    `);
    for (const field of fields) {
      if (field.value === null || field.value === undefined || String(field.value).trim() === '') continue;
      const value = String(field.value).slice(0, 2048);
      const supplied = fieldEvidence[field.name];
      const suppliedRecord = supplied && typeof supplied === 'object' && !Array.isArray(supplied)
        ? supplied as Record<string, unknown>
        : {};
      const specificUrl = typeof suppliedRecord.sourceUrl === 'string' ? suppliedRecord.sourceUrl : null;
      const candidateUrl = specificUrl || recordSourceUrl;
      let safeUrl: string | null = null;
      if (candidateUrl) {
        try {
          const parsed = new URL(candidateUrl);
          if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            // Evidence URLs are persisted. Strip user-info and common credential
            // parameters so a source link cannot accidentally become a secret store.
            parsed.username = '';
            parsed.password = '';
            for (const key of Array.from(parsed.searchParams.keys())) {
              if (/(api.?key|token|access.?token|authorization|secret|password|signature)/i.test(key)) {
                parsed.searchParams.delete(key);
              }
            }
            parsed.hash = '';
            safeUrl = parsed.href.slice(0, 2048);
          }
        } catch { safeUrl = null; }
      }
      const scope = specificUrl && safeUrl ? 'field_level' : safeUrl ? 'record_level' : 'unattributed';
      insert.run(
        require('crypto').randomUUID(), leadId, field.name, value, safeProvider,
        safeUrl, scope, now, leadId, field.name, value, safeProvider, safeUrl
      );
    }
  }

  getLeadFieldEvidence(leadId: string, limit = 200): Array<Record<string, unknown>> {
    const safeLimit = Math.max(1, Math.min(500, Math.floor(limit) || 200));
    return this.db.prepare(`
      SELECT id, lead_id AS leadId, field_name AS fieldName, field_value AS fieldValue,
        provider, source_url AS sourceUrl, evidence_scope AS evidenceScope,
        verification_status AS verificationStatus, observed_at AS observedAt
      FROM lead_field_evidence
      WHERE lead_id = ?
      ORDER BY observed_at DESC, rowid DESC
      LIMIT ?
    `).all(leadId, safeLimit);
  }

  recordContactCheck(input: {
    leadId: string; channel: 'email' | 'phone'; contactValue: string;
    status: 'candidate' | 'verified' | 'rejected' | 'stale';
    method: 'business_website_confirmation' | 'email_challenge' | 'phone_otp' | 'manual_review' | 'other';
    evidenceUrl?: string; checkedBy: string; checkedAt?: string; expiresAt?: string; notes?: string;
  }): boolean {
    if (!input || !['email', 'phone'].includes(input.channel) ||
        !['candidate', 'verified', 'rejected', 'stale'].includes(input.status) ||
        !['business_website_confirmation', 'email_challenge', 'phone_otp', 'manual_review', 'other'].includes(input.method) ||
        typeof input.checkedBy !== 'string' || !input.checkedBy.trim() || input.checkedBy.length > 120 ||
        typeof input.contactValue !== 'string' || !input.contactValue.trim() || input.contactValue.length > 320 ||
        (input.notes !== undefined && (typeof input.notes !== 'string' || input.notes.length > 1000))) return false;
    const lead = this.db.prepare('SELECT email, phone FROM leads WHERE id = ? AND deleted_at IS NULL').get(input.leadId);
    if (!lead || lead[input.channel] !== input.contactValue) return false;
    if (input.status === 'verified' && !['business_website_confirmation', 'email_challenge', 'phone_otp', 'manual_review'].includes(input.method)) return false;
    if (input.status === 'verified' && input.channel === 'email' && input.method === 'phone_otp') return false;
    if (input.status === 'verified' && input.channel === 'phone' && input.method === 'email_challenge') return false;
    const checkedAt = input.checkedAt ?? new Date().toISOString();
    if (!Number.isFinite(Date.parse(checkedAt))) return false;
    if (input.expiresAt && (!Number.isFinite(Date.parse(input.expiresAt)) || Date.parse(input.expiresAt) <= Date.parse(checkedAt))) return false;
    const evidenceUrl = this.sanitizeEvidenceUrl(input.evidenceUrl);
    if ((input.evidenceUrl && !evidenceUrl) || (input.status === 'verified' && !evidenceUrl)) return false;
    try {
      this.db.prepare(`
        INSERT INTO lead_contact_checks
          (id, lead_id, channel, contact_value, status, method, evidence_url, checked_by, checked_at, expires_at, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(require('crypto').randomUUID(), input.leadId, input.channel, input.contactValue, input.status,
        input.method, evidenceUrl, input.checkedBy.trim(), checkedAt, input.expiresAt ?? null, input.notes ?? null);
      return true;
    } catch { return false; }
  }

  recordPermissionEvent(input: {
    leadId: string; channel: 'email' | 'phone' | 'whatsapp' | 'social' | 'all';
    eventType: 'consent_granted' | 'consent_withdrawn' | 'opt_out' | 'complaint' | 'do_not_contact';
    purpose: string; evidenceUrl?: string; recordedBy: string; occurredAt?: string; notes?: string;
  }): boolean {
    if (!input || !['email', 'phone', 'whatsapp', 'social', 'all'].includes(input.channel) ||
        !['consent_granted', 'consent_withdrawn', 'opt_out', 'complaint', 'do_not_contact'].includes(input.eventType) ||
        typeof input.purpose !== 'string' || !input.purpose.trim() || input.purpose.length > 300 ||
        typeof input.recordedBy !== 'string' || !input.recordedBy.trim() || input.recordedBy.length > 120 ||
        (input.notes !== undefined && (typeof input.notes !== 'string' || input.notes.length > 1000))) return false;
    if (!this.getLeadById(input.leadId)) return false;
    const occurredAt = input.occurredAt ?? new Date().toISOString();
    if (!Number.isFinite(Date.parse(occurredAt))) return false;
    const evidenceUrl = this.sanitizeEvidenceUrl(input.evidenceUrl);
    if ((input.evidenceUrl && !evidenceUrl) || (input.eventType === 'consent_granted' && !evidenceUrl)) return false;
    try {
      this.db.prepare(`
        INSERT INTO lead_permission_events
          (id, lead_id, channel, event_type, purpose, evidence_url, recorded_by, occurred_at, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(require('crypto').randomUUID(), input.leadId, input.channel, input.eventType,
        input.purpose.trim(), evidenceUrl, input.recordedBy.trim(), occurredAt, input.notes ?? null);
      return true;
    } catch { return false; }
  }

  getLeadContactControls(leadId: string): Record<string, unknown> {
    const lead = this.db.prepare('SELECT email, phone FROM leads WHERE id = ? AND deleted_at IS NULL').get(leadId);
    const rawChecks = this.db.prepare(`
      SELECT id, channel, contact_value AS contactValue, status, method, evidence_url AS evidenceUrl,
        checked_by AS checkedBy, checked_at AS checkedAt, expires_at AS expiresAt, notes
      FROM lead_contact_checks WHERE lead_id = ? ORDER BY checked_at DESC, rowid DESC LIMIT 100
    `).all(leadId);
    const now = Date.now();
    const latestByContact = new Map<string, any>();
    for (const item of rawChecks) {
      const key = item.channel + '|' + item.contactValue;
      if (!latestByContact.has(key)) latestByContact.set(key, item);
    }
    const checks = rawChecks.map((item: any) => {
      const currentValueMatches = !!lead && lead[item.channel] === item.contactValue;
      const notExpired = !item.expiresAt || Date.parse(item.expiresAt) > now;
      const isLatestForValue = latestByContact.get(item.channel + '|' + item.contactValue)?.id === item.id;
      return { ...item, currentValueMatches, notExpired, isLatestForValue,
        currentlyApplies: item.status === 'verified' && currentValueMatches && notExpired &&
          Date.parse(item.checkedAt) <= now && isLatestForValue };
    });
    const permissions = this.db.prepare(`
      SELECT id, channel, event_type AS eventType, purpose, evidence_url AS evidenceUrl,
        recorded_by AS recordedBy, occurred_at AS occurredAt, notes
      FROM lead_permission_events WHERE lead_id = ? ORDER BY occurred_at DESC, rowid DESC LIMIT 200
    `).all(leadId);
    const policyAudit = this.db.prepare(`
      SELECT id, channel, purpose, eligible, reasons_json AS reasons, evaluated_at AS evaluatedAt
      FROM outreach_policy_audit WHERE lead_id = ? ORDER BY evaluated_at DESC, rowid DESC LIMIT 100
    `).all(leadId).map((row: any) => ({ ...row, eligible: row.eligible === 1, reasons: JSON.parse(row.reasons) }));
    return { checks, permissionEvents: permissions, policyAudit, outreachEnabled: false,
      note: 'Audit records do not authorize contact. Automated outreach remains globally disabled.' };
  }

  evaluateOutreachEligibility(input: {
    leadId: string; channel: 'email' | 'phone' | 'whatsapp' | 'social';
    purpose: string; evaluatedAt?: string;
  }): Record<string, unknown> {
    const reasons: string[] = [];
    const lead = input && typeof input.leadId === 'string'
      ? this.db.prepare('SELECT email, phone FROM leads WHERE id = ? AND deleted_at IS NULL').get(input.leadId)
      : undefined;
    if (!lead) return { eligible: false, reasons: ['lead_not_found'], auditRecorded: false };
    if (!['email', 'phone', 'whatsapp', 'social'].includes(input.channel) ||
        typeof input.purpose !== 'string' || !input.purpose.trim() || input.purpose.length > 300) {
      return { eligible: false, reasons: ['invalid_policy_request'], auditRecorded: false };
    }
    const evaluatedAt = input.evaluatedAt ?? new Date().toISOString();
    const evaluatedMs = Date.parse(evaluatedAt);
    if (!Number.isFinite(evaluatedMs)) return { eligible: false, reasons: ['invalid_evaluation_time'], auditRecorded: false };

    const contactChannel = input.channel === 'whatsapp' ? 'phone' : input.channel;
    const contactValue = contactChannel === 'email' || contactChannel === 'phone'
      ? lead[contactChannel] : null;
    if (!contactValue) reasons.push('contact_value_missing');
    if (contactChannel === 'social') reasons.push('social_profile_ownership_verification_not_supported');

    if (contactChannel === 'email' || contactChannel === 'phone') {
      const latestCheck = this.db.prepare(`
        SELECT status, contact_value AS contactValue, checked_at AS checkedAt, expires_at AS expiresAt
        FROM lead_contact_checks
        WHERE lead_id = ? AND channel = ? AND contact_value = ?
        ORDER BY checked_at DESC, rowid DESC LIMIT 1
      `).get(input.leadId, contactChannel, contactValue);
      if (!latestCheck || latestCheck.status !== 'verified' ||
          Date.parse(latestCheck.checkedAt) > evaluatedMs ||
          (latestCheck.expiresAt && Date.parse(latestCheck.expiresAt) <= evaluatedMs)) {
        reasons.push('current_contact_not_verified_or_verification_expired');
      }
    }

    const channelEvents = this.db.prepare(`
      SELECT channel, event_type AS eventType, purpose, occurred_at AS occurredAt
      FROM lead_permission_events WHERE lead_id = ? ORDER BY occurred_at ASC, rowid ASC
    `).all(input.leadId).filter((event: any) =>
      (event.channel === input.channel || event.channel === 'all') &&
      Date.parse(event.occurredAt) <= evaluatedMs
    );
    // Opt-outs, complaints and do-not-contact instructions suppress the
    // channel regardless of the purpose text captured on the event.
    const permanentSuppression = channelEvents.find((event: any) =>
      ['opt_out', 'complaint', 'do_not_contact'].includes(event.eventType));
    if (permanentSuppression) reasons.push('permanent_suppression:' + permanentSuppression.eventType);

    const events = channelEvents.filter((event: any) =>
      event.purpose === input.purpose || event.purpose === '*');
    const grants = events.filter((event: any) => event.eventType === 'consent_granted');
    const latestGrant = grants.length ? grants[grants.length - 1] : undefined;
    const latestWithdrawal = events.filter((event: any) => event.eventType === 'consent_withdrawn').slice(-1)[0];
    if (!latestGrant) reasons.push('explicit_channel_and_purpose_consent_missing');
    else if (latestWithdrawal && Date.parse(latestWithdrawal.occurredAt) >= Date.parse(latestGrant.occurredAt)) {
      reasons.push('consent_withdrawn');
    }

    // This release has no authenticated approval workflow, approved zero-cost
    // provider/model policy for outreach, or enabled outbound adapter. Keep the
    // final decision false even when contact and consent evidence look complete.
    reasons.push('authenticated_human_approval_not_implemented');
    reasons.push('zero_cost_outreach_provider_and_quota_not_approved');
    reasons.push('outbound_communication_globally_disabled');

    const result = { eligible: false, reasons: Array.from(new Set(reasons)), auditRecorded: false,
      note: 'Default-deny policy. This evaluation never sends a message or enables a campaign.' };
    try {
      this.db.prepare(`
        INSERT INTO outreach_policy_audit (id, lead_id, channel, purpose, eligible, reasons_json, evaluated_at)
        VALUES (?, ?, ?, ?, 0, ?, ?)
      `).run(require('crypto').randomUUID(), input.leadId, input.channel, input.purpose.trim(),
        JSON.stringify(result.reasons), evaluatedAt);
      return { ...result, auditRecorded: true };
    } catch {
      return { ...result, reasons: [...result.reasons, 'policy_audit_write_failed'] };
    }
  }

  private sanitizeEvidenceUrl(value?: string): string | null {
    if (value === undefined) return null;
    if (typeof value !== 'string' || value.length > 2048) return null;
    try {
      const parsed = new URL(value);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      parsed.username = ''; parsed.password = ''; parsed.hash = '';
      for (const key of Array.from(parsed.searchParams.keys())) {
        if (/(api.?key|token|access.?token|authorization|secret|password|signature)/i.test(key)) parsed.searchParams.delete(key);
      }
      return parsed.href.slice(0, 2048);
    } catch { return null; }
  }

  updateLead(id: string, updates: Partial<any>): boolean {
    if (!updates || typeof updates !== 'object' || Array.isArray(updates)) return false;
    const stringLimits: Record<string, number> = {
      email: 320, phone: 80, website: 2048, address: 500,
      name: 200, category: 120, description: 4000,
    };
    for (const [field, maxLength] of Object.entries(stringLimits)) {
      const value = updates[field];
      if (value === undefined) continue;
      if (typeof value !== 'string' || value.length > maxLength) return false;
      if ((field === 'name' || field === 'category') && !value.trim()) return false;
    }
    if (typeof updates.email === 'string' && updates.email &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updates.email)) return false;
    if (typeof updates.website === 'string' && updates.website) {
      try {
        const website = new URL(updates.website);
        if (website.protocol !== 'http:' && website.protocol !== 'https:') return false;
      } catch { return false; }
    }
    if (updates.latitude !== undefined &&
        (typeof updates.latitude !== 'number' || !Number.isFinite(updates.latitude) || updates.latitude < -90 || updates.latitude > 90)) return false;
    if (updates.longitude !== undefined &&
        (typeof updates.longitude !== 'number' || !Number.isFinite(updates.longitude) || updates.longitude < -180 || updates.longitude > 180)) return false;

    const fields: string[] = [];
    const values: any[] = [];

    if (updates.email !== undefined) { fields.push('email = ?'); values.push(updates.email); }
    if (updates.phone !== undefined) { fields.push('phone = ?'); values.push(updates.phone); }
    if (updates.website !== undefined) { fields.push('website = ?'); values.push(updates.website); }
    if (updates.address !== undefined) { fields.push('address = ?'); values.push(updates.address); }
    if (updates.latitude !== undefined) { fields.push('latitude = ?'); values.push(updates.latitude); }
    if (updates.longitude !== undefined) { fields.push('longitude = ?'); values.push(updates.longitude); }
    if (updates.name !== undefined) { fields.push('name = ?'); values.push(updates.name); }
    if (updates.category !== undefined) { fields.push('category = ?'); values.push(updates.category); }
    if (updates.description !== undefined) { fields.push('description = ?'); values.push(updates.description); }
    if (updates.metadata !== undefined) {
      const current = this.db.prepare('SELECT metadata FROM leads WHERE id = ? AND deleted_at IS NULL').get(id);
      if (!current) return false;
      let currentMetadata: Record<string, unknown> = {};
      try {
        currentMetadata = current.metadata ? JSON.parse(current.metadata) : {};
      } catch {
        currentMetadata = {};
      }
      if (!updates.metadata || typeof updates.metadata !== 'object' || Array.isArray(updates.metadata)) return false;
      const incomingMetadata = updates.metadata as Record<string, unknown>;
      const safeMetadata = {
        ...currentMetadata,
        ...incomingMetadata,
        // Caller-supplied consent labels are not proof; use the append-only permission event ledger.
        consentStatus: 'not_recorded',
        // API/automation callers cannot self-assert outreach permission.
        // A future dedicated verification workflow must replace this guard.
        automationEligible: false,
        outreachEligibility: 'blocked',
        outreachEligibilityReason: 'Contact ownership, deliverability and permission have not been verified by an approved workflow.',
      };
      const serializedMetadata = JSON.stringify(safeMetadata);
      if (Buffer.byteLength(serializedMetadata, 'utf8') > 64 * 1024) return false;
      fields.push('metadata = ?');
      values.push(serializedMetadata);
    }

    if (fields.length === 0) return false;

    values.push(id);
    const stmt = this.db.prepare(`
      UPDATE leads SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND deleted_at IS NULL
    `);

    try {
      const info = stmt.run(...values);
      if (info.changes > 0) {
        // Keep the FTS index in sync whenever searchable lead fields change.
        const updated = this.db.prepare(
          'SELECT id, name, address, description FROM leads WHERE id = ? AND deleted_at IS NULL'
        ).get(id);
        if (updated) {
          this.db.prepare('DELETE FROM leads_fts WHERE lead_id = ?').run(id);
          this.db.prepare(
            'INSERT INTO leads_fts(name, address, description, lead_id) VALUES (?, ?, ?, ?)'
          ).run(updated.name, updated.address ?? '', updated.description ?? '', updated.id);
        }
        return true;
      }
      return false;
    } catch (e) {
      console.error('Error updating lead:', e);
      return false;
    }
  }

  deleteLead(id: string): boolean {
    const stmt = this.db.prepare('UPDATE leads SET deleted_at = CURRENT_TIMESTAMP WHERE id = ? AND deleted_at IS NULL');
    try {
      const info = stmt.run(id);
      return info.changes > 0;
    } catch (e) {
      console.error('Error deleting lead:', e);
      return false;
    }
  }

  createResearchTask(task: {
    id: string;
    query: string;
    location: string;
    category?: string;
    maxLeads?: number;
  }): boolean {
    const stmt = this.db.prepare(`
      INSERT INTO research_tasks (id, query, location, category, max_leads, status, created_at)
      VALUES (@id, @query, @location, @category, @maxLeads, 'pending', CURRENT_TIMESTAMP)
    `);

    try {
      const info = stmt.run({
        id: task.id,
        query: task.query,
        location: task.location,
        category: task.category || null,
        maxLeads: task.maxLeads || 50,
      });
      return info.changes > 0;
    } catch (e) {
      console.error('Error creating research task:', e);
      return false;
    }
  }

  updateResearchTaskStatus(id: string, status: 'pending' | 'processing' | 'completed' | 'failed', results?: unknown): boolean {
    const stmt = this.db.prepare(`
      UPDATE research_tasks
      SET status = ?, results_json = ?, completed_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);

    try {
      const resultsJson = results ? JSON.stringify(results) : null;
      const info = stmt.run(status, resultsJson, id);
      return info.changes > 0;
    } catch (e) {
      console.error('Error updating research task:', e);
      return false;
    }
  }

  getResearchTask(id: string): {
    id: string;
    query: string;
    location: string;
    category?: string | null;
    max_leads: number;
    status: 'pending' | 'processing' | 'completed' | 'failed';
    results_json?: string | null;
    created_at: string;
    completed_at?: string | null;
  } | undefined {
    const stmt = this.db.prepare('SELECT * FROM research_tasks WHERE id = ?');
    return stmt.get(id);
  }

  getPendingResearchTasks(limit: number = 10): {
    id: string;
    query: string;
    location: string;
    category?: string | null;
    max_leads: number;
    status: 'pending' | 'processing' | 'completed' | 'failed';
    results_json?: string | null;
    created_at: string;
    completed_at?: string | null;
  }[] {
    const stmt = this.db.prepare(`
      SELECT * FROM research_tasks
      WHERE status = 'pending'
      ORDER BY created_at ASC
      LIMIT ?
    `);
    return stmt.all(limit);
  }

  createDiscoveryRun(id: string, request: Record<string, unknown>): boolean {
    try {
      const info = this.db.prepare(`
        INSERT INTO discovery_runs (id, request_json, status, created_at)
        VALUES (?, ?, 'processing', CURRENT_TIMESTAMP)
      `).run(id, JSON.stringify(request));
      return info.changes > 0;
    } catch (error) {
      console.error('Error creating discovery run:', error);
      return false;
    }
  }

  updateDiscoveryRun(id: string, status: 'completed' | 'failed', report?: unknown, errorMessage?: string): boolean {
    try {
      const safeError = typeof errorMessage === 'string' ? errorMessage.slice(0, 500) : null;
      const reportJson = report === undefined ? null : JSON.stringify(report);
      const info = this.db.prepare(`
        UPDATE discovery_runs
        SET status = ?, report_json = ?, error_message = ?, completed_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(status, reportJson, safeError, id);
      return info.changes > 0;
    } catch (error) {
      console.error('Error updating discovery run:', error);
      return false;
    }
  }

  getDiscoveryRun(id: string): Record<string, unknown> | undefined {
    const row = this.db.prepare('SELECT * FROM discovery_runs WHERE id = ?').get(id);
    if (!row) return undefined;
    return {
      id: row.id,
      request: JSON.parse(row.request_json),
      status: row.status,
      report: row.report_json ? JSON.parse(row.report_json) : null,
      error: row.error_message,
      createdAt: row.created_at,
      completedAt: row.completed_at,
    };
  }

  listDiscoveryRuns(limit = 20, offset = 0): Array<Record<string, unknown>> {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    const safeOffset = Math.max(0, Math.floor(offset));
    const rows = this.db.prepare('SELECT * FROM discovery_runs ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?').all(safeLimit, safeOffset);
    return rows.map((row: any) => ({
      id: row.id,
      request: JSON.parse(row.request_json),
      status: row.status,
      report: row.report_json ? JSON.parse(row.report_json) : null,
      error: row.error_message,
      createdAt: row.created_at,
      completedAt: row.completed_at,
    }));
  }

  incrementProviderUsage(provider: string, endpoint: string, date?: string): void {
    const dateStr = date || new Date().toISOString().split('T')[0];
    const stmt = this.db.prepare(`
      INSERT INTO provider_usage (provider, endpoint, count, date)
      VALUES (?, ?, 1, ?)
      ON CONFLICT(provider, endpoint, date) DO UPDATE SET count = count + 1
    `);
    stmt.run(provider, endpoint, dateStr);
  }

  getProviderUsage(provider: string, date?: string): number {
    const dateStr = date || new Date().toISOString().split('T')[0];
    const stmt = this.db.prepare('SELECT SUM(count) as total FROM provider_usage WHERE provider = ? AND date = ?');
    const result = stmt.get(provider, dateStr);
    return result?.total || 0;
  }

  getModelInfo(modelId: string): { model_id: string; provider: string; display_name: string; is_free: number; daily_limit: number; rate_limit_per_minute: number } | undefined {
    const stmt = this.db.prepare('SELECT * FROM openrouter_models WHERE model_id = ?');
    return stmt.get(modelId);
  }

  getOpenRouterModels(): Array<{ model_id: string; provider: string; display_name: string; is_free: number; daily_limit: number; rate_limit_per_minute: number }> {
    const stmt = this.db.prepare('SELECT * FROM openrouter_models ORDER BY provider, model_id');
    return stmt.all();
  }

  countReservationsInWindow(modelName: string, windowMs: number): number {
    const cutoff = Date.now() - windowMs;
    const stmt = this.db.prepare('SELECT COUNT(*) as count FROM quota_reservations WHERE timestamp >= ?');
    const result = stmt.get(cutoff);
    return result?.count || 0;
  }

  countReservationsTodayUTC(modelName?: string): number {
    const now = Date.now();
    const startOfUTDDay = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate())).getTime();
    const endOfDay = startOfUTDDay + 86400000;

    if (modelName) {
      const stmt = this.db.prepare('SELECT COUNT(*) as count FROM quota_reservations WHERE timestamp >= ? AND timestamp < ?');
      const result = stmt.get(startOfUTDDay, endOfDay);
      return result?.count || 0;
    }
    const stmt = this.db.prepare('SELECT COUNT(*) as count FROM quota_reservations WHERE timestamp >= ? AND timestamp < ?');
    const result = stmt.get(startOfUTDDay, endOfDay);
    return result?.count || 0;
  }

  private isFreeModel(modelName: string): boolean {
    const modelInfo = this.getModelInfo(modelName);
    return modelInfo?.is_free === 1;
  }

  reserveQuotaSlotAtomic(modelName: string): boolean {
    const modelInfo = this.getModelInfo(modelName);
    if (!modelInfo || modelInfo.is_free !== 1 || modelInfo.daily_limit <= 0 || modelInfo.rate_limit_per_minute <= 0) {
      return false;
    }

    const now = Date.now();
    const startOfDay = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate())).getTime();
    const endOfDay = startOfDay + 86400000;
    const perMinuteCutoff = now - 60000;
    const dailyLimit = modelInfo.daily_limit;
    const perMinuteLimit = modelInfo.rate_limit_per_minute;

    try {
      const reservationFn = this.db.transaction((_modelName: string, _now: number, _startOfDay: number, _endOfDay: number, _perMinuteCutoff: number, _dailyLimit: number, _perMinuteLimit: number) => {
        // OpenRouter's :free request cap is shared across all free models on the account.
        // Use the verified limits, not a per-model bucket that could double the allowance.
        const dailyStmt = this.db.prepare('SELECT COUNT(*) as count FROM quota_reservations WHERE timestamp >= ? AND timestamp < ?');
        const dailyResult = dailyStmt.get(_startOfDay, _endOfDay);
        const dailyCount = dailyResult?.count || 0;
        if (dailyCount >= _dailyLimit) return false;

        const perMinuteStmt = this.db.prepare('SELECT COUNT(*) as count FROM quota_reservations WHERE timestamp > ? AND timestamp <= ?');
        const perMinuteResult = perMinuteStmt.get(_perMinuteCutoff, _now);
        const perMinuteCount = perMinuteResult?.count || 0;
        if (perMinuteCount >= _perMinuteLimit) return false;

        const insertStmt = this.db.prepare('INSERT INTO quota_reservations (id, model_name, timestamp) VALUES (?, ?, ?)');
        const info = insertStmt.run(`${_modelName}-${_now}-${require('crypto').randomUUID()}`, _modelName, _now);
        return info.changes > 0;
      });

      const result = reservationFn(modelName, now, startOfDay, endOfDay, perMinuteCutoff, dailyLimit, perMinuteLimit);
      return result;
    } catch (e) {
      console.error('Error reserving quota slot:', e);
      return false;
    }
  }

  clearReservationsForModel(modelName: string): number {
    const stmt = this.db.prepare('DELETE FROM quota_reservations WHERE model_name = ?');
    const info = stmt.run(modelName);
    return info.changes;
  }

  getQuotaInfo(modelId: string): {
    dailyLimit: number;
    usedToday: number;
    remaining: number;
    resetsAt: Date;
  } {
    const modelInfo = this.getModelInfo(modelId);
    if (!modelInfo) {
      return {
        dailyLimit: 0,
        usedToday: 0,
        remaining: 0,
        resetsAt: new Date(),
      };
    }

    // Display the shared OpenRouter free-model account limit recorded in its verification entry.
    // A zero or missing limit means the model is blocked, not unlimited.
    const dailyLimit = modelInfo.is_free === 1 ? Math.max(0, modelInfo.daily_limit) : 0;
    const usedToday = modelInfo.is_free === 1 ? this.countReservationsTodayUTC() : 0;
    const remaining = Math.max(0, dailyLimit - usedToday);
    const resetsAt = new Date();
    resetsAt.setUTCHours(23, 59, 59, 999);

    return {
      dailyLimit,
      usedToday,
      remaining,
      resetsAt,
    };
  }

  /**
   * Persist a provider/model approval only when the evidence packet is complete.
   * This method is intentionally not exposed as an unauthenticated HTTP route.
   */
  saveAiModelApproval(input: {
    provider: 'freellmapi' | 'openrouter' | 'google-ai-studio';
    model: string;
    dailyLimit: number;
    requestsPerMinute: number;
    approvedBy: string;
    evidence: {
      zeroCostSource: string;
      accountEligibilitySource: string;
      quotaSource: string;
      billingHardStopSource: string;
      commercialUseSource: string;
      verifiedAt: string;
      expectedRoutedVia?: string;
    };
  }): boolean {
    if (!input.model?.trim() || input.model.length > 200 ||
        !input.approvedBy?.trim() || input.approvedBy.length > 120 ||
        !Number.isSafeInteger(input.dailyLimit) || input.dailyLimit <= 0 ||
        !Number.isSafeInteger(input.requestsPerMinute) || input.requestsPerMinute <= 0) return false;

    const evidenceValues = [
      input.evidence?.zeroCostSource,
      input.evidence?.accountEligibilitySource,
      input.evidence?.quotaSource,
      input.evidence?.billingHardStopSource,
      input.evidence?.commercialUseSource,
    ];
    if (evidenceValues.some(value => typeof value !== 'string' || !/^https:\/\//i.test(value) || value.length > 2048)) return false;
    if (!input.evidence.verifiedAt || !Number.isFinite(Date.parse(input.evidence.verifiedAt))) return false;
    if (input.provider === 'freellmapi' && (!input.evidence.expectedRoutedVia?.trim() || input.evidence.expectedRoutedVia.length > 200)) return false;

    try {
      const persistApproval = this.db.transaction(() => {
        this.db.prepare(`
          INSERT INTO ai_model_approvals (
            provider, model, enabled, zero_cost_verified, account_quota_verified,
            billing_hard_stop_verified, commercial_use_verified, daily_limit,
            requests_per_minute, evidence_json, approved_by, approved_at, updated_at
          ) VALUES (?, ?, 1, 1, 1, 1, 1, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
          ON CONFLICT(provider, model) DO UPDATE SET
            enabled = 1, zero_cost_verified = 1, account_quota_verified = 1,
            billing_hard_stop_verified = 1, commercial_use_verified = 1,
            daily_limit = excluded.daily_limit,
            requests_per_minute = excluded.requests_per_minute,
            evidence_json = excluded.evidence_json,
            approved_by = excluded.approved_by,
            approved_at = excluded.approved_at,
            updated_at = CURRENT_TIMESTAMP
        `).run(
          input.provider, input.model.trim(), input.dailyLimit, input.requestsPerMinute,
          JSON.stringify(input.evidence), input.approvedBy.trim(), input.evidence.verifiedAt,
        );

        // OpenRouterService still performs its live /models price preflight and
        // legacy quota reservation. Synchronise only an evidence-approved exact
        // model so the two policy stores cannot disagree. Other catalogue rows
        // remain disabled; no :free suffix is treated as proof of zero cost.
        if (input.provider === 'openrouter') {
          this.db.prepare(`
            INSERT INTO openrouter_models (
              model_id, provider, display_name, is_free, daily_limit, rate_limit_per_minute
            ) VALUES (?, 'OpenRouter', ?, 1, ?, ?)
            ON CONFLICT(model_id) DO UPDATE SET
              provider = excluded.provider,
              display_name = excluded.display_name,
              is_free = 1,
              daily_limit = excluded.daily_limit,
              rate_limit_per_minute = excluded.rate_limit_per_minute
          `).run(input.model.trim(), input.model.trim(), input.dailyLimit, input.requestsPerMinute);
        }
      });
      persistApproval();
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Read only exact provider/model approvals. Empty table means the gateway is
   * closed. No model catalogue or provider key can implicitly create approval.
   */
  getAiModelApprovals(): Array<{
    provider: 'freellmapi' | 'openrouter' | 'google-ai-studio';
    model: string;
    enabled: boolean;
    zeroCostVerified: boolean;
    accountQuotaVerified: boolean;
    billingHardStopVerified: boolean;
    commercialUseVerified: boolean;
    dailyLimit: number;
    requestsPerMinute: number;
    evidenceJson: string;
  }> {
    const rows = this.db.prepare(`
      SELECT provider, model, enabled, zero_cost_verified, account_quota_verified,
             billing_hard_stop_verified, commercial_use_verified, daily_limit,
             requests_per_minute, evidence_json
      FROM ai_model_approvals
      ORDER BY CASE provider
        WHEN 'freellmapi' THEN 1
        WHEN 'openrouter' THEN 2
        WHEN 'google-ai-studio' THEN 3
        ELSE 4 END, model
    `).all();
    return rows.map((row: any) => ({
      provider: row.provider,
      model: row.model,
      enabled: row.enabled === 1,
      zeroCostVerified: row.zero_cost_verified === 1,
      accountQuotaVerified: row.account_quota_verified === 1,
      billingHardStopVerified: row.billing_hard_stop_verified === 1,
      commercialUseVerified: row.commercial_use_verified === 1,
      dailyLimit: row.daily_limit,
      requestsPerMinute: row.requests_per_minute,
      evidenceJson: typeof row.evidence_json === 'string' ? row.evidence_json : '{}',
    }));
  }

  /**
   * Atomic provider+model quota reservation. The limits are supplied from the
   * exact approval record; zero, negative, fractional or unsafe limits block.
   * A transaction prevents concurrent requests from exceeding either window.
   */
  reserveAiQuotaSlotAtomic(
    provider: 'freellmapi' | 'openrouter' | 'google-ai-studio',
    model: string,
    dailyLimit: number,
    requestsPerMinute: number,
    now = Date.now(),
  ): boolean {
    if (!model || !Number.isSafeInteger(dailyLimit) || dailyLimit <= 0 ||
        !Number.isSafeInteger(requestsPerMinute) || requestsPerMinute <= 0 ||
        !Number.isSafeInteger(now) || now <= 0) return false;

    const startOfDay = new Date(now);
    startOfDay.setUTCHours(0, 0, 0, 0);
    const dayStart = startOfDay.getTime();
    const minuteStart = now - 60000;

    try {
      const reserve = this.db.transaction(() => {
        const exactApproval = this.db.prepare(`
          SELECT daily_limit, requests_per_minute FROM ai_model_approvals
          WHERE provider = ? AND model = ? AND enabled = 1
            AND zero_cost_verified = 1 AND account_quota_verified = 1
            AND billing_hard_stop_verified = 1 AND commercial_use_verified = 1
        `).get(provider, model);
        if (!exactApproval || exactApproval.daily_limit !== dailyLimit ||
            exactApproval.requests_per_minute !== requestsPerMinute) return false;

        // Providers may share account-level limits across multiple models.
        // Apply the strictest approved limit and count all models together.
        const providerLimits = this.db.prepare(`
          SELECT MIN(daily_limit) AS daily_limit, MIN(requests_per_minute) AS requests_per_minute
          FROM ai_model_approvals
          WHERE provider = ? AND enabled = 1 AND zero_cost_verified = 1
            AND account_quota_verified = 1 AND billing_hard_stop_verified = 1
            AND commercial_use_verified = 1
        `).get(provider);
        const effectiveDailyLimit = providerLimits?.daily_limit ?? 0;
        const effectiveMinuteLimit = providerLimits?.requests_per_minute ?? 0;
        if (effectiveDailyLimit <= 0 || effectiveMinuteLimit <= 0) return false;

        const daily = this.db.prepare(`
          SELECT COUNT(*) AS count FROM ai_quota_reservations
          WHERE provider = ? AND timestamp >= ? AND timestamp <= ?
        `).get(provider, dayStart, now)?.count ?? 0;
        if (daily >= effectiveDailyLimit) return false;

        const minute = this.db.prepare(`
          SELECT COUNT(*) AS count FROM ai_quota_reservations
          WHERE provider = ? AND timestamp > ? AND timestamp <= ?
        `).get(provider, minuteStart, now)?.count ?? 0;
        if (minute >= effectiveMinuteLimit) return false;

        const inserted = this.db.prepare(`
          INSERT INTO ai_quota_reservations (id, provider, model, timestamp)
          VALUES (?, ?, ?, ?)
        `).run(require('crypto').randomUUID(), provider, model, now);
        return inserted.changes === 1;
      });
      return reserve();
    } catch {
      // Fail closed if storage is unavailable or a reservation cannot be written.
      return false;
    }
  }

  close(): void {
    this.db.close();
  }
}

let instance: LeadDatabase | null = null;

export const getDatabase = (): LeadDatabase => {
  if (!instance) {
    instance = new LeadDatabase();
  }
  return instance;
};

export const setTestDatabase = (dbPath: string): LeadDatabase => {
  if (instance) {
    instance.close();
  }
  instance = new LeadDatabase(dbPath);
  return instance;
};

export const resetDatabase = (): void => {
  if (instance) {
    instance.close();
  }
  instance = null;
};