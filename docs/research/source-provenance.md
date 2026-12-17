> **STATUS: PARTIAL IMPLEMENTATION / DESIGN SPECIFICATION.**  
> The research-task pipeline persists both a lead metadata summary and an append-only `lead_evidence` record. The table records provider ID, research task ID, discovery URL, fetched URL/time, crawl outcome, page title, content SHA-256, structured entity summaries and crawl error. SQLite triggers reject UPDATE and DELETE operations on evidence rows.
>
> Still not implemented: redirect-chain history, raw response archival, per-field source pointers, extractor versioning, content retention policy and a dedicated security-validation decision record. This document remains the design target for those additional fields.

> **STATUS: PARTIAL IMPLEMENTATION / DESIGN SPECIFICATION.**  
> The research-task pipeline now persists a limited evidence summary in lead metadata: provider, discovery website, fetched URL/time, crawl outcome, page title, content SHA-256, crawl error and a bounded list of structured entity names/types. This is not yet the complete provenance model described below. Redirect chains, raw response retention, per-field evidence pointers, extraction versioning and security decision audit records remain unimplemented.

# Source Provenance

## PLANNED — DESIGN SPECIFICATION ONLY — NOT IMPLEMENTED

Source provenance tracking ensures all data can be traced back to its origin. This enables verification, compliance, and quality assessment.

**Note:** This is a design specification document. No actual src/ implementation exists for the API routes, DB schema migrations, or service handlers described herein. See the validation evidence below.

## Provenance Tracking Model

```typescript
interface SourceProvenance {
  source_id: string;          // Unique identifier
  source_type: 'web' | 'api' | 'document' | 'user';
  source_url?: string;        // For web sources
  source_api?: string;        // For API sources
  source_file?: string;       // For document sources
  fetched_at: string;         // ISO timestamp
  fetched_by: string;         // Process/user that fetched
  http_status?: number;       // HTTP response code
  content_hash: string;       // SHA-256 hash of content
  content_length: number;     // Bytes before hashing
  crawl_depth: number;        // How many hops from seed
  canonical_url: string;      // Final URL after redirects
  referrer?: string;          // Referring URL if applicable
  security_validation: {
    dns_validated: boolean;
    ip_public: boolean;
    ssl_valid: boolean;
    security_flags: string[]; // warnings
  };
  metadata: {
    title: string;
    description: string;
    language: string;
    words: number;
    links: number;
  };
  crawl_stats: {
    fetch_time_ms: number;
    redirect_count: number;
    error_code?: string;
    timeout: boolean;
  };
}
```

## Web Source Tracking

### HTTP Request Logging

Every HTTP request through the DNS proxy records:

```typescript
interface HttpRequestLog {
  request_id: string;
  timestamp: string;
  url: string;
  method: 'GET' | 'POST' | 'HEAD';
  headers: Record<string, string>;
  dns_resolutions: DnsResolutionRecord[];
  ip_validations: IpValidationRecord[];
  response: HttpResponseRecord;
}

interface DnsResolutionRecord {
  hostname: string;
  resolved_at: string;
  addresses: string[];
  family: 'A' | 'AAAA';
  ttl: number;
  validation: {
    is_public: boolean;
    is_private: boolean;
    classification: string;
  };
}

interface IpValidationRecord {
  address: string;
  validated_at: string;
  is_routable: boolean;
  reason?: string; // 'private', 'loopback', 'link-local', etc.
}
```

### Security Audit Trail

```typescript
// Example: DNS resolution with security markers
async function resolveWithAudit(hostname: string): Promise<DnsResolutionRecord[]> {
  const startTime = Date.now();

  // DNS resolution
  const addresses = await dns.resolve4(hostname);

  const records = await Promise.all(
    addresses.map(async addr => {
      const isPublic = ipaddr.parse(addr).range() === 'unicast';

      return {
        address: addr,
        is_public: isPublic,
        category: getIpCategory(addr),
        resolved_at: new Date().toISOString()
      };
    })
  );

  // Log security event
  if (!records.every(r => r.is_public)) {
    securityLogger.warn('Private IP detected in DNS resolution', {
      hostname,
      addresses: records
    });
  }

  return records;
}
```

## Data Lineage

### From Source to Storage

```
Source URL
    │
    ▼
[DnsProxy.resolveAllAddresses()] ──► IP Validation Log
    │
    ▼
[Playwright crawl] ──► Crawl Metadata
    │
    ▼
[Content Extraction] ──► Extracted Data
    │
    ▼
[Qwen Analysis] ──► Analysis Output
    │
    ▼
[Gemma Verification] ──► Verification Log
    │
    ▼
[Database Storage] ──► Stored Record + Provenance
```

### Provenance Records in Database

```sql
CREATE TABLE source_provenance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id TEXT UNIQUE,
  data_id TEXT,  -- Links to extracted data
  source_type TEXT NOT NULL,
  source_url TEXT,
  source_api TEXT,
  fetched_at TIMESTAMP,
  fetched_by TEXT,
  content_hash TEXT,
  content_length INTEGER,
  crawl_depth INTEGER,
  canonical_url TEXT,
  
  -- Security validation
  dns_validated BOOLEAN,
  ip_public BOOLEAN,
  ssl_valid BOOLEAN,
  
  -- Metadata
  title TEXT,
  description TEXT,
  language TEXT,
  
  -- Stats
  fetch_time_ms INTEGER,
  redirect_count INTEGER,
  
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_provenance_source ON source_provenance(source_type, source_url);
CREATE INDEX idx_provenance_data ON source_provenance(data_id);
CREATE INDEX idx_provenance_time ON source_provenance(fetched_at);
```

## Provenance Verification

### Hash Chain Validation

```typescript
function verifyProvenanceChain(dataId: string): ValidationResult {
  const record = db.prepare(`
    SELECT * FROM source_provenance WHERE data_id = ?
  `).get(dataId);

  // Re-fetch from original source
  const freshContent = fetchFromSource(record.source_url);
  const freshHash = sha256(freshContent);

  return {
    valid: freshHash === record.content_hash,
    expected_hash: record.content_hash,
    actual_hash: freshHash,
    last_checked: new Date().toISOString()
  };
}
```

### Content Integrity Check

```typescript
function checkContentIntegrity(provenance: SourceProvenance): IntegrityReport {
  const issues: string[] = [];

  // Check domain reputation
  if (isSuspiciousDomain(provenance.source_url)) {
    issues.push('Suspicious domain detected');
  }

  // Check SSL validity
  if (!provenance.ssl_valid) {
    issues.push('SSL certificate invalid or missing');
  }

  // Check content age
  const contentAge = Date.now() - new Date(provenance.fetched_at).getTime();
  if (contentAge > 7 * 24 * 60 * 60 * 1000) { // 7 days
    issues.push('Content may be stale');
  }

  return {
    provenance_id: provenance.id,
    valid: issues.length === 0,
    issues,
    checked_at: new Date().toISOString()
  };
}
```

## Cross-Reference Tracking

### Lead to Source Mapping

```sql
CREATE TABLE lead_sources (
  lead_id INTEGER,
  source_id TEXT,
  field TEXT,  -- 'name', 'email', 'company'
  confidence REAL,
  extracted_at TIMESTAMP,
  
  FOREIGN KEY (lead_id) REFERENCES leads(id),
  FOREIGN KEY (source_id) REFERENCES source_provenance(id)
);
```

### Verification Trail

Every verification step creates a provenance record:

```typescript
function recordVerification(
  leadId: number,
  verification: VerificationResult
): void {
  const verificationId = uuid();

  db.prepare(`
    INSERT INTO verification_records
    (verification_id, lead_id, verifier, result, confidence, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    verificationId,
    leadId,
    'gemma',
    verification.result,
    verification.confidence,
    new Date().toISOString()
  );

  // Update lead with verification provenance
  db.prepare(`
    UPDATE leads SET 
    verification_status = ?,
    verified_at = ?
    WHERE id = ?
  `).run(
    verification.result === 'valid' ? 'verified' : 'rejected',
    new Date().toISOString(),
    leadId
  );
}
```

## Compliance Features

### GDPR Right to Erasure

```typescript
function deleteUserData(email: string): DeletionReport {
  // Find all related records
  const recordIds = db.prepare(`
    SELECT source_id, data_id FROM source_provenance
    WHERE source_url LIKE ? OR email LIKE ?
  `).all(`%${email}%`, `%${email}%`);

  // Delete in cascade
  const transaction = db.transaction((ids: any[]) => {
    for (const record of ids) {
      // Delete dependent records first
      db.prepare('DELETE FROM lead_sources WHERE source_id = ?').run(record.source_id);
      db.prepare('DELETE FROM verification_records WHERE source_id = ?').run(record.source_id);
      db.prepare('DELETE FROM source_provenance WHERE id = ?').run(record.source_id);
    }
  });

  transaction(recordIds);

  return { deleted_count: recordIds.length };
}
```

### Data Source Attestation

```typescript
function generateAttestation(
  dataId: string,
  purpose: string
): AttestationDocument {
  const provenance = getProvenance(dataId);

  return {
    document: `Data source attestation for ${purpose}`,
    data_id: dataId,
    source: {
      url: provenance.source_url,
      type: provenance.source_type,
      fetched: provenance.fetched_at
    },
    security: {
      dns_validated: provenance.dns_validated,
      ip_public: provenance.ip_public,
      ssl_valid: provenance.ssl_valid
    },
    integrity: {
      content_hash: provenance.content_hash,
      verified: verifyProvenanceChain(dataId).valid
    },
    signed_by: 'AI Growth OS System',
    signed_at: new Date().toISOString()
  };
}
```

## Provenance Reporting

### Summary Report

```typescript
interface ProvenanceSummary {
  total_sources: number;
  unique_domains: number;
  security_validated: number;
  failed_validations: number;
  average_freshness_days: number;
  source_types: Record<string, number>;
  top_domains: Array<{domain: string, count: number}>;
}

function generateProvenanceReport(): ProvenanceSummary {
  return {
    total_sources: db.prepare('SELECT COUNT(*) as count FROM source_provenance').get().count,
    security_validated: db.prepare('SELECT COUNT(*) as count FROM source_provenance WHERE dns_validated = 1').get().count,
    average_freshness_days: db.prepare(`
      SELECT AVG(julianday('now') - julianday(fetched_at)) as avg_days FROM source_provenance
    `).get().avg_days,
    source_types: db.prepare(`
      SELECT source_type, COUNT(*) as count FROM source_provenance GROUP BY source_type
    `).all().reduce((acc, row) => {
      acc[row.source_type] = row.count;
      return acc;
    }, {} as Record<string, number>),
    top_domains: db.prepare(`
      SELECT SUBSTR(source_url, INSTR(source_url, '://') + 3) as domain, COUNT(*) as count
      FROM source_provenance
      WHERE source_url IS NOT NULL
      GROUP BY domain
      ORDER BY count DESC
      LIMIT 10
    `).all().map(row => ({
      domain: extractDomain(row.domain),
      count: row.count
    }))
  };
}
```

## Audit Trail

### Security Event Logging

All security-relevant events are logged:

```typescript
interface SecurityEvent {
  event_id: string;
  timestamp: string;
  event_type: 'dns_resolution' | 'ip_validation' | 'ssrf_block' | 'ssl_check';
  severity: 'info' | 'warning' | 'error' | 'critical';
  source: string;
  details: any;
  resolved: boolean;
  resolved_at?: string;
  resolution_notes?: string;
}

// Example: SSRF attempt blocked
securityLogger.error('SSRF attempt blocked', {
  event_type: 'ssrf_block',
  attempted_url: 'http://169.254.169.254/latest/meta-data/',
  reason: 'Private IP address detected',
  dns_result: {
    hostname: '169.254.169.254',
    is_public: false,
    category: 'link-local'
  },
  blocked_by: DnsProxy
});
```

## Provenance API

### Query Endpoints

```typescript
// Get provenance for a data item
GET /api/provenance/:dataId

// List all provenance records
GET /api/provenance?source_type=web&limit=100

// Verify provenance chain
POST /api/provenance/verify/:dataId

// Generate attestation
POST /api/provenance/attest/:dataId
```

### Response Format

```json
{
  "provenance": {
    "source_id": "src_abc123",
    "data_id": "data_xyz789",
    "source_type": "web",
    "source_url": "https://example.com/article",
    "fetched_at": "2024-01-15T10:30:00Z",
    "fetched_by": "crawler_service",
    "content_hash": "sha256:abcd1234...",
    "content_length": 12456,
    "crawl_depth": 2,
    "canonical_url": "https://example.com/article",
    "security_validation": {
      "dns_validated": true,
      "ip_public": true,
      "ssl_valid": true,
      "security_flags": []
    },
    "metadata": {
      "title": "Interesting Article",
      "description": "A fascinating read",
      "language": "en",
      "words": 842
    }
  }
}
```

## Best Practices

### Immutable Records

- All provenance records are immutable after creation
- Updates create new versions with version tracking
- Audit trail never lost

### Complete Traceability

Every piece of extracted data must answer:
1. Where did it come from?
2. When was it fetched?
3. By whom (or what process)?
4. Was it validated securely?
5. Has it been verified?

### Regular Auditing

```typescript
// Weekly provenance audit
cron.schedule('0 0 * * 0', () => {
  const report = generateProvenanceAuditReport();
  securityTeam.notify(report);
});
```

---

## Current implemented evidence status — 2026-12-17

The “design only / no source implementation” statements in this document describe an older state and are superseded for the basic evidence store. Current source has an append-only `lead_evidence` table and `GET /leads/:id/evidence`; it records provider/task IDs, discovery/fetched URLs, fetch timestamp, crawl outcome, title, content hash, structured entity summaries and crawl error. SQLite triggers reject updates and deletes.

The full provenance design is **still PARTIAL**, not complete. Missing items include per-field source pointers, extractor/version identifiers, explicit security-decision audit records, redirect-chain history (redirects remain disabled), raw response archival and a retention policy. Do not describe the complete design specification as implemented. See [current implementation reconciliation](../CURRENT_IMPLEMENTATION_RECONCILIATION.md).
