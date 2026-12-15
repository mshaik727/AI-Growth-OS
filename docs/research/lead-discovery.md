# Lead Discovery

## Overview

Lead discovery uses a multi-stage pipeline to identify, extract, and qualify potential leads from discovered content.

## Discovery Pipeline

```
Source Content
      │
      ▼
┌─────────────┐
│  Initial    │
│  Extraction │
└─────┬───────┘
      │
      ▼
┌─────────────┐
│  Entity     │
│  Detection  │
└─────┬───────┘
      │
      ▼
┌─────────────┐
│  Validation │
│  (Gemma)    │
└─────┬───────┘
      │
      ▼
┌─────────────┐
│  Enrichment │
│  (Context)  │
└─────┬───────┘
      │
      ▼
┌─────────────┐
│  Scoring    │
│  & Ranking  │
└─────┬───────┘
      │
      ▼
   Lead Candidates
```

## Entity Types

### Contact Information

| Type | Patterns | Examples |
|------|----------|------------|
| Person Name | `First Last`, `Dr. First`, `Mr./Ms. Last` | "John Smith", "Dr. Jane Doe" |
| Email | Standard email format | "john@example.com" |
| Phone | Various formats with country codes | "+1-555-123-4567", "(555) 123-4567" |
| Company | Business entity names | "Acme Corp", "Tech Solutions Inc" |
| Title | Professional roles | "CEO", "CTO", "Director of Marketing" |

### Extracted Structure

```typescript
interface LeadCandidate {
  id?: string;
  name?: string;
  email?: string;
  phone?: string;
  company?: string;
  title?: string;
  source_url: string;
  extracted_content: string;
  confidence: number;
  verification_status?: 'pending' | 'verified' | 'rejected';
  created_at?: string;
}
```

## Extraction Methods

### Method 1: Pattern Matching

```typescript
function extractByEmailPattern(content: string): LeadCandidate[] {
  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  const matches = content.match(emailRegex) || [];

  return matches.map(email => ({
    email,
    source_url: currentUrl,
    confidence: 0.8,
    extracted_content: content.substring(0, 500)
  }));
}
```

### Method 2: AI Analysis

```typescript
function extractWithQwen(content: string): LeadCandidate[] {
  return qwen.extract({
    system: `You are a lead extraction specialist. Extract contact information
             from the provided content. Return JSON array with name, email,
             phone, company, and title if available.`,
    user: content
  });
}
```

### Method 3: Structured Data (Documentation Only)

```typescript
// extractFromStructuredData: Documentation-only function signature.
// Parses HTML for contact sections, JSON-LD for organizational data,
// and vCards/other contact formats. No src/ implementation exists.
// TODO: Implement or remove if not needed.
function extractFromStructuredData(content: string): LeadCandidate[] {
  // Parse HTML for contact sections
  // Parse JSON-LD for organizational data
  // Parse vCards and other contact formats
}
```
```

## Validation Process

### Gemma Verification

```typescript
function validateLead(lead: LeadCandidate): ValidationResult {
  return gemma.verify({
    system: `Validate that this lead appears to be legitimate and not spam/bot.
             Check for: fake names, disposable email domains, invalid phone formats.
             Return confidence score 0-1.`,
    lead: lead
  });
}
```

### Validation Criteria

| Criterion | Red Flag | Acceptable |
|-----------|----------|------------|
| Email Domain | throwaway domains (10minutemail) | corporate domains |
| Name Format | obvious spam patterns | realistic names |
| Phone Format | invalid or spam numbers | standard formats |
| Company Name | generic spam terms | recognizable names |

## Enrichment

### Context Addition

```typescript
async function enrichLead(lead: LeadCandidate): Promise<EnrichedLead> {
  // Get additional context from source page
  const pageData = await getPagedata(lead.source_url);

  return {
    ...lead,
    job_title: pageData.title,
    company_website: pageData.domain,
    social_links: await findSocialProfiles(lead),
    industry: await classifyIndustry(lead.company),
    company_size: await estimateCompanySize(lead.company)
  };
}
```

### Industry Classification

```typescript
function classifyIndustry(companyName: string): string {
  return qwen.classify({
    system: 'Classify company into industry category.',
    input: companyName
  });
}
```

## Scoring Algorithm

### Confidence Factors

```typescript
function calculateLeadScore(lead: LeadCandidate): number {
  let score = 0;

  // Email present (+0.3)
  if (lead.email) score += 0.3;

  // Phone present (+0.15)
  if (lead.phone) score += 0.15;

  // Name present (+0.15)
  if (lead.name) score += 0.15;

  // Company present (+0.1)
  if (lead.company) score += 0.1;

  // Title present (+0.1)
  if (lead.title) score += 0.1;

  // Gemma verification (+0.15, 0-1)
  if (lead.verification_status === 'verified') score += 0.15;

  return Math.min(score, 1);
}
```

### Lead Quality Tiers

| Score Range | Quality | Action |
|-------------|---------|--------|
| 0.8 - 1.0 | Premium | Immediate follow-up |
| 0.5 - 0.8 | Good | Secondary follow-up |
| 0.2 - 0.5 | Fair | Low priority |
| 0.0 - 0.2 | Poor | Reject |

## Database Storage

### Schema

```sql
CREATE TABLE leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_url TEXT NOT NULL,
  name TEXT,
  email TEXT,
  phone TEXT,
  company TEXT,
  title TEXT,
  confidence REAL,
  verification_status TEXT DEFAULT 'pending',
  industry TEXT,
  company_size TEXT,
  social_links TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### Batch Insertion

```typescript
function storeLeads(leads: LeadCandidate[]) {
  const stmt = db.prepare(`
    INSERT INTO leads
    (source_url, name, email, phone, company, title, confidence, verification_status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const transaction = db.transaction((leads: LeadCandidate[]) => {
    for (const lead of leads) {
      stmt.run(
        lead.source_url,
        lead.name,
        lead.email,
        lead.phone,
        lead.company,
        lead.title,
        lead.confidence,
        lead.verification_status || 'pending'
      );
    }
  });

  transaction(leads);
}
```

## Deduplication

### Fuzzy Matching

```typescript
function isDuplicate(lead1: LeadCandidate, lead2: LeadCandidate): boolean {
  // Email exact match
  if (lead1.email && lead2.email && lead1.email === lead2.email) {
    return true;
  }

  // Name + Company fuzzy match
  if (lead1.name && lead2.name && lead1.company === lead2.company) {
    const similarity = calculateSimilarity(lead1.name, lead2.name);
    if (similarity > 0.85) return true;
  }

  return false;
}
```

## Pipeline Integration

### Full Discovery Cycle

```typescript
async function discoverLeads(urls: string[]): Promise<LeadCandidate[]> {
  const allLeads: LeadCandidate[] = [];

  for (const url of urls) {
    // 1. Validate URL
    const validatedUrl = await validateUrl(url);

    // 2. Crawl with SSRF protection
    const crawlResult = await crawlPage(validatedUrl);

    // 3. Extract leads
    const extractedLeads = extractLeads(crawlResult);

    // 4. Validate each lead
    const validatedLeads = await Promise.all(
      extractedLeads.map(async lead => ({
        ...lead,
        verification_status: await validateLead(lead)
      }))
    );

    // 5. Add to results
    allLeads.push(...validatedLeads);
  }

  // 6. Deduplicate
  return deduplicateLeads(allLeads);
}
```

## Quality Control

### Verification Dashboard

```typescript
interface LeadVerificationReport {
  total_leads: number;
  verified: number;
  rejected: number;
  average_confidence: number;
  industries_found: Record<string, number>;
  common_errors: string[];
}
```

### Manual Review Queue (Documentation Only)

Leads with confidence 0.5-0.8 are flagged for manual review:

```typescript
// getReviewQueue: Documentation-only function signature.
// Queries leads DB for confidence 0.5-0.8 with pending verification_status.
// No src/ implementation exists.
// TODO: Implement or remove if not needed.
function getReviewQueue(): LeadCandidate[] {
  return db.prepare(`
    SELECT * FROM leads
    WHERE confidence BETWEEN 0.5 AND 0.8
    AND verification_status = 'pending'
    ORDER BY created_at DESC
    LIMIT 100
  `).all();
}
```

## Export Formats

### CSV Export

```typescript
function exportToCsv(leads: LeadCandidate[]): string {
  const headers = ['Name', 'Email', 'Phone', 'Company', 'Title', 'Confidence'];
  const rows = leads.map(lead => [
    lead.name || '',
    lead.email || '',
    lead.phone || '',
    lead.company || '',
    lead.title || '',
    lead.confidence
  ]);

  return [headers, ...rows].map(row => row.join(',')).join('\n');
}
```

### CRM Import

```typescript
function exportForCRM(leads: LeadCandidate[]): CRMLead[] {
  return leads.map(lead => ({
    first_name: extractFirstName(lead.name),
    last_name: extractLastName(lead.name),
    email: lead.email,
    phone: lead.phone,
    company: lead.company,
    title: lead.title,
    source: lead.source_url,
    confidence: lead.confidence
  }));
}
```