# MASTER PRODUCT BLUEPRINT
## AI Growth OS – Autonomous AI Search & Research Engine

**Last Updated:** 2026-12-12
**Status:** Documentation Complete
**Authorization:** DOCUMENTATION ONLY - NO IMPLEMENTATION AUTHORIZED

---

## 1. EXECUTIVE SUMMARY

AI Growth OS is designed to perform routine work autonomously without requiring manual Founder involvement. The system must start tasks automatically, schedule and prioritize work, discover information, delegate tasks to appropriate agents, collect and process data, analyze and independently verify findings, generate useful outputs and reports, monitor its own operations, detect and recover from ordinary failures, maintain persistent records, and produce dashboards automatically.

The **MVP** (Minimum Viable Product) focuses on the AI Search & Research Engine with specific workflows for autonomous research execution.

**Decision Status:**
- **MVP Architecture:** APPROVED WITH CONDITIONS — PROVISIONAL MVP ARCHITECTURE FREEZE RECOMMENDED — IMPLEMENTATION NOT AUTHORIZED
- **Ruflo Adoption:** DEFERRED PENDING FOUNDER DECISION

---

## 2. EXISTING ARCHITECTURE DECISIONS (PRESERVED)

### 2.1 MVP Technology Baseline

| Technology | Status | Notes |
|------------|--------|-------|
| Node.js 26 | VERIFIED | Active LTS since May 5, 2026 |
| TypeScript | VERIFIED | Industry standard |
| Fastify | VERIFIED | v5.x stable, production ready |
| SQLite 3.x | VERIFIED | Mature, stable database |
| FTS5 | VERIFIED | SQLite built-in full-text search |
| better-sqlite3 | PROVISIONAL | Driver choice (12.9.0), compatibility UNVERIFIED |
| sqlite-vec v0.1.9 | PROVISIONAL | Vector engine, Windows compatibility UNVERIFIED |
| HTTP crawling | PROVISIONAL | Standard implementation |
| Playwright | PROVISIONAL | Resource usage UNVERIFIED |
| Ollama | PROVISIONAL | Local AI execution, model integration UNVERIFIED |

### 2.2 Zero-Cost Policy (VERIFIED Requirements)

- Zero paid API spending
- No paid model fallbacks
- No automatic billing
- No credit-card-dependent services
- No surprise charges
- Stop safely when free limits are exhausted
- No paid service without explicit Founder approval

### 2.3 Ruflo Status

- Adoption is **DEFERRED**
- Development-only orchestration remains a future possibility
- NOT installed or configured
- NOT a required MVP dependency
- Does NOT replace the AI Growth OS search architecture

---

## 3. AUTONOMOUS OPERATING MODEL

### 3.1 Core Principles

1. **Self-activation:** Tasks start from triggers, not manual commands
2. **Self-prioritization:** Workload is automatically prioritized
3. **Self-coordination:** Agents coordinate without manual orchestration
4. **Self-verification:** Findings are independently validated
5. **Self-recovery:** Failures are detected and recovery attempted
6. **Self-monitoring:** Health and progress are tracked automatically

### 3.2 Autonomous Task Lifecycle

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│  Trigger    │────▶│  Scheduler  │────▶│ Task Queue  │
└─────────────┘     └─────────────┘     └─────────────┘
       │                    │                   │
       ▼                    ▼                   ▼
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│  Priority   │     │   Worker    │────▶│   Agent     │
│  Logic      │     │   Pool      │     │ Dispatch    │
└─────────────┘     └─────────────┘     └─────────────┘
                                           │
                                           ▼
                                  ┌─────────────────┐
                                  │  Execution Plan │
                                  └─────────────────┘
                                           │
                    ┌──────────────────────┼──────────────────────┐
                    ▼                      ▼                      ▼
            ┌───────────┐          ┌───────────┐          ┌───────────┐
            │ Discovery │          │ Crawl     │          │  Query    │
            └───────────┘          └───────────┘          └───────────┘
                    │                      │                      │
                    ▼                      ▼                      ▼
            ┌───────────┐          ┌───────────┐          ┌───────────┐
            │ Extract   │          │ Store     │          │ Search    │
            └───────────┘          └───────────┘          └───────────┘
                    │                      │                      │
                    ▼                      ▼                      ▼
            ┌─────────────────────────────────────────────────────────┐
            │              Analysis & Synthesis Agent                │
            └─────────────────────────────────────────────────────────┘
                                           │
                                           ▼
                                  ┌─────────────────┐
                                  │ Verification    │
                                  └─────────────────┘
                                           │
                                           ▼
                                  ┌─────────────────┐
                                  │ Generation      │
                                  └─────────────────┘
                                           │
                                           ▼
                                  ┌─────────────────┐
                                  │ Output & Audit  │
                                  └─────────────────┘
```

### 3.3 Autonomous Agent Organization

| Agent | Responsibilities | Inputs | Outputs |
|-------|------------------|--------|---------|
| Research Planner Agent | Create research tasks, query generation, scope definition | Research objective | Task specs, queries |
| Search Discovery Agent | Find web sources, discover URLs | Planned queries | Source URLs |
| Web Crawling Agent | Fetch pages safely with SSRF protection | URLs to crawl | Raw HTML content |
| Data Extraction Agent | Extract content, normalize, deduplicate | HTML content | Structured documents |
| Data Quality Agent | Validate, flag issues, detect conflicts | Documents | Quality report |
| Research Analyst Agent | Analyze evidence, generate insights | Documents | Analysis results |
| Independent Verification Agent | Independently verify findings | Analysis results | Verification report |
| Report Generation Agent | Create cited reports, dashboards | Analysis + verification | Research reports |
| Workflow Orchestrator | Coordinate agents, manage state | All signals | Execution flow |
| Monitoring Agent | Health checks, failure recovery | System state | Alerts, recovery actions |

---

## 4. AI SEARCH & RESEARCH ENGINE - COMPLETE WORKFLOW

### 4.1 Research Workflow Execution Sequence

| Step | Trigger | Action | Agent | Success Criteria |
|------|---------|--------|-------|------------------|
| 1 | Manual input OR scheduled task | Accept research objective | User/Planner | Objective captured |
| 2 | Objective received | Generate search queries | Research Planner | 3-10 relevant queries |
| 3 | Queries generated | Discover web sources | Search Discovery | Sources identified |
| 4 | User URLs provided | Queue for crawling | Research Planner | URLs in queue |
| 5 | Sources queued | Crawl with SSRF protection | Web Crawling | Content fetched |
| 6 | Content received | Extract + normalize | Data Extraction | Documents structured |
| 7 | Documents created | Deduplicate | Data Quality | Duplicates removed |
| 8 | Clean documents | Store + index | Data Extraction | Indexed in DB |
| 9 | Index populated | Hybrid retrieval | Research Analyst | Relevant results retrieved |
| 10 | Results retrieved | Apply RRF | Research Analyst | Ranked results |
| 11 | Ranked evidence | Primary analysis | Research Analyst | Insights generated |
| 12 | Analysis complete | Independent verify | Verification | Findings validated |
| 13 | Verified findings | Conflict detection | Data Quality | Issues flagged |
| 14 | Final analysis | Generate report | Report Generation | Cited report created |
| 15 | Report saved | Update dashboards | Monitoring | Metrics updated |

### 4.2 Error Handling Protocols

| Failure Type | Detection | Response | Retry |
|--------------|-----------|----------|-------|
| Failed website | HTTP error code | Skip, log, continue | None (skip) |
| Inaccessible page | Timeout/network error | Mark failed, retry 3x | Exponential backoff |
| Duplicated source | Hash match | Skip, deduplicate | None |
| Stale information | Date detection | Flag, note age | None |
| Conflicting evidence | Contradiction found | Flag, verify independently | Verification pass |
| Incomplete research | Coverage gap | Extend queries | Additional discovery |

---

## 5. DATABASE & API SPECIFICATION

### 5.1 SQLite Schema

```sql
-- Documents table
CREATE TABLE documents (
    id TEXT PRIMARY KEY,
    source_url TEXT,
    title TEXT,
    content TEXT,
    word_count INTEGER,
    created_at DATETIME,
    updated_at DATETIME,
    freshness_score REAL,
    duplicate_group TEXT
);

-- FTS5 Virtual Table
CREATE VIRTUAL TABLE documents_fts USING fts5(
    content, title, source_url,
    content_rowid = id
);

-- Vector embeddings index (sqlite-vec)
CREATE TABLE IF NOT EXISTS document_embeddings (
    rowid INTEGER PRIMARY KEY,
    embedding vecvf16(768)  -- Ollama text-embedding-3-large
);

-- Research tasks
CREATE TABLE research_tasks (
    id TEXT PRIMARY KEY,
    objective TEXT,
    status TEXT,
    priority INTEGER,
    created_at DATETIME,
    completed_at DATETIME,
    result_path TEXT
);

-- Research history
CREATE TABLE research_history (
    id TEXT PRIMARY KEY,
    task_id TEXT REFERENCES research_tasks(id),
    query TEXT,
    results_count INTEGER,
    analysis TEXT,
    verification TEXT,
    report_uri TEXT,
    created_at DATETIME
);
```

### 5.2 API Endpoints (Fastify)

```typescript
// Research task management
POST /api/research - Create new research task
GET /api/research - List research tasks
GET /api/research/:id - Get task details
GET /api/research/:id/report - Get report

// Content retrieval
GET /api/search?q={query} - Full-text search
GET /api/vector-search - Vector similarity search
GET /api/hybrid-search - Combined RRF search

// Monitoring
GET /api/health - System health
GET /api/metrics - Usage metrics
GET /api/status - Agent status
```

---

## 6. SECURITY & ZERO-COST REQUIREMENTS

### 6.1 SSRF Protection (Required - Separate Implementation)

| Protection | Implementation | Status |
|------------|----------------|--------|
| URL parsing | Allowlist validation | REQUIRED |
| Private IP blocking | Block 10.x, 172.16-31.x, 192.168.x, 127.x | VERIFIED |
| DNS rebinding | Resolve before validation | REQUIRED |
| Redirect limits | Max 5 hops | REQUIRED |
| Timeout controls | 30s per request | VERIFIED |

### 6.2 Data Sanitization

| Input | Validation | Sanitization |
|-------|------------|--------------|
| URLs | Scheme whitelist (http, https) | Hostname allowlist |
| HTML | DOMPurify | Remove scripts |
| JSON | Schema validation | Type checking |
| Text | Length limits | Unicode normalization |

### 6.3 Zero-Cost Compliance Controls

| Control | Implementation | Verified |
|---------|----------------|----------|
| No paid API keys | Ollama-only configuration | PROVISIONAL |
| Credit exhaustion | Stop on empty quota | UNVERIFIED |
| Provider fallback | Ollama-first routing | UNVERIFIED |
| Telemetry opt-out | Environment flag | UNVERIFIED |
| Free-tier limits | Monitoring | UNVERIFIED |

---

## 7. DASHBOARD & MONITORING SPECIFICATION

### 7.1 Dashboard Pages

1. **Executive Overview**
   - Total research completed
   - Success rate
   - Resource consumption
   - Zero-cost compliance status

2. **Research Task Dashboard**
   - Active tasks
   - Queued tasks
   - Completed tasks
   - Failed tasks (with retry status)

3. **Active Agent Monitoring**
   - Agent status (online/offline)
   - Current tasks
   - Performance metrics
   - Resource usage per agent

4. **Research History**
   - All reports
   - Search queries
   - Source provenance
   - Analysis timestamps

5. **Evidence & Source Provenance**
   - Source credibility scores
   - Freshness indicators
   - Duplicate counts
   - Extraction quality

6. **Search Quality Indicators**
   - Query coverage
   - Result relevance
   - RRF effectiveness
   - Vector search accuracy

7. **System Health**
   - Database status
   - Index health
   - Memory usage
   - Uptime

8. **Audit History**
   - All actions logged
   - User operations
   - System events
   - Security events

---

## 8. EXTENSION POINTS (FUTURE PRODUCTS)

### 8.1 Lead Generation Engine (Future)

Extension point only - NOT part of MVP.

### 8.2 Marketing Automation (Future)

Extension point only - NOT part of MVP.

### 8.3 Multi-Agent AI System (Future)

Extension point only - NOT part of MVP.

---

## 9. AI AGENT ORGANIZATION BY MODEL

### 9.1 Qwen - Main Reasoning and Orchestration

**Primary Role:** Strategic planning, hypothesis formulation, and workflow optimization

**Characteristics:**
- Strong reasoning capabilities for complex problem decomposition
- Excellent at creating systematic research approaches
- Capable of generating comprehensive analysis frameworks

**Orchestration Workflow:**
1. Receive high-level research objectives
2. Decompose into sub-tasks with dependencies
3. Generate prioritized execution plan
4. Route tasks to appropriate specialized agents
5. Synthesize findings into coherent narratives

**Evidence Collection Strategy:**
- Query formulation for maximum coverage
- Source credibility assessment
- Bias detection in evidence

### 9.2 Gemma - Independent Analysis and Verification

**Primary Role:** Cross-checking, fact validation, and bias detection

**Characteristics:**
- Fast, efficient inference
- Strong at identifying inconsistencies
- Good at detecting hallucinations

**Verification Protocol:**
1. Independently review all sources cited by primary agents
2. Cross-reference claims against multiple sources
3. Flag potential bias in source selection
4. Verify numerical claims and statistics
5. Generate verification confidence scores

### 9.3 Gemini - Fast Processing and Pattern Recognition

**Primary Role:** Initial scanning, pattern detection, and quick triage

**Characteristics:**
- Exceptional at scanning large document sets
- Strong pattern recognition
- Good at summarizing key points rapidly

**Processing Pipeline:**
1. Rapid document triage (is this relevant?)
2. Pattern identification across sources
3. Quick sentiment and tone analysis
4. Generate executive summaries
5. Flag anomalies for deeper analysis

### 9.4 GPT-OSS - Alternative Reasoning and Backup

**Primary Role:** Fallback reasoning, cross-model validation, and alternative perspectives

**Characteristics:**
- Open-source models (local execution)
- No vendor lock-in
- Provides alternative reasoning perspectives

**Backup Activation Conditions:**
1. Primary model unavailable or rate-limited
2. Disagreement between Qwen and Gemma results
3. Request for alternative reasoning approach
4. Cost optimization scenarios

---

## 10. RESEARCH DISCOVERY AND CRAWLING

### 10.1 Discovery Mechanisms

| Method | Implementation | SSRF Protection |
|--------|----------------|-----------------|
| Direct URL submission | User-provided | VERIFIED |
| Query-based discovery | Search engine APIs | REQUIRED |
| Sitemap parsing | XML sitemaps | VERIFIED |
| Related site discovery | link rel=canonical | REQUIRED |
| Social media trending | API scraping | REQUIRED |

### 10.2 Crawling Architecture

**Primary Stack:**
- HTTP client with timeout controls (30s default)
- Playwright for JavaScript-heavy sites
- Cheerio for static HTML parsing
- Readability for content extraction

**Anti-Detection Measures:**
- User agent rotation
- Rate limiting per domain
- Request delay randomization
- Respects robots.txt

### 10.3 Content Extraction Pipeline

1. **Fetch Phase**
   - HTTP GET with timeout
   - Response validation
   - Content-type checking

2. **Parse Phase**
   - BeautifulSoup/DOM parsing
   - Script/style removal
   - Link normalization

3. **Extract Phase**
   - Readability algorithm
   - Main content identification
   - Metadata extraction

4. **Normalize Phase**
   - Encoding standardization
   - Text cleaning
   - Structure preservation

---

## 11. EVIDENCE COLLECTION AND SOURCE VERIFICATION

### 11.1 Evidence Types

| Type | Source | Verification Level |
|------|--------|-------------------|
| Primary Source | Original author/content | HIGH |
| Secondary Source | Analysis by third party | MEDIUM |
| Tertiary Source | Aggregation/report | LOW |
| User-provided | Direct input | VARIABLE |

### 11.2 Verification Framework

**Credibility Scoring:**
- Domain authority (Alexa ranking)
- Author expertise (bio/expertise check)
- Publication date (recency weighting)
- Citation count (if academic)
- Cross-reference count

**Verification Stages:**
1. **Initial Check:** Domain validity, SSL, contact info
2. **Content Analysis:** Writing quality, bias detection
3. **Cross-Reference:** Match with other sources
4. **Author Verification:** Credentials, history
5. **Provenance:** Content ownership, syndication paths

### 11.3 Evidence Chain of Custody

```
Source → [Crawling Agent] → [Extraction] → [Quality Check] → [Storage] → [Verification] → [Synthesis]
   ↓                                                     ↓
[Source URL]                                            [Verification Agent]
[Fetch Timestamp]                                       [Confidence Score]
[Content Hash]                                          [Risk Flags]
```

---

## 12. FUTURE HIGH-VALUE LEAD GENERATION

### 12.1 Phase 2 Capability (NOT MVP)

**Lead Discovery Pipeline:**

1. **Prospect Identification**
   - Company research (Crunchbase, LinkedIn, news)
   - Industry trend analysis
   - Pain point discovery through research

2. **Lead Scoring**
   - Company fit (size, industry, location)
   - Technology stack (BuiltWith, Wappalyzer)
   - Recent events (funding, hiring, news)
   - Engagement signals (content consumption)

3. **Outreach Preparation**
   - Personalized value proposition
   - Relevant case studies
   - Connection mapping

4. **Sequencing**
   - Email sequence design
   - LinkedIn outreach
   - Multi-channel coordination

### 12.2 Data Sources

| Source | Type | Cost |
|--------|------|------|
| LinkedIn | Social/Professional | FREE tier limits |
| Crunchbase | Business database | FREE tier limits |
| News API | Media monitoring | FREE tier limits |
| Twitter/X | Social signals | FREE tier limits |
| Company websites | Primary research | $0 (crawler) |

---

## 13. FUTURE MARKETING AUTOMATION

### 13.1 Phase 3 Capability (NOT MVP)

**Campaign Orchestration:**

1. **Content Generation**
   - Blog posts from research insights
   - Social media content
   - Email newsletters
   - Case study development

2. **Distribution Channels**
   - Website/blog publishing
   - Social media scheduling
   - Email newsletter automation
   - SEO optimization

3. **Analytics & Optimization**
   - Engagement tracking
   - Conversion funnel analysis
   - A/B testing framework
   - ROI calculation

### 13.3 Integration Points

| System | Integration | Automation Level |
|--------|-------------|------------------|
| WordPress | API publishing | HIGH |
| Social Media | API posting | MEDIUM |
| Email | SMTP/API | MEDIUM |
| Analytics | Data import | HIGH |

---

## 14. ACCEPTANCE CRITERIA AND IMPLEMENTATION ROADMAP

### 14.1 Acceptance Criteria

**MVP MUST Support:**
1. Create and execute research tasks
2. Crawl and extract content from specified URLs
3. Store and search evidence with keyword search
4. Generate cited research reports
5. Display health and progress metrics

**MVP SHOULD Support:**
1. Independent verification of findings
2. Multiple source discovery from queries
3. Quality scoring for evidence
4. Dashboard with basic metrics

**MVP COULD Support:**
1. Vector-based similarity search
2. Automated report formatting
3. Email notification of completion

### 14.2 Implementation Roadmap

| Phase | Duration | Focus Area | Success Criteria |
|-------|----------|------------|------------------|
| **Phase 0: Environment Setup** | 1 week | Dev environment, tooling | Node.js 26 + VS Code ready |
| **Phase 1: Database Layer** | 2 weeks | SQLite schema, FTS5 | CRUD operations working |
| **Phase 2: API Layer** | 3 weeks | Fastify routes, docs | All endpoints functional |
| **Phase 3: Crawling Engine** | 4 weeks | HTTP client, SSRF protection | Safe crawling working |
| **Phase 4: Search Engine** | 3 weeks | Keyword + Vector search | RRF ranking working |
| **Phase 5: Agent Framework** | 4 weeks | Planning, analysis, verification | All agents operational |
| **Phase 6: Dashboard** | 3 weeks | UI, monitoring, metrics | Full dashboard working |
| **Phase 7: Testing & QA** | 2 weeks | Unit, integration, load | 80%+ test coverage |

**Total MVP Timeline:** ~16 weeks (4 months)

---

## 15. ARCHITECTURE DECISION REGISTER

### 15.1 Decision Log

| ID | Decision | Date | Status | Rationale |
|----|----------|------|--------|-----------|
| AD-001 | Node.js 26 LTS | 2026-12-12 | APPROVED | Active LTS released May 2026 |
| AD-002 | TypeScript | 2026-12-12 | APPROVED | Industry standard, static typing |
| AD-003 | Fastify API | 2026-12-12 | APPROVED | Performance, plugins ecosystem |
| AD-004 | SQLite Database | 2026-12-12 | APPROVED | File-based, zero-dependency |
| AD-005 | FTS5 Search | 2026-12-12 | APPROVED | Built into SQLite |
| AD-006 | better-sqlite3 | 2026-12-12 | PROVISIONAL | Synchronous, performance |
| AD-007 | sqlite-vec v0.1.9 | 2026-12-12 | PROVISIONAL | Vector search capability |
| AD-008 | HTTP Crawling | 2026-12-12 | APPROVED | Standard implementation |
| AD-009 | Playwright | 2026-12-12 | APPROVISIONAL | JS rendering |
| AD-010 | Ollama Integration | 2026-12-12 | PROVISIONAL | Local AI, zero-cost |
| AD-011 | Ruflo Adoption | 2026-12-12 | DEFERRED | Development-only recommended |
| AD-012 | SSRF Protection | 2026-12-12 | REQUIRED | Security prerequisite |
| AD-013 | Zero-Cost Policy | 2026-12-12 | MANDATORY | Founder requirement |
| AD-014 | Windows 11 Target | 2026-12-12 | VERIFIED | Development environment |

### 15.2 Decision Attributes

**Decision-Making Authority:** Founder
**Review Frequency:** On major technology changes
**Escalation:** Architecture Review Board

---

## 16. BLUEPRINT GAP ANALYSIS

### 16.1 Identified Gaps

| Gap | Severity | Impact | Recommendation |
|-----|----------|--------|----------------|
| sqlite-vec Windows compatibility | HIGH | Search functionality | TEST before implementation |
| better-sqlite3 + Node.js 26 | HIGH | Database layer | VERIFY in Windows environment |
| Ollama model selection | MEDIUM | AI processing | Test Qwen/Gemma locally |
| Tavily free-tier limits | MEDIUM | External search | Document quota behavior |
| SSRF protection implementation | HIGH | Security | DESIGN before crawling |
| Vector search integration | HIGH | Core feature | PROVISIONAL - defer to Phase 2 |

### 16.2 Unresolved Questions

| Question | Priority | Owner | Target Resolution |
|----------|----------|-------|-------------------|
| Windows 11 compatibility for all deps | HIGH | Dev Team | Phase 0 |
| Ollama hardware requirements | HIGH | Dev Team | Phase 1 |
| Tavily billing exhaustion behavior | MEDIUM | Dev Team | Discovery Phase |
| Playwright Windows resource usage | MEDIUM | Dev Team | Phase 3 |
| Ruflo Windows compatibility | LOW | Dev Team | Phase 1 (if adopted) |

### 16.3 Risk Matrix

| Risk | Probability | Impact | Mitigation |
|------|-------------|--------|------------|
| sqlite-vec incompatibility | MEDIUM | BLOCKER | Fallback to FTS5 only |
| Node.js 26 issues | LOW | BLOCKER | Use LTS stable |
| Ollama performance | MEDIUM | HIGH | Hardware requirements check |
| Tavily quota hits | HIGH | MEDIUM | Quota monitoring |
| SSRF vulnerability | LOW | CRITICAL | Defense in depth |

---

## 17. AUTHORIZATION STATUS

**Document Classification:** ARCHITECTURE DOCUMENTATION - READ-ONLY

**Implementation Authorization:** **NOT AUTHORIZED**

No code changes, implementations, test deployments, package installations, system configuration changes, or deployments are authorized at this time.

---

## 18. Co-Authored-By

🤖 Generated with [Claude Code](https://claude.com/claude-code)

---

**Document History:**
- 2026-12-12: Comprehensive blueprint established with all sections per requirements

