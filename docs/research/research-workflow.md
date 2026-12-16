# Research Workflow

## Overview

The research workflow in AI Growth OS follows a structured cycle: discovery, analysis, verification, and synthesis. This ensures thorough and reliable results.

## Workflow Stages

```
┌─────────────┐
│  Input      │
│  (Query)    │
└─────┬───────┘
      │
      ▼
┌─────────────┐
│  Discovery  │─────┐
│  (Crawl)    │     │
└─────┬───────┘     │
      │             │
      ▼             │
┌─────────────┐     │
│  Analysis   │     │
│  (Qwen)     │     │
└─────┬───────┘     │
      │             │
      ▼             │
┌─────────────┐     │
│  Verification│◄────┘
│  (Gemma)    │
└─────┬───────┘
      │
      ▼
┌─────────────┐
│  Synthesis  │
│  (Results)  │
└─────┬───────┘
      │
      ▼
┌─────────────┐
│  Storage    │
│  (Database) │
└─────────────┘
```

## Stage 1: Discovery

### URL Validation

```typescript
async function validateUrl(url: string): Promise<ValidatedUrl> {
  // Parse and normalize
  const parsed = new URL(url);

  // SSRF protection via DNS proxy
  await dnsProxy.resolveAllAddresses(parsed.hostname);

  // Verify protocol
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Invalid protocol');
  }

  return {
    url: parsed.toString(),
    hostname: parsed.hostname,
    protocol: parsed.protocol
  };
}
```

### Crawler Execution

```typescript
async function crawlPage(url: ValidatedUrl): Promise<CrawlResult> {
  // Start with DNS-validated proxy
  const proxy = await startDnsValidProxy();

  // Launch browser with proxy
  const browser = await playwright.chromium.launch({ proxy });

  // Navigate and extract
  const page = await browser.newPage();
  await page.goto(url.url);

  const content = await page.content();

  return {
    title: await page.title(),
    url: url.url,
    content: content,
    metadata: extractMetadata(content)
  };
}
```

## Stage 2: Analysis

### Qwen Analysis Pipeline

```typescript
function analyzeContent(crawlResult: CrawlResult): AnalysisResult {
  return qwen.analyze({
    system: `You are an expert analyst. Extract key information from the provided content.
             Return structured JSON with:
             - main_topics: list of key topics
             - key_figures: important numbers or stats
             - action_items: tasks or next steps
             - questions: unanswered questions`,
    user: crawlResult.content
  });
}
```

### Information Extraction Types

| Type | Output Format | Use Case |
|------|---------------|----------|
| Entity Extraction | `{"name": "...", "type": "...", "context": "..."}` | Company info, contacts |
| Topic Classification | `{"topics": ["a", "b", "c"]}` | Content categorization |
| Sentiment Analysis | `{"sentiment": "positive|neutral|negative", "score": 0-1}` | Feedback analysis |
| Summarization | `{"summary": "...", "length": "short|medium|long"}` | Content distillation |

## Stage 3: Verification

### Gemma Verification

```typescript
function verifyAnalysis(analysis: AnalysisResult, content: string) {
  return gemma.verify({
    system: `You are an independent fact checker. Verify the analysis against the source content.
             Return JSON with:
             - verified: boolean
             - accuracy_score: 0-1
             - discrepancies: list of issues
             - confidence_notes: explanation`,
    user: `Source: ${content}\nAnalysis: ${JSON.stringify(analysis)}`
  });
}
```

### Cross-Reference Checks

```typescript
async function crossReference(analysis: AnalysisResult) {
  const externalResults = await Promise.all(
    analysis.claims.map(claim => searchExternalSource(claim))
  );

  return gemma.corroborate({
    system: 'Verify claims against external sources.',
    claims: analysis.claims,
    externalEvidence: externalResults
  });
}
```

## Stage 4: Synthesis

### Result Consolidation

```typescript
function synthesizeResults(
  discovery: CrawlResult,
  analysis: AnalysisResult,
  verification: VerificationResult
): ResearchReport {
  const confidence = calculateConfidence(analysis, verification);

  return {
    source_url: discovery.url,
    title: discovery.title,
    summary: analysis.summary,
    key_findings: analysis.key_points,
    confidence: confidence,
    verification_notes: verification.discrepancies,
    raw_content_preview: discovery.content.substring(0, 1000)
  };
}
```

### Confidence Scoring

```typescript
function calculateConfidence(
  analysis: AnalysisResult,
  verification: VerificationResult
): number {
  const verificationComponent = verification.accuracy_score * 0.7;
  const completenessComponent = analysis.completeness * 0.3;

  return Math.round((verificationComponent + completenessComponent) * 100) / 100;
}
```

## Lead Discovery Extension

### Contact Information Extraction

```typescript
function extractLeads(researchReport: ResearchReport): LeadCandidate[] {
  return qwen.extract({
    system: `Extract contact information from the content.
             Look for: names, email addresses, phone numbers, company names, titles.
             Return JSON array of potential contacts.`,
    user: researchReport.raw_content_preview
  });
}
```

### Lead Validation

```typescript
function validateLeads(leads: LeadCandidate[]) {
  return gemma.validate({
    system: `Validate that these contacts appear legitimate.
             Check for common spam/bot indicators.
             Return confidence score for each.`,
    leads: leads
  });
}
```

## Data Store Integration

### Persistent Storage

```typescript
function storeResearch(report: ResearchReport) {
  db.prepare(`
    INSERT INTO research_results
    (source_url, title, summary, confidence, created_at)
    VALUES (?, ?, ?, ?, datetime('now'))
  `).run(report.source_url, report.title, report.summary, report.confidence);
}
```

## Workflow Parameters

### Configuration

```bash
# Discovery
MAX_CRAWL_DEPTH=3
REQUEST_TIMEOUT=10000
MAX_PAGES=10

# Analysis
MAX_ANALYSIS_TOKENS=4000
ANALYSIS_TEMPERATURE=0.3

# Verification
VERIFICATION_TEMPERATURE=0.1
MAX_VERIFICATION_TOKENS=2000

# Synthesis
CONFIDENCE_THRESHOLD=0.7
MIN_LEAD_CONFIDENCE=0.5
```

## Error Handling

### Retry Logic

```typescript
async function withRetry<T>(
  operation: () => Promise<T>,
  maxRetries: number = 3
): Promise<T> {
  let lastError: Error | undefined;

  for (let i = 0; i < maxRetries; i++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (i < maxRetries - 1) {
        await sleep(1000 * (i + 1)); // Exponential backoff
      }
    }
  }

  throw lastError;
}
```

### Partial Results

When verification fails:

```typescript
function handleVerificationFailure(
  analysis: AnalysisResult,
  error: Error
): PartialResearchReport {
  return {
    ...analysis,
    confidence: 0.5,
    warning: 'Verification incomplete - results unverified',
    error: error.message
  };
}
```

## Monitoring

### Workflow Metrics

- Discovery success rate
- Analysis completion time
- Verification agreement rate
- Final confidence distribution

### Logging

Structured logging captures:
- Source URL
- Processing stage
- Duration per stage
- Confidence scores
- Errors encountered

---

## Current crawler and worker behavior — 2026-12-17

The Playwright/browser flow described in earlier sections is historical and is not the current untrusted-page crawler. Current research tasks are persisted in SQLite and processed by the worker with claims, leases, retries and expired-lease recovery. The crawler uses DNS-validated, pinned HTTP(S) requests and enforces response-body limits during streaming before HTML parsing. It does not follow redirects and does not execute page JavaScript. It extracts server-delivered HTML only.

Research candidates are mapped from JSON-LD/Microdata, deduplicated, persisted as pending review, and accompanied by limited append-only evidence. Field-level evidence pointers, extractor version and explicit security-decision audit records remain incomplete. See [the current implementation reconciliation](../CURRENT_IMPLEMENTATION_RECONCILIATION.md).

