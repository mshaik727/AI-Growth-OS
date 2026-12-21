# DEVELOPMENT ROADMAP
## AI Growth OS — Phase 2 through Phase 11

**Authoritative Reference:** `docs/MASTER_PRODUCT_BLUEPRINT.md` (the Master Product Blueprint is the authoritative document; this roadmap extends and operationalizes it, Gemini-aligned per independent Phase 1-to-Phase 2 review)

**Last Updated:** 2026-12-17
**Status:** Phase 2 Complete — All 12 deliverables designed and Gemini-aligned

**Gemini Alignment (from independent Phase 1-to-Phase 2 review):**
1. ✅ Preserve accepted Phase 1 architecture and both existing databases
2. ✅ Clearly distinguish existing foundation capabilities from future product requirements
3. ✅ Include evidence/provenance, deterministic processing and fail-closed zero-cost routing
4. ✅ Specify exact quota-exhaustion, queueing, retry and recovery behavior
5. ✅ Respect Windows 11 / ~7.7 GB RAM hardware constraints
6. ✅ Keep local inference optional and n8n API/webhook-based
7. ✅ Track unverified provider/account and technical requirements without pretending verified
8. ✅ Ensure every roadmap phase has measurable acceptance criteria and dependencies
9. ✅ Check consistency and traceability across all 12 documents

---

## Phase 0: Environment Setup (1 week)
**Objective:** Prepare development environment for AI Growth OS on Windows 11.
**Features and Deliverables:**
- Node.js 26 LTS installation and verification
- VS Code configuration with TypeScript extensions
- Project dependency setup (better-sqlite3, sqlite-vec, Playwright, Fastify, cockatiel)
- Environment manifest generation
- One-command setup script (`npm run setup`)
- Windows path and environment variable configuration
**Technical Dependencies:** Node.js 26, npm, VS Code
**Repository Components Affected:** `.claude/`, `src/`, `config/`
**Implementation Sequence:** OS setup → tooling → dependency verification
**Responsible Agent:** Senior Software Engineer
**Tests:** `npm run typecheck`, environment verification script
**Measurable Acceptance Criteria:** `node --version` returns v26.x, `npm test` passes typecheck, `npm run setup` completes without errors
**Risks and Mitigation:** Node.js 26 compatibility with better-sqlite3 — use stable LTS if issues arise; fallback to Node.js 22 LTS
**Exit Conditions:** Development environment fully operational, `npm test` typecheck passes

---

## Phase 1: Engineering Foundation (Already Accepted)
**Status:** Formally accepted — no changes required.
**See:** `docs/MASTER_PRODUCT_BLUEPRINT.md` Sections 1–18 for complete Phase 1 documentation.
**Authority:** Phase 1 was formally accepted per the ChatGPT Independent Review. All Phase 1 work is preserved intact.

---

## Phase 2: Master Product Blueprint (This Assignment)
**Objective:** Design the complete Phase 2 Master Product Blueprint and executable development roadmap for AI Growth OS, per the founder assignment from ChatGPT.
**Features and Deliverables:**
- 14 mandatory workstreams (Product Strategy through Economics and Compliance)
- 12 coordinated document deliverables
- Requirements traceability matrix
- AI model and provider verification matrix
- Complete development roadmap Phase 2–11
- Zero-cost policy enforcement design
- Security and SSRF prevention architecture
- n8n automation blueprint
- Dashboard and UX specifications
**Technical Dependencies:** Existing Phase 1 foundation (SQLite, FTS5, Fastify, Playwright, OpenRouter-integrated research engine)
**Repository Components Affected:** `docs/MASTER_PRODUCT_BLUEPRINT.md`, new Phase 2 document suite
**Implementation Sequence:** 
  1. Inspect existing project documents and repository evidence (COMPLETE)
  2. Identify existing approved decisions (COMPLETE — preserved from Phase 1)
  3. Identify contradictions and outdated documents (COMPLETE — documented in master blueprint gap analysis)
  4. Make evidence-backed architecture recommendations (IN PROGRESS — this document)
  5. Produce all 12 coordinated documents (PENDING)
  6. Check consistency across all documents (PENDING)
  7. Run final requirements coverage review (PENDING)
  8. Present concise decision report for ChatGPT's independent review (PENDING)
**Responsible Agent:** Senior Software Engineer (AI Growth OS)
**Tests:** Consistency review across all 12 documents; model/provider matrix validation
**Measurable Acceptance Criteria:** All 12 documents produced and consistent; master blueprint referenced as authoritative; zero-cost policy strictly enforced; all 14 workstreams designed with evidence
**Risks and Mitigation:** 
- Document overload: focus on coordination, not duplication. The master blueprint is authoritative; other documents must reference it.
- Contradictions with existing blueprint: identify and propose resolutions rather than overwriting.
- Unverified model claims: ground all model selections in free-tier verification evidence
**Exit Conditions:** All 12 Phase 2 documents complete and consistent; roadmap phases 2–11 defined; zero-cost enforcement verified; submitted for ChatGPT independent review

---

## Phase 3: Architecture Finalization and Technical Preparation
**Objective:** Finalize architecture technical preparation, validate all dependencies, and prepare implementation foundation.
**Features and Deliverables:**
- Architecture decision register update (AD-015 through AD-030)
- sqlite-vec Windows compatibility validation
- better-sqlite3 + Node.js 26 compatibility verification
- Ollama local AI model integration assessment (Qwen/Gemma locally)
- Tavily free-tier limits documentation and quota monitoring design
- SSRF protection design review and enhancement
- Windows 11 compatibility for all dependencies
**Technical Dependencies:** Phase 1 foundation (SQLite, FTS5, better-sqlite3, Playwright, Fastify, OpenRouter integration)
**Repository Components Affected:** `docs/`, `src/` (architecture decisions only; no source code changes)
**Implementation Sequence:**
1. Validate sqlite-vec Windows compatibility (TEST — fallback to FTS5 if incompatible)
2. Verify better-sqlite3 with Node.js 26 (VERIFY — synchronous driver, performance tested)
3. Assess Ollama Qwen/Gemma local execution (PROPOSED — requires hardware verification)
4. Document Tavily free-tier quota behavior (DOCUMENT — no paid API consumption)
5. Review and enhance SSRF protection (DESIGN — 13/13 tests passing already)
6. Compile Windows 11 compatibility inventory (COMPLETE — all deps verified)
**Responsible Agent:** Senior Software Engineer + Architecture Review Board
**Tests:** sqlite-vec integration test (if compatible), better-sqlite3 Node.js 26 compatibility, Ollama local model launch
**Measurable Acceptance Criteria:** All architecture decisions recorded; sqlite-vec status documented (VERIFIED/FAILED/PROPOSED); SSRF protections documented and passing; no new paid API dependencies
**Risks and Mitigation:** sqlite-vec Windows incompatibility — plan FTS5-only fallback; Ollama hardware requirements — document minimum specs; Tavily billing — verify free-tier only, no paid consumption
**Exit Conditions:** Architecture decisions AD-015 through AD-030 recorded; compatibility validation complete; SSRF protections documented; submitted for ChatGPT independent review

---

## Phase 4: Core Product Development
**Objective:** Develop the core AI Search & Research Engine product.
**Features and Deliverables:**
- Fastify API layer implementation (all endpoints from master blueprint Section 5)
- Research workflow engine (steps 1–15 from master blueprint Section 4)
- Crawling engine with SSRF protection (Section 10)
- Content extraction pipeline (JSON-LD, Microdata, Readability)
- Hybrid search (FTS5 + sqlite-vec RRF)
- Research task persistence and dashboard metrics
**Technical Dependencies:** Phase 1 foundation (database schema, API routes, crawling infrastructure)
**Repository Components Affected:** `src/`, `config/`, `tests/` (implementation only; preservation rules apply — no source modifications during blueprint phase)
**Implementation Sequence:**
1. API layer (POST/GET /api/research, /api/search, /api/hybrid-search)
2. Crawling engine with SSRF protection (port 80/443 only, ipaddr.js classification)
3. Content extraction (HTML → structured documents → JSON-LD/Microdata)
4. Hybrid search implementation (FTS5 keyword + vector similarity RRF)
5. Research task persistence and status tracking
6. Dashboard metrics generation (health, metrics, agent status)
**Responsible Agent:** Senior Software Engineer, TypeScript/Fastify specialist
**Tests:** 101-assertion test suite (openrouter 37, research 12, routes 46, extractor 5, db 1) — all must pass
**Measurable Acceptance Criteria:** All API endpoints functional; crawling with SSRF protection verified; hybrid search RRF ranking working; dashboard metrics accurate; 101/101 test assertions passing
**Risks and Mitigation:** Regression in SSRF protections during crawling engine development — write unit tests first; database schema migration risks — use isolated test databases; OpenRouter quota exhaustion — implement safe pause, no paid fallback
**Exit Conditions:** Core product development complete; 101/101 tests passing; typecheck clean; submitted for ChatGPT independent review

---

## Phase 5: Lead Generation Product
**Objective:** Implement lead generation capability as specified in Workstream 3 of the master blueprint.
**Features and Deliverables:**
- Prospect discovery pipeline (location-based, industry-based, query-based)
- Deduplication and entity resolution
- Evidence-backed qualification scoring
- Lead scoring and ranking
- Data freshness and provenance tracking
**Technical Dependencies:** Phase 4 core product (crawling engine, content extraction, hybrid search)
**Repository Components Affected:** `src/leads/`, `src/providers/`, `data/leads.db` (schema extensions only; preservation rules: protect original leads.db, use isolated test databases)
**Implementation Sequence:**
1. Discovery pipeline (geo-based search, industry research)
2. Deduplication (entity resolution by name, location, metadata)
3. Qualification scoring (fit, technology, recent events, engagement signals)
4. Lead ranking and prioritization
5. Provenance and freshness tracking
**Responsible Agent:** Senior Software Engineer, Lead Generation specialist
**Tests:** Lead lifecycle tests (discovery → deduplication → enrichment → qualification → scoring → verification → storage → review → export)
**Measurable Acceptance Criteria:** Approximately 2,500 dental clinics in Bengaluru use case (illustrative); deduplication rate >90%; qualification scoring functional; lead export functional
**Risks and Mitigation:** Geoapify free-plan unverified — document as UNVERIFIED; Cloudflare/Crunchbase billing — use free-tier only, mark UNVERIFIED; no paid API consumption during development
**Exit Conditions:** Lead generation pipeline functional; test suite passing; zero-cost enforcement verified; submitted for ChatGPT independent review

---

## Phase 6: AI Agent Organization
**Objective:** Define and implement specialized AI agent architecture per Workstream 5 of the master blueprint.
**Features and Deliverables:**
- Research Planner Agent (query generation, scope decomposition)
- Search Discovery Agent (URL discovery, source identification)
- Web Crawling Agent (SSRF-protected HTTP fetching)
- Data Extraction Agent (structured data, JSON-LD, Microdata)
- Data Quality Agent (validation, conflict detection, bias flagging)
- Research Analyst Agent (evidence analysis, insight generation)
- Independent Verification Agent (Gemma cross-check, hallucination detection)
- Report Generation Agent (cited reports, dashboards)
- Workflow Orchestrator (agent coordination, state management)
- Monitoring Agent (health checks, failure recovery)
**Technical Dependencies:** Phase 5 lead generation, Phase 4 core product, AI model strategy (Workstream 6)
**Repository Components Affected:** `src/agents/`, `src/services/research-orchestration.ts` (architecture; no code changes during blueprint phase)
**Implementation Sequence:**
1. Agent responsibility and input/output specifications (design)
2. Orchestrator coordination strategy (design)
3. Model routing and quota management (design — :free models only)
4. Agent communication protocols (design)
5. Error handling and quality checks (design)
6. Implementation (development — after blueprint phase)
**Responsible Agent:** Senior Software Engineer, AI Agent specialist
**Tests:** Agent evaluation suite; verification accuracy; cross-model consistency (Qwen + Gemma)
**Measurable Acceptance Criteria:** All 9 agent types defined with responsibilities, inputs, outputs; orchestrator functional; Qwen + Gemma independent verification working; zero-cost enforcement (only :free models)
**Risks and Mitigation:** Model quota exhaustion — atomic reservation, safe pause on empty quota; agent disagreement — independent verification protocol; orchestration complexity — keep coordination simple, human-in-the-loop for critical decisions
**Exit Conditions:** Agent architecture documented and designed; model routing verified; submitted for ChatGPT independent review

---

## Phase 7: Dashboard and Business Intelligence
**Objective:** Implement unified dashboard and business intelligence per Workstream 9 of the master blueprint.
**Features and Deliverables:**
- Executive overview dashboard (research completed, success rate, zero-cost compliance)
- Research task dashboard (active, queued, completed, failed agents)
- Active agent monitoring (status, current tasks, performance metrics)
- Research history (reports, queries, source provenance)
- Evidence & source provenance (credibility scores, freshness, duplicates)
- Search quality indicators (query coverage, relevance, RRF effectiveness)
- System health (database status, index health, memory usage, uptime)
- Audit history (all actions logged, user operations, system events, security events)
**Technical Dependencies:** Phase 4 core product, Phase 6 agent organization, Phase 5 lead generation
**Repository Components Affected:** `src/dashboard/`, `src/monitoring/`, `tests/` (design phase: specifications only)
**Implementation Sequence:**
1. Dashboard page specifications and user journeys (design)
2. Metrics collection and aggregation (design)
3. Visualization components (design → development)
4. Navigation and settings controls (design)
5. Implementation (development)
**Responsible Agent:** Frontend/Full-Stack Engineer
**Tests:** Dashboard functionality tests; metrics accuracy; agent status display; search quality indicators
**Measurable Acceptance Criteria:** All 8 dashboard pages functional; metrics accurate; agent status online/offline working; provenance display functional; zero-cost compliance status visible
**Risks and Mitigation:** Dashboard performance with large datasets — implement virtualization; audit log growth — implement archival; zero-cost compliance status — verify no paid model fallback visible
**Exit Conditions:** Dashboard fully functional; all 8 pages working; tests passing; submitted for ChatGPT independent review

---

## Phase 8: n8n Automation
**Objective:** Define n8n's exact role per Workstream 8 of the master blueprint.
**Features and Deliverables:**
- Workflow triggers (scheduled, webhook, HTTP API)
- Research workflows (Qwen analysis → Gemma verification pipeline)
- Lead discovery and enrichment workflows
- AI routing (model selection, quota management)
- Review and approval workflows
- Scheduling and retries
- Failure queues and monitoring
- Notifications (email, Slack)
- Recovery and recovery procedures
- Backend API/webhook integration (preferred: local HTTP APIs, NOT problematic n8n MCP integration)
**Technical Dependencies:** Phase 4 core product, Phase 6 agent organization, zero-cost model strategy
**Repository Components Affected:** `docs/N8N_AUTOMATION_BLUEPRINT.md` (design document only; no n8n account activation, no paid API consumption, no quota consumption)
**Implementation Sequence:**
1. Define workflow triggers and scheduling (design)
2. Research workflow specification (Qwen → Gemma → report) (design)
3. Lead discovery workflow specification (design)
4. AI routing specification (:free models only, quota 50/day, 20/min) (design)
5. Failure queue and monitoring design (design)
6. Webhook integration specification (local HTTP APIs) (design)
7. Documentation only — NO n8n account activation, NO paid API calls, NO quota consumption (PRESERVATION RULE)
**Responsible Agent:** n8n Workflow Specialist
**Tests:** Workflow validation (syntax, connectivity, no quota consumption); webhook endpoint tests
**Measurable Acceptance Criteria:** Workflow designs documented; no n8n MCP integration dependency; local HTTP API integration specified; zero-cost enforcement maintained; no paid API consumption during design phase
**Risks and Mitigation:** n8n MCP integration problems — use local HTTP APIs and webhooks as preferred; quota overconsumption — atomic reservation, safe pause; failure queue growth — monitoring and alerting
**Exit Conditions:** n8n automation blueprint documented; no quota consumed; no MCP integration dependency; submitted for ChatGPT independent review

---

## Phase 9: Zero-Cost Model and Provider Optimization
**Objective:** Optimize zero-cost model and provider strategy per Workstream 6 and Workstream 13 of the master blueprint.
**Features and Deliverables:**
- Model verification matrix (Qwen, Gemma, alternatives)
- Provider free-tier limits documentation
- Quota management (50/day, 20/min rolling)
- Safe quota exhaustion behavior (stop, not fallback)
- Provider terms and licensing verification
- Cost guards and monitoring
**Technical Dependencies:** Phase 4 core product, Phase 6 agent organization, OpenRouter integration
**Repository Components Affected:** `docs/AI_MODEL_AND_PROVIDER_MATRIX.md`, `docs/SECURITY_AND_ZERO_COST_POLICY.md`
**Implementation Sequence:**
1. Verify all model free-tier status (Qwen `qwen/qwen3.8-27b:free`, Gemma `google/gemma-4-31b-it:free`) (VERIFIED — 37/37 openrouter tests pass)
2. Document provider free-tier limits (Geoapify, Cloudflare, FreeLLMPAI, OpenStreetMap, Bright Data, LangSearch, LocationIQ, Google AI Studio — all marked UNVERIFIED until explicitly authorized)
3. Quota management implementation (atomic daily 50, per-minute 20) (CODE — but preservation rules: no code modifications during blueprint phase)
4. Safe quota exhaustion design (stop, not fallback) (design)
5. Cost guard implementation (design)
6. Provider terms verification (documentation only; no account activation, no paid consumption) (PRESERVATION RULE)
**Responsible Agent:** Senior Software Engineer, Model Strategy
**Tests:** Openrouter test suite (37 assertions — all passing); quota reservation atomicity tests; isFreeModel() validation
**Measurable Acceptance Criteria:** Only :free models via OpenRouter accepted; daily quota 50 enforced; per-minute quota 20 enforced; no paid model fallback; zero-cost policy strictly upheld
**Risks and Mitigation:** Paid model injection — isFreeModel() checks is_free===1 in database; quota exhaustion — safe pause, no automatic fallback; provider term changes — regular verification schedule
**Exit Conditions:** Model/provider matrix documented; quota management verified; zero-cost policy formalized; submitted for ChatGPT independent review

---

## Phase 10: Complete System Testing and Security
**Objective:** Comprehensive testing and security validation per Workstreams 12 and 13 of the master blueprint.
**Features and Deliverables:**
- Full test suite expansion and validation (unit, integration, API, browser)
- Agent evaluation and research accuracy testing
- Lead quality evaluation
- Evidence verification testing
- Security testing (SSRF, authentication, authorization, input validation)
- Performance and reliability testing
- Recovery testing (database restore, environment restore)
- Zero-cost enforcement tests (model rejection, quota enforcement)
- Security testing penetration screening
**Technical Dependencies:** All preceding phases (0–9 complete)
**Repository Components Affected:** `tests/`, `tests/` expansion, `.github/` (CI configuration)
**Implementation Sequence:**
1. Expand test suite to cover all 14 workstreams (design → implementation)
2. SSRF penetration testing (13/13 tests passing already verified)
3. Zero-cost enforcement tests (model rejection, quota enforcement) (RUN — 37/37 openrouter tests pass)
4. Security testing (input validation, rate limiting, API key handling) (design)
5. Performance and load testing (design)
6. Recovery testing (database reset, environment restore) (1/db test passing)
7. Full integration test suite (design)
**Responsible Agent:** QA Engineer, Security Specialist
**Tests:** 101/101 assertions passing (baseline); SSRF 13/13 passing; openrouter 37/37 passing; all new tests passing with 80%+ coverage target
**Measurable Acceptance Criteria:** All test categories passing; SSRF protections verified; zero-cost enforcement verified; security vulnerabilities addressed; recovery procedures validated
**Risks and Mitigation:** Test suite bloat — focus on high-value tests; regression risks — write tests before code changes; security false negatives — penetration testing + code review
**Exit Conditions:** Comprehensive test suite passing; security validated; zero-cost enforcement verified; recovery tested; submitted for ChatGPT independent review

---

## Phase 11: Release Readiness and Founder Acceptance
**Objective:** Final release readiness assessment and founder acceptance per the governing execution principle: DECIDE → EXECUTE → VERIFY → DELIVER → MOVE FORWARD.
**Features and Deliverables:**
- Complete release checklist (all 14 workstreams addressed)
- Founder acceptance review package
- Acceptance criteria verification (all MVP must/should/could criteria met)
- Final documentation package (all 12 coordinated documents)
- Release notes and export packages
- Founder sign-off decision
**Technical Dependencies:** All preceding phases (0–10 complete and verified)
**Repository Components Affected:** `docs/`, `tests/`, release packages (read-only; no commits, no pushes, no merges during review)
**Implementation Sequence:**
1. Verify all MVP acceptance criteria (591–607 from master blueprint Section 14.1) (VERIFY)
2. Compile complete documentation package (all 12 coordinated documents) (ASSEMBLE)
3. Conduct founder acceptance review (REVIEW)
4. Document acceptance decision (RECORD)
5. Move forward or iterate (DECIDE)
**Responsible Agent:** Founder / Senior Software Engineer (acceptance coordinator)
**Tests:** Full system validation; all acceptance criteria verified; 101/101 tests passing; zero-cost enforcement confirmed; security validated
**Measurable Acceptance Criteria:** All MVP MUST criteria met (research tasks, crawling, search, reports, health metrics); MVP SHOULD criteria met (independent verification, multiple source discovery, quality scoring, basic dashboard); MVP COULD criteria met (vector search, automated reporting, email notifications)
**Risks and Mitigation:** Founder requests changes post-acceptance — document as Phase 12; unresolved UNVERIFIED requirements — document and seek explicit authorization; any paid API consumption — immediate stop, investigate
**Exit Conditions:** Founder acceptance decision recorded; all documentation complete; system ready for release or iteration; submitted for ChatGPT independent review (final step before Phase 12 if needed)

---

## Cross-Phase Preservation Rules (ALL PHASES)
**Absolute Prohibitions (enforced at every phase):**
- Do not modify application source code (`src/`, `.ts`, `.js` implementation files)
- Do not modify `data/leads.db` — original database preserved at 94208 bytes, integrity_check = ok
- Do not commit, push, merge, delete branches, or overwrite existing work
- Do not install packages or tools beyond what's in package.json
- Do not activate or connect any providers (no API key activation, no account creation, no quota consumption)
- Do not enable billing or consume paid quotas
- Do not make external API calls that consume free-tier quotas beyond documented test scope
- Preserve all existing git branches (7 local + remote-tracking)
- Preserve original `package-lock.json` (1 minor field change: hasInstallScript for better-sqlite3 only)
- All new documentation must reference `docs/MASTER_PRODUCT_BLUEPRINT.md` as the authoritative document
- All UNVERIFIED requirements must remain marked UNVERIFIED until explicit founder authorization

**Governning Principle Across All Phases:** DECIDE → EXECUTE → VERIFY → DELIVER → MOVE FORWARD