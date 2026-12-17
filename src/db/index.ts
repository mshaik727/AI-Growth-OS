import { randomUUID } from 'node:crypto';
import { Lead, LeadInput, LeadDbRow, LeadModel } from '../models/Lead';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export interface LeadEvidenceInput {
  leadId: string;
  taskId: string;
  provider: string;
  discoveryUrl?: string;
  fetchedUrl?: string;
  fetchedAt: string;
  crawlSuccess: boolean;
  pageTitle?: string;
  contentSha256?: string;
  structuredEntities: Array<{ type: string; name?: string | null }>;
  fieldEvidence?: Record<string, { sourceFormat: 'json-ld' | 'microdata'; pointer: string }>;
  extractorVersion?: string;
  securityDecisions?: Record<string, unknown>;
  crawlError?: string;
}

export interface LeadEvidenceRecord extends LeadEvidenceInput {
  id: string;
  createdAt: string;
}

export class LeadDatabase {
  private db: any;

  constructor(dbPath: string = 'data/leads.db') {
    // SQLite can create the database file, but not its parent directory.
    // Create the directory for file-backed databases so a clean checkout can
    // start and CI tests do not depend on an ignored local data/ folder.
    if (dbPath !== ':memory:') {
      mkdirSync(dirname(resolve(dbPath)), { recursive: true });
    }
    this.db = require('better-sqlite3')(dbPath);
    // Load sqlite-vec on the same connection used by the application database.
    require('sqlite-vec').load(this.db);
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
        deleted_at TEXT,
        verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected')),
        confidence REAL CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1))
      );

      CREATE VIRTUAL TABLE IF NOT EXISTS leads_fts USING fts5(
        name, address, description, lead_id UNINDEXED
      );

      -- One fixed 1024-dimensional index; incompatible model vectors cannot be mixed.
      CREATE VIRTUAL TABLE IF NOT EXISTS lead_vectors USING vec0(
        embedding float[1024],
        +lead_id text
      );
      CREATE TABLE IF NOT EXISTS lead_embedding_map (
        lead_id TEXT PRIMARY KEY,
        vector_rowid INTEGER NOT NULL,
        model_id TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS embedding_index_meta (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        model_id TEXT NOT NULL,
        dimensions INTEGER NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS research_tasks (
        id TEXT PRIMARY KEY,
        query TEXT NOT NULL,
        location TEXT NOT NULL,
        category TEXT,
        max_leads INTEGER DEFAULT 50,
        status TEXT DEFAULT 'pending',
        results_json TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
        completed_at TEXT,
        started_at TEXT,
        lease_expires_at TEXT,
        attempt_count INTEGER NOT NULL DEFAULT 0,
        last_error TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_research_tasks_status_created
        ON research_tasks(status, created_at);

      -- Append-only crawl/extraction evidence linked to each persisted lead.
      CREATE TABLE IF NOT EXISTS lead_evidence (
        id TEXT PRIMARY KEY,
        lead_id TEXT NOT NULL,
        task_id TEXT NOT NULL,
        provider TEXT NOT NULL,
        discovery_url TEXT,
        fetched_url TEXT,
        fetched_at TEXT NOT NULL,
        crawl_success INTEGER NOT NULL CHECK (crawl_success IN (0, 1)),
        page_title TEXT,
        content_sha256 TEXT,
        structured_entities_json TEXT NOT NULL DEFAULT '[]',
        field_evidence_json TEXT NOT NULL DEFAULT '{}',
        extractor_version TEXT,
        security_decisions_json TEXT NOT NULL DEFAULT '{}',
        crawl_error TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_lead_evidence_lead_fetched
        ON lead_evidence(lead_id, fetched_at);
      CREATE TRIGGER IF NOT EXISTS trg_lead_evidence_immutable_update
        BEFORE UPDATE ON lead_evidence
        BEGIN SELECT RAISE(ABORT, 'lead_evidence is append-only'); END;
      CREATE TRIGGER IF NOT EXISTS trg_lead_evidence_immutable_delete
        BEFORE DELETE ON lead_evidence
        BEGIN SELECT RAISE(ABORT, 'lead_evidence is append-only'); END;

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

      INSERT OR IGNORE INTO provider_quotas (provider, daily_limit) VALUES
        ('google_places', 15000),
        ('geoapify', 5000),
        ('openstreetmap', 0),
        ('bright_data_serp', 1000),
        ('langsearch', 10000),
        ('bright_data_scraper', 2000),
        ('locationiq', 5000);

      CREATE TABLE IF NOT EXISTS quota_reservations (
        id TEXT PRIMARY KEY,
        model_name TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS openrouter_models (
        model_id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        display_name TEXT NOT NULL,
        is_free INTEGER DEFAULT 0,
        daily_limit INTEGER NOT NULL DEFAULT 50,
        rate_limit_per_minute INTEGER NOT NULL DEFAULT 20,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );

      INSERT OR IGNORE INTO openrouter_models (model_id, provider, display_name, is_free, daily_limit, rate_limit_per_minute) VALUES
        ('qwen/qwen3.8-27b:free', 'Qwen', 'Qwen3.8-27B (Free)', 1, 50, 20),
        ('google/gemma-4-31b-it:free', 'Google', 'Gemma 4 31B IT (Free)', 1, 50, 20);

      CREATE INDEX IF NOT EXISTS idx_leads_category ON leads(category);
      CREATE INDEX IF NOT EXISTS idx_leads_source ON leads(source);
      CREATE INDEX IF NOT EXISTS idx_leads_location ON leads(latitude, longitude);

      CREATE INDEX IF NOT EXISTS idx_quota_reservations_timestamp ON quota_reservations(timestamp);
      CREATE INDEX IF NOT EXISTS idx_quota_reservations_model ON quota_reservations(model_name);
    `);
    this.migrateLeadVerificationColumns();
    this.migrateResearchTaskQueueColumns();
    this.migrateLeadEvidenceColumns();
    this.migrateFtsIndexSchema();
  }

  /**
   * lead_id is a join key, not searchable content. Older schema versions
   * indexed it, which could make an ID token match a search query even after
   * the lead's name/address/description changed. Rebuild only the derived FTS
   * index from canonical lead rows; the leads table is never modified here.
   */
  private migrateLeadEvidenceColumns(): void {
    const columns = this.db.prepare('PRAGMA table_info(lead_evidence)').all() as Array<{ name: string }>;
    const existing = new Set(columns.map(column => column.name));
    if (!existing.has('field_evidence_json')) this.db.exec("ALTER TABLE lead_evidence ADD COLUMN field_evidence_json TEXT NOT NULL DEFAULT '{}'");
    if (!existing.has('extractor_version')) this.db.exec('ALTER TABLE lead_evidence ADD COLUMN extractor_version TEXT');
    if (!existing.has('security_decisions_json')) this.db.exec("ALTER TABLE lead_evidence ADD COLUMN security_decisions_json TEXT NOT NULL DEFAULT '{}'");
  }

  private migrateResearchTaskQueueColumns(): void {
    const migrate = this.db.transaction(() => {
      const columns = this.db.prepare('PRAGMA table_info(research_tasks)').all() as Array<{ name: string }>;
      const existing = new Set(columns.map(column => column.name));
      if (!existing.has('updated_at')) this.db.exec('ALTER TABLE research_tasks ADD COLUMN updated_at TEXT');
      if (!existing.has('started_at')) this.db.exec('ALTER TABLE research_tasks ADD COLUMN started_at TEXT');
      if (!existing.has('lease_expires_at')) this.db.exec('ALTER TABLE research_tasks ADD COLUMN lease_expires_at TEXT');
      if (!existing.has('attempt_count')) this.db.exec('ALTER TABLE research_tasks ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 0');
      if (!existing.has('last_error')) this.db.exec('ALTER TABLE research_tasks ADD COLUMN last_error TEXT');
      this.db.exec('CREATE INDEX IF NOT EXISTS idx_research_tasks_status_created ON research_tasks(status, created_at)');
    });
    migrate();
  }

  private migrateFtsIndexSchema(): void {
    const schema = this.db.prepare(
      "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'leads_fts'"
    ).get() as { sql?: string } | undefined;
    if (schema?.sql && /lead_id\s+UNINDEXED/i.test(schema.sql)) return;

    const migrate = this.db.transaction(() => {
      this.db.exec('DROP TABLE IF EXISTS leads_fts');
      this.db.exec(`
        CREATE VIRTUAL TABLE leads_fts USING fts5(
          name, address, description, lead_id UNINDEXED
        );
      `);
      this.db.exec(`
        INSERT INTO leads_fts (name, address, description, lead_id)
        SELECT name, COALESCE(address, ''), COALESCE(description, ''), id
        FROM leads
        WHERE deleted_at IS NULL;
      `);
    });
    migrate();
  }

  private migrateLeadVerificationColumns(): void {
    const migrate = this.db.transaction(() => {
      const columns = this.db.prepare('PRAGMA table_info(leads)').all() as Array<{ name: string }>;
      const existing = new Set(columns.map(column => column.name));
      if (!existing.has('verification_status')) {
        this.db.exec(`ALTER TABLE leads ADD COLUMN verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected'))`);
      }
      if (!existing.has('confidence')) {
        this.db.exec(`ALTER TABLE leads ADD COLUMN confidence REAL CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1))`);
      }

      // Backfill the external-content FTS index for records created before it existed.
      // The lead_id check makes this safe to run on every application startup.
      this.db.exec(`
        INSERT INTO leads_fts (name, address, description, lead_id)
        SELECT l.name, COALESCE(l.address, ''), COALESCE(l.description, ''), l.id
        FROM leads AS l
        WHERE l.deleted_at IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM leads_fts AS f WHERE f.lead_id = l.id
          )
      `);
    });
    migrate();
  }

  getReviewQueue(): LeadDbRow[] {
    return this.db.prepare(`
      SELECT * FROM leads
      WHERE verification_status = 'pending' AND deleted_at IS NULL
      ORDER BY created_at DESC, id ASC
      LIMIT 100
    `).all() as LeadDbRow[];
  }

  setLeadVerification(
    id: string,
    status: 'verified' | 'rejected',
    confidence?: number
  ): boolean {
    if (confidence !== undefined && (!Number.isFinite(confidence) || confidence < 0 || confidence > 1)) {
      throw new Error('Confidence must be a number between 0 and 1');
    }
    const stmt = confidence === undefined
      ? this.db.prepare(`
          UPDATE leads SET verification_status = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND deleted_at IS NULL
        `)
      : this.db.prepare(`
          UPDATE leads SET verification_status = ?, confidence = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND deleted_at IS NULL
        `);
    const result = confidence === undefined
      ? stmt.run(status, id)
      : stmt.run(status, confidence, id);
    return result.changes > 0;
  }

  addLead(input: LeadInput): Lead {
    const dbRow = LeadModel.toDbRow(input);

    const stmt = this.db.prepare(`
      INSERT INTO leads (id, name, email, phone, website, address, latitude, longitude, category, description, source, metadata, created_at, updated_at, deleted_at, verification_status, confidence)
      VALUES (@id, @name, @email, @phone, @website, @address, @latitude, @longitude, @category, @description, @source, @metadata, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL, @verification_status, @confidence)
    `);

    try {
      // Keep the canonical lead row and its searchable representation atomic.
      const insertLead = this.db.transaction(() => {
        const info = stmt.run(dbRow);
        if (info.changes <= 0) {
          throw new Error('Failed to insert lead');
        }

        const ftsStmt = this.db.prepare(`
          INSERT INTO leads_fts(name, address, description, lead_id)
          VALUES (?, ?, ?, ?)
        `);
        ftsStmt.run(dbRow.name, dbRow.address ?? '', dbRow.description ?? '', dbRow.id);
        return LeadModel.fromDbRow(dbRow as LeadDbRow);
      });

      return insertLead();
    } catch (e) {
      console.error('Error adding lead:', e);
      throw e;
    }
  }

  addLeadWithEvidence(
    input: LeadInput,
    evidence?: Omit<LeadEvidenceInput, 'leadId'>
  ): Lead {
    const persist = this.db.transaction(() => {
      const lead = this.addLead(input);
      if (evidence) this.addLeadEvidence({ ...evidence, leadId: lead.id });
      return lead;
    });
    return persist();
  }

  addLeadEvidence(evidence: LeadEvidenceInput): LeadEvidenceRecord {
    const id = randomUUID();
    this.db.prepare(`
      INSERT INTO lead_evidence (
        id, lead_id, task_id, provider, discovery_url, fetched_url, fetched_at,
        crawl_success, page_title, content_sha256, structured_entities_json,
        field_evidence_json, extractor_version, security_decisions_json, crawl_error
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      evidence.leadId,
      evidence.taskId,
      evidence.provider,
      evidence.discoveryUrl ?? null,
      evidence.fetchedUrl ?? null,
      evidence.fetchedAt,
      evidence.crawlSuccess ? 1 : 0,
      evidence.pageTitle ?? null,
      evidence.contentSha256 ?? null,
      JSON.stringify(evidence.structuredEntities ?? []),
      JSON.stringify(evidence.fieldEvidence ?? {}),
      evidence.extractorVersion ?? null,
      JSON.stringify(evidence.securityDecisions ?? {}),
      evidence.crawlError ?? null
    );
    return { id, ...evidence, createdAt: new Date().toISOString() };
  }

  getLeadEvidenceByLeadId(leadId: string): LeadEvidenceRecord[] {
    const rows = this.db.prepare(`
      SELECT * FROM lead_evidence
      WHERE lead_id = ?
      ORDER BY fetched_at ASC, id ASC
    `).all(leadId) as Array<Record<string, unknown>>;
    return rows.map(row => ({
      id: String(row.id),
      leadId: String(row.lead_id),
      taskId: String(row.task_id),
      provider: String(row.provider),
      discoveryUrl: row.discovery_url ? String(row.discovery_url) : undefined,
      fetchedUrl: row.fetched_url ? String(row.fetched_url) : undefined,
      fetchedAt: String(row.fetched_at),
      crawlSuccess: Number(row.crawl_success) === 1,
      pageTitle: row.page_title ? String(row.page_title) : undefined,
      contentSha256: row.content_sha256 ? String(row.content_sha256) : undefined,
      structuredEntities: JSON.parse(String(row.structured_entities_json || '[]')),
      fieldEvidence: JSON.parse(String(row.field_evidence_json || '{}')),
      extractorVersion: row.extractor_version ? String(row.extractor_version) : undefined,
      securityDecisions: JSON.parse(String(row.security_decisions_json || '{}')),
      crawlError: row.crawl_error ? String(row.crawl_error) : undefined,
      createdAt: String(row.created_at),
    }));
  }

  private normalizeEmbedding(vector: number[]): number[] {
    if (!Array.isArray(vector) || vector.length !== 1024 || vector.some(value => typeof value !== 'number' || !Number.isFinite(value))) {
      throw new Error('Embedding must contain exactly 1024 finite numeric values');
    }
    const magnitude = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
    if (!Number.isFinite(magnitude) || magnitude === 0) throw new Error('Embedding vector must have a non-zero magnitude');
    return vector.map(value => value / magnitude);
  }

  storeLeadEmbedding(leadId: string, vector: number[], modelId: string): void {
    if (!this.getLeadById(leadId)) throw new Error('Cannot embed a lead that does not exist');
    if (!modelId.trim()) throw new Error('Embedding model ID is required');
    const normalized = this.normalizeEmbedding(vector);
    const bytes = Buffer.from(Float32Array.from(normalized).buffer);
    const persist = this.db.transaction(() => {
      const meta = this.db.prepare('SELECT model_id, dimensions FROM embedding_index_meta WHERE id = 1').get();
      if (meta && (meta.model_id !== modelId || Number(meta.dimensions) !== 1024)) {
        throw new Error('Embedding model mismatch: rebuild the vector index before changing models');
      }
      if (!meta) this.db.prepare('INSERT INTO embedding_index_meta (id, model_id, dimensions) VALUES (1, ?, 1024)').run(modelId);
      this.deleteLeadEmbedding(leadId);
      const inserted = this.db.prepare('INSERT INTO lead_vectors (embedding, lead_id) VALUES (?, ?)').run(bytes, leadId);
      this.db.prepare('INSERT INTO lead_embedding_map (lead_id, vector_rowid, model_id) VALUES (?, ?, ?)').run(leadId, Number(inserted.lastInsertRowid), modelId);
    });
    persist();
  }

  deleteLeadEmbedding(leadId: string): void {
    const mapping = this.db.prepare('SELECT vector_rowid FROM lead_embedding_map WHERE lead_id = ?').get(leadId);
    if (!mapping) return;
    this.db.prepare('DELETE FROM lead_vectors WHERE rowid = ?').run(mapping.vector_rowid);
    this.db.prepare('DELETE FROM lead_embedding_map WHERE lead_id = ?').run(leadId);
  }

  searchLeadVectors(vector: number[], modelId: string, limit: number = 50): Array<{ leadId: string; distance: number }> {
    const meta = this.db.prepare('SELECT model_id, dimensions FROM embedding_index_meta WHERE id = 1').get();
    if (!meta) return [];
    if (meta.model_id !== modelId || Number(meta.dimensions) !== 1024) throw new Error('Query embedding model does not match the stored vector index');
    const normalized = this.normalizeEmbedding(vector);
    const bytes = Buffer.from(Float32Array.from(normalized).buffer);
    const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));
    const rows = this.db.prepare('SELECT lead_id, distance FROM lead_vectors WHERE embedding MATCH ? ORDER BY distance LIMIT ' + safeLimit).all(bytes);
    return rows.map((row: any) => ({ leadId: String(row.lead_id), distance: Number(row.distance) }));
  }

  searchLeadsHybrid(query: string, queryVector: number[], modelId: string, limit: number = 50, offset: number = 0): Lead[] {
    const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));
    let lexical: Lead[] = [];
    try { lexical = this.searchLeads(query, safeLimit * 3, 0); } catch { /* Invalid FTS syntax must not block semantic search. */ }
    const semantic = this.searchLeadVectors(queryVector, modelId, safeLimit * 3);
    const scores = new Map<string, number>();
    const rrfConstant = 60;
    lexical.forEach((lead, index) => scores.set(lead.id, (scores.get(lead.id) || 0) + 1 / (rrfConstant + index + 1)));
    semantic.forEach((item, index) => scores.set(item.leadId, (scores.get(item.leadId) || 0) + 1 / (rrfConstant + index + 1)));
    const safeOffset = Math.max(0, Math.floor(offset));
    return [...scores.entries()].sort((a, b) => b[1] - a[1]).slice(safeOffset, safeOffset + safeLimit)
      .map(([leadId]) => this.getLeadById(leadId)).filter((lead): lead is Lead => Boolean(lead));
  }
  getLeadsMissingEmbeddings(limit: number = 64, ids?: string[]): Lead[] {
    const safeLimit = Math.min(64, Math.max(1, Math.floor(limit)));
    const requestedIds = Array.isArray(ids)
      ? [...new Set(ids.filter(id => typeof id === 'string' && id.length > 0 && id.length <= 128))].slice(0, 64)
      : [];
    if (Array.isArray(ids) && requestedIds.length === 0) return [];
    let rows: any[];
    if (requestedIds.length > 0) {
      const placeholders = requestedIds.map(() => '?').join(', ');
      rows = this.db.prepare(
        'SELECT l.id FROM leads l LEFT JOIN lead_embedding_map m ON m.lead_id = l.id ' +
        'WHERE l.deleted_at IS NULL AND m.lead_id IS NULL AND l.id IN (' + placeholders + ') ' +
        'ORDER BY l.created_at ASC LIMIT ' + safeLimit
      ).all(...requestedIds);
    } else {
      rows = this.db.prepare(
        'SELECT l.id FROM leads l LEFT JOIN lead_embedding_map m ON m.lead_id = l.id ' +
        'WHERE l.deleted_at IS NULL AND m.lead_id IS NULL ORDER BY l.created_at ASC LIMIT ' + safeLimit
      ).all();
    }
    return rows.map(row => this.getLeadById(String(row.id))).filter((lead): lead is Lead => Boolean(lead));
  }

  countLeadsMissingEmbeddings(): number {
    const row = this.db.prepare(
      'SELECT COUNT(*) AS total FROM leads l LEFT JOIN lead_embedding_map m ON m.lead_id = l.id ' +
      'WHERE l.deleted_at IS NULL AND m.lead_id IS NULL'
    ).get();
    return Number(row?.total || 0);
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

  updateLead(id: string, updates: Partial<any>): boolean {
    const fields: string[] = [];
    const values: any[] = [];

    if (updates.email !== undefined) { fields.push('email = ?'); values.push(updates.email); }
    if (updates.phone !== undefined) { fields.push('phone = ?'); values.push(updates.phone); }
    if (updates.website !== undefined) { fields.push('website = ?'); values.push(updates.website); }
    if (updates.address !== undefined) { fields.push('address = ?'); values.push(updates.address); }
    if (updates.latitude !== undefined) { fields.push('latitude = ?'); values.push(updates.latitude); }
    if (updates.longitude !== undefined) { fields.push('longitude = ?'); values.push(updates.longitude); }
    if (updates.name !== undefined) { fields.push('name = ?'); values.push(updates.name); }
    if (updates.description !== undefined) { fields.push('description = ?'); values.push(updates.description); }

    if (fields.length === 0) return false;

    values.push(id);
    const stmt = this.db.prepare(`
      UPDATE leads SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?
    `);

    try {
      const updateLeadTransaction = this.db.transaction(() => {
        const info = stmt.run(...values);
        if (info.changes <= 0) return false;

        const row = this.db.prepare('SELECT id, name, address, description, deleted_at FROM leads WHERE id = ?').get(id);
        this.db.prepare('DELETE FROM leads_fts WHERE lead_id = ?').run(id);
        if (row && row.deleted_at === null) {
          this.db.prepare(`
            INSERT INTO leads_fts (name, address, description, lead_id)
            VALUES (?, ?, ?, ?)
          `).run(row.name, row.address ?? '', row.description ?? '', row.id);
        }
        this.deleteLeadEmbedding(id);
        return true;
      });

      return updateLeadTransaction();
    } catch (e) {
      console.error('Error updating lead:', e);
      return false;
    }
  }

  deleteLead(id: string): boolean {
    const stmt = this.db.prepare('UPDATE leads SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?');
    try {
      const deleteLeadTransaction = this.db.transaction(() => {
        const info = stmt.run(id);
        if (info.changes <= 0) return false;
        this.db.prepare('DELETE FROM leads_fts WHERE lead_id = ?').run(id);
        this.deleteLeadEmbedding(id);
        return true;
      });
      return deleteLeadTransaction();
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
      INSERT INTO research_tasks (id, query, location, category, max_leads, status, created_at, updated_at)
      VALUES (@id, @query, @location, @category, @maxLeads, 'pending', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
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

  updateResearchTaskStatus(
    id: string,
    status: 'pending' | 'processing' | 'completed' | 'failed',
    results?: unknown,
    errorMessage?: string
  ): boolean {
    const hasResults = results !== undefined;
    const resultsJson = hasResults ? JSON.stringify(results) : null;
    const stmt = this.db.prepare(`
      UPDATE research_tasks
      SET status = ?,
          results_json = CASE WHEN ? = 1 THEN ? ELSE results_json END,
          last_error = CASE
            WHEN ? IS NOT NULL THEN ?
            WHEN ? = 'completed' THEN NULL
            ELSE last_error
          END,
          updated_at = CURRENT_TIMESTAMP,
          completed_at = CASE WHEN ? IN ('completed', 'failed') THEN CURRENT_TIMESTAMP ELSE NULL END,
          started_at = CASE WHEN ? = 'processing' THEN COALESCE(started_at, CURRENT_TIMESTAMP) WHEN ? IN ('pending', 'completed', 'failed') THEN NULL ELSE started_at END,
          lease_expires_at = CASE WHEN ? IN ('pending', 'completed', 'failed') THEN NULL ELSE lease_expires_at END
      WHERE id = ?
    `);

    try {
      const info = stmt.run(
        status,
        hasResults ? 1 : 0,
        resultsJson,
        errorMessage || null,
        errorMessage || null,
        status,
        status,
        status,
        status,
        status,
        id
      );
      return info.changes > 0;
    } catch (e) {
      console.error('Error updating research task:', e);
      return false;
    }
  }

  claimNextResearchTask(leaseSeconds: number = 120): { id: string; attemptCount: number } | undefined {
    const safeLeaseSeconds = Math.min(3600, Math.max(30, Math.floor(leaseSeconds)));
    const now = new Date();
    const leaseExpiresAt = new Date(now.getTime() + safeLeaseSeconds * 1000).toISOString();
    const claim = this.db.transaction(() => {
      const row = this.db.prepare(
        "SELECT id, attempt_count FROM research_tasks WHERE status = 'pending' ORDER BY created_at ASC LIMIT 1"
      ).get() as { id: string; attempt_count: number } | undefined;
      if (!row) return undefined;
      const result = this.db.prepare(`
        UPDATE research_tasks
        SET status = 'processing',
            started_at = ?,
            lease_expires_at = ?,
            attempt_count = attempt_count + 1,
            updated_at = CURRENT_TIMESTAMP,
            completed_at = NULL,
            last_error = NULL
        WHERE id = ? AND status = 'pending'
      `).run(now.toISOString(), leaseExpiresAt, row.id);
      if (result.changes !== 1) return undefined;
      return { id: String(row.id), attemptCount: Number(row.attempt_count || 0) + 1 };
    });
    return claim.immediate();
  }

  renewResearchTaskLease(id: string, leaseSeconds: number = 120): boolean {
    const safeLeaseSeconds = Math.min(3600, Math.max(30, Math.floor(leaseSeconds)));
    const leaseExpiresAt = new Date(Date.now() + safeLeaseSeconds * 1000).toISOString();
    const result = this.db.prepare(
      "UPDATE research_tasks SET lease_expires_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'processing'"
    ).run(leaseExpiresAt, id);
    return result.changes === 1;
  }

  recoverExpiredResearchTasks(
    maxAttempts: number = 3,
    now: string = new Date().toISOString()
  ): { requeued: number; failed: number } {
    const safeMaxAttempts = Math.min(10, Math.max(1, Math.floor(maxAttempts)));
    const recover = this.db.transaction(() => {
      const requeued = this.db.prepare(`
        UPDATE research_tasks
        SET status = 'pending',
            started_at = NULL,
            lease_expires_at = NULL,
            completed_at = NULL,
            last_error = 'Worker lease expired; task requeued',
            updated_at = CURRENT_TIMESTAMP
        WHERE status = 'processing'
          AND (lease_expires_at IS NULL OR lease_expires_at <= ?)
          AND attempt_count < ?
      `).run(now, safeMaxAttempts);
      const failed = this.db.prepare(`
        UPDATE research_tasks
        SET status = 'failed',
            started_at = NULL,
            lease_expires_at = NULL,
            completed_at = CURRENT_TIMESTAMP,
            last_error = 'Worker lease expired after maximum attempts',
            updated_at = CURRENT_TIMESTAMP
        WHERE status = 'processing'
          AND (lease_expires_at IS NULL OR lease_expires_at <= ?)
          AND attempt_count >= ?
      `).run(now, safeMaxAttempts);
      return { requeued: requeued.changes, failed: failed.changes };
    });
    return recover.immediate();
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
    updated_at?: string | null;
    started_at?: string | null;
    lease_expires_at?: string | null;
    attempt_count?: number;
    last_error?: string | null;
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
    updated_at?: string | null;
    started_at?: string | null;
    lease_expires_at?: string | null;
    attempt_count?: number;
    last_error?: string | null;
  }[] {
    const stmt = this.db.prepare(`
      SELECT * FROM research_tasks
      WHERE status = 'pending'
      ORDER BY created_at ASC
      LIMIT ?
    `);
    return stmt.all(limit);
  }

  reserveProviderUsageBudget(provider: string, endpoint: string, date: string, amount: number, limit: number): boolean {
    const dateStr = date || new Date().toISOString().split('T')[0];
    const safeAmount = Math.max(1, Math.floor(amount));
    const safeLimit = Math.max(0, Math.floor(limit));
    if (safeAmount > safeLimit) return false;

    const reserve = this.db.transaction(() => {
      const row = this.db.prepare(
        'SELECT COALESCE(SUM(count), 0) AS total FROM provider_usage WHERE provider = ? AND date = ?'
      ).get(provider, dateStr);
      const used = Number(row?.total || 0);
      if (used + safeAmount > safeLimit) return false;

      this.db.prepare(`
        INSERT INTO provider_usage (provider, endpoint, count, date)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(provider, endpoint, date) DO UPDATE SET count = count + excluded.count
      `).run(provider, endpoint, safeAmount, dateStr);
      return true;
    });
    return reserve.immediate();
  }

  incrementProviderUsage(provider: string, endpoint: string, date?: string, amount: number = 1): void {
    const dateStr = date || new Date().toISOString().split('T')[0];
    const safeAmount = Math.max(1, Math.floor(amount));
    const stmt = this.db.prepare(`
      INSERT INTO provider_usage (provider, endpoint, count, date)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(provider, endpoint, date) DO UPDATE SET count = count + excluded.count
    `);
    stmt.run(provider, endpoint, safeAmount, dateStr);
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
      const stmt = this.db.prepare('SELECT COUNT(*) as count FROM quota_reservations WHERE model_name = ? AND timestamp >= ? AND timestamp < ?');
      const result = stmt.get(modelName, startOfUTDDay, endOfDay);
      return result?.count || 0;
    } else {
      const stmt = this.db.prepare('SELECT COUNT(*) as count FROM quota_reservations WHERE timestamp >= ? AND timestamp < ?');
      const result = stmt.get(startOfUTDDay, endOfDay);
      return result?.count || 0;
    }
  }

  private isFreeModel(modelName: string): boolean {
    const modelInfo = this.getModelInfo(modelName);
    return modelInfo?.is_free === 1;
  }

  reserveQuotaSlotAtomic(modelName: string): boolean {
    const modelInfo = this.getModelInfo(modelName);
    if (!modelInfo || !modelInfo.is_free) {
      return false;
    }

    const now = Date.now();
    const startOfDay = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate())).getTime();
    const endOfDay = startOfDay + 86400000;
    const perMinuteCutoff = now - 60000;

    try {
      const reservationFn = this.db.transaction((_modelName: string, _now: number, _startOfDay: number, _endOfDay: number, _perMinuteCutoff: number) => {
        // For free models, quota is shared across all free models
        const dailyStmt = this.db.prepare('SELECT COUNT(*) as count FROM quota_reservations WHERE timestamp >= ? AND timestamp < ?');
        const dailyResult = dailyStmt.get(_startOfDay, _endOfDay);
        const dailyCount = dailyResult?.count || 0;

        if (dailyCount >= 50) {
          return false;
        }

        const perMinuteStmt = this.db.prepare('SELECT COUNT(*) as count FROM quota_reservations WHERE timestamp > ? AND timestamp <= ?');
        const perMinuteResult = perMinuteStmt.get(_perMinuteCutoff, _now);
        const perMinuteCount = perMinuteResult?.count || 0;

        if (perMinuteCount >= 20) {
          return false;
        }

        const insertStmt = this.db.prepare('INSERT INTO quota_reservations (id, model_name, timestamp) VALUES (?, ?, ?)');
        const info = insertStmt.run(`${_modelName}-${_now}-${Math.random()}`, _modelName, _now);
        return info.changes > 0;
      });

      const result = reservationFn(modelName, now, startOfDay, endOfDay, perMinuteCutoff);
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

    // For free models, quota is shared across all free models
    const isFree = modelInfo.is_free === 1;
    const usedToday = isFree ? this.countReservationsTodayUTC() : 0;
    const dailyLimit = isFree ? 50 : modelInfo.daily_limit;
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