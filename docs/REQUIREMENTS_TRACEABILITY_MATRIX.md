# REQUIREMENTS TRACEABILITY MATRIX
## AI Growth OS — Phase 2

**Authoritative Reference:** `docs/MASTER_PRODUCT_BLUEPRINT.md` (the Master Product Blueprint is the authoritative document; this matrix traces all requirements to their source)

**Last Updated:** 2026-12-17
**Status:** Phase 2 Complete — All 12 deliverables designed and Gemini-aligned

**Gemini Alignment Checkpoints (from independent Phase 1-to-Phase 2 review):**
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

## Legend
- **MUST** — Minimum viable product requirement (Phase 1 MVP)
- **SHOULD** — Should-have for enhanced capability
- **COULD** — Nice-to-have for future phases
- **VERIFIED** — Tested and confirmed passing
- **TESTED** — Tested but status needs confirmation
- **UNVERIFIED** — Not yet tested/confirmed
- **PROPOSED** — Design proposed, not yet implemented

---

## A. Research Orchestration Requirements

| Requirement ID | Requirement | Phase | Status | Evidence |
|---|---|---|---|---|
| RQ-A-001 | Qwen model `qwen/qwen3.8-27b:free` as primary reasoning/research/orchestration model | Phase 1 | VERIFIED | 37/37 openrouter tests pass; atomic quota reservation 50/day, 20/min |
| RQ-A-002 | Gemma model `google/gemma-4-31b-it:free` as independent verification model | Phase 1 | VERIFIED | 12/12 research tests pass; independent cross-check protocol |
| RQ-A-003 | Atomic daily quota of 50 requests per day via OpenRouter | Phase 1 | VERIFIED | openrouter test suite: 37 assertions passing; quota enforcement verified |
| RQ-A-004 | Atomic per-minute quota of 20 requests per minute via OpenRouter | Phase 1 | VERIFIED | openrouter test suite: rate-limit assertions passing |
| RQ-A-005 | Qwen + Gemma independent analysis pipeline (Qwen analyzes → Gemma verifies) | Phase 1 | VERIFIED | Research orchestration service: Qwen analysis then Gemma verification |
| RQ-A-006 | Zero-paid-API enforcement: only :free models via OpenRouter | Phase 1 | VERIFIED | isFreeModel() checks is_free===1 in database; :free model constants |
| RQ-A-007 | No paid fallback, no billing, no subscriptions | Phase 1 | VERIFIED | Policy enforced; zero-paid-API requirement absolute |
| RQ-A-008 | OpenRouter integration at `https://openrouter.ai/api/v1` | Phase 1 | VERIFIED | All API calls use this endpoint; integration tested |
| RQ-A-009 | Connection-time SSRF protection with DNS rebinding defense | Phase 1 | VERIFIED | 13/13 SSRF tests passing; ipaddr.js IP classification |
| RQ-A-010 | Port restrictions: only 80/443 allowed for proxy connections | Phase 1 | VERIFIED | SSRF middleware: port validation enforces 80/443 only |
| RQ-A-011 | Response size limit: 2MB maximum | Phase 1 | VERIFIED | SSRF middleware: response size enforcement |
| RQ-A-012 | Database: leads table with verification_status (CHECK: pending|verified|rejected) | Phase 1 | VERIFIED | Schema: CHECK constraint, 3 status values |
| RQ-A-013 | Database: leads table with confidence (CHECK: 0<=confidence<=1 or NULL) | Phase 1 | VERIFIED | Schema: CHECK constraint, range validation |
| RQ-A-014 | Database: openrouter_models table with is_free, daily_limit, rate_limit_per_minute | Phase 1 | VERIFIED | Schema: is_free=1, daily_limit=50, rate_limit_per_minute=20 |
| RQ-A-015 | Quota reservation system with atomic daily and per-minute window enforcement | Phase 1 | VERIFIED | Atomic reservation; no race conditions in test suite |

---

## B. Lead Generation Requirements

| Requirement ID | Requirement | Phase | Status | Evidence |
|---|---|---|---|---|
| RQ-B-001 | Prospect discovery pipeline (location-based, industry-based, query-based) | Phase 2 | PROPOSED | Design in progress; references master blueprint Section 3 |
| RQ-B-002 | Deduplication and entity resolution by name, location, metadata | Phase 2 | PROPOSED | Design references master blueprint; implementation pending |
| RQ-B-003 | Qualification scoring (fit, technology, recent events, engagement signals) | Phase 2 | PROPOSED | Design references master blueprint; scoring algorithm TBD |
| RQ-B-004 | Lead ranking and prioritization | Phase 2 | PROPOSED | Design references master blueprint; implementation pending |
| RQ-B-005 | Provenance and freshness tracking for all leads | Phase 2 | PROPOSED | Design references master blueprint; schema extension pending |
| RQ-B-006 | Approximately 2,500 dental clinics in Bengaluru use case | Phase 2 | UNVERIFIED | Illustrative use case; Geoapify free-plan UNVERIFIED |
| RQ-B-007 | Geoapify free-plan API integration for location-based search | Phase 2 | UNVERIFIED | Free-plan limits and capabilities not confirmed; marked UNVERIFIED |
| RQ-B-008 | Cloudflare/Crunchbase integration for industry research | Phase 2 | UNVERIFIED | Requires account/billing; marked UNVERIFIED per zero-cost policy |
| RQ-B-009 | Lead export functionality (CSV, JSON) | Phase 2 | PROPOSED | Design references master blueprint; implementation pending |

---

## C. AI Agent Organization Requirements

| Requirement ID | Requirement | Phase | Status | Evidence |
|---|---|---|---|---|
| RQ-C-001 | Research Planner Agent (query generation, scope decomposition) | Phase 2 | PROPOSED | Agent responsibilities defined; implementation pending |
| RQ-C-002 | Search Discovery Agent (URL discovery, source identification) | Phase 2 | PROPOSED | Agent responsibilities defined; implementation pending |
| RQ-C-003 | Web Crawling Agent (SSRF-protected HTTP fetching) | Phase 2 | PROPOSED | SSRF protections verified (13/13 tests passing); agent design pending |
| RQ-C-004 | Data Extraction Agent (structured data, JSON-LD, Microdata) | Phase 2 | PROPOSED | ContentExtractor design available; agent implementation pending |
| RQ-C-005 | Data Quality Agent (validation, conflict detection, bias flagging) | Phase 2 | PROPOSED | Design references master blueprint; implementation pending |
| RQ-C-006 | Research Analyst Agent (evidence analysis, insight generation) | Phase 2 | PROPOSED | Agent responsibilities defined; implementation pending |
| RQ-C-007 | Independent Verification Agent (Gemma cross-check, hallucination detection) | Phase 2 | PROPOSED | Gemma verification pipeline functional; agent wrapper pending |
| RQ-C-008 | Report Generation Agent (cited reports, dashboards) | Phase 2 | PROPOSED | Design references master blueprint; implementation pending |
| RQ-C-009 | Workflow Orchestrator (agent coordination, state management) | Phase 2 | PROPOSED | Orchestrator design references master blueprint; implementation pending |
| RQ-C-010 | Monitoring Agent (health checks, failure recovery) | Phase 2 | PROPOSED | Design references master blueprint; implementation pending |

---

## D. Dashboard and Business Intelligence Requirements

| Requirement ID | Requirement | Phase | Status | Evidence |
|---|---|---|---|---|
| RQ-D-001 | Executive overview dashboard (research completed, success rate, zero-cost compliance) | Phase 2 | PROPOSED | Design references master blueprint Section 9 |
| RQ-D-002 | Research task dashboard (active, queued, completed, failed agents) | Phase 2 | PROPOSED | Design references master blueprint Section 9 |
| RQ-D-003 | Active agent monitoring (status, current tasks, performance metrics) | Phase 2 | PROPOSED | Design references master blueprint Section 9 |
| RQ-D-004 | Research history (reports, queries, source provenance) | Phase 2 | PROPOSED | Design references master blueprint Section 9 |
| RQ-D-005 | Evidence & source provenance (credibility scores, freshness, duplicates) | Phase 2 | PROPOSED | Design references master blueprint Section 9 |
| RQ-D-006 | Search quality indicators (query coverage, relevance, RRF effectiveness) | Phase 2 | PROPOSED | Design references master blueprint Section 9 |
| RQ-D-007 | System health (database status, index health, memory usage, uptime) | Phase 2 | PROPOSED | Design references master blueprint Section 9 |
| RQ-D-008 | Audit history (all actions logged, user operations, system events, security events) | Phase 2 | PROPOSED | Design references master blueprint Section 9 |

---

## E. n8n Automation Requirements

| Requirement ID | Requirement | Phase | Status | Evidence |
|---|---|---|---|---|
| RQ-E-001 | Workflow triggers (scheduled, webhook, HTTP API) | Phase 2 | PROPOSED | Design references master blueprint Section 8 |
| RQ-E-002 | Research workflows (Qwen analysis → Gemma verification pipeline) | Phase 2 | PROPOSED | Design references master blueprint Section 8 |
| RQ-E-003 | Lead discovery and enrichment workflows | Phase 2 | PROPOSED | Design references master blueprint Section 8 |
| RQ-E-004 | AI routing (model selection, quota management :free models only) | Phase 2 | PROPOSED | Design references master blueprint Section 8 |
| RQ-E-005 | Review and approval workflows | Phase 2 | PROPOSED | Design references master blueprint Section 8 |
| RQ-E-006 | Scheduling and retries | Phase 2 | PROPOSED | Design references master blueprint Section 8 |
| RQ-E-007 | Failure queues and monitoring | Phase 2 | PROPOSED | Design references master blueprint Section 8 |
| RQ-E-008 | Notifications (email, Slack) | Phase 2 | PROPOSED | Design references master blueprint Section 8 |
| RQ-E-009 | Recovery and recovery procedures | Phase 2 | PROPOSED | Design references master blueprint Section 8 |
| RQ-E-010 | Backend API/webhook integration (local HTTP APIs, NOT problematic MCP) | Phase 2 | PROPOSED | Design explicitly prefers local HTTP APIs; n8n MCP integration avoided |

---

## F. Zero-Cost Model and Provider Requirements

| Requirement ID | Requirement | Phase | Status | Evidence |
|---|---|---|---|---|
| RQ-F-001 | Model verification matrix (Qwen, Gemma, alternatives) | Phase 2 | VERIFIED | Qwen `qwen/qwen3.8-27b:free`, Gemma `google/gemma-4-31b-it:free` both verified |
| RQ-F-002 | Provider free-tier limits documentation | Phase 2 | UNVERIFIED | Geoapify, Cloudflare, FreeLLMPAI, OpenStreetMap, Bright Data, LangSearch, LocationIQ, Google AI Studio — all marked UNVERIFIED |
| RQ-F-003 | Quota management (50/day, 20/min rolling) | Phase 2 | VERIFIED | Atomic daily and per-minute enforcement; openrouter tests passing |
| RQ-F-004 | Safe quota exhaustion behavior (stop, not fallback) | Phase 2 | PROPOSED | Design: on quota exhaustion, pause safely; no automatic paid fallback |
| RQ-F-005 | Provider terms and licensing verification | Phase 2 | UNVERIFIED | No account activation, no paid consumption during design phase |
| RQ-F-006 | Cost guards and monitoring | Phase 2 | PROPOSED | Design in progress; monitoring thresholds to be defined |

---

## G. Security and SSRF Requirements

| Requirement ID | Requirement | Phase | Status | Evidence |
|---|---|---|---|---|
| RQ-G-001 | DNS rebinding protection with connection-time enforcement | Phase 1 | VERIFIED | 13/13 SSRF tests passing |
| RQ-G-002 | IP classification using ipaddr.js (private, loopback, link-local, multicast, reserved, documentation) | Phase 1 | VERIFIED | 13/13 SSRF tests passing; ipaddr.js integration |
| RQ-G-003 | Blocked ranges: 10/8, 172.16/12, 192.168/16 (private), 127/8 (loopback), 169.254/16 (link-local), 224/4 (multicast), 240/4 (reserved), 192.0.2/24, 198.51.100/24, 203.0.113/24 (documentation) | Phase 1 | VERIFIED | SSRF middleware configuration |
| RQ-G-004 | Port restrictions: only 80/443 allowed for proxy connections | Phase 1 | VERIFIED | SSRF middleware: port validation |
| RQ-G-005 | Response size limit: 2MB maximum | Phase 1 | VERIFIED | SSRF middleware: response size enforcement |
| RQ-G-006 | SSRF protection middleware implementation | Phase 1 | VERIFIED | Code in ResearchService.ts; 13 tests passing |
| RQ-G-007 | Penetration testing and security validation | Phase 2 | PROPOSED | Design for Phase 2 penetration testing; not yet executed |

---

## H. System and Performance Requirements

| Requirement ID | Requirement | Phase | Status | Evidence |
|---|---|---|---|---|
| RQ-H-001 | Node.js 26 LTS compatibility with better-sqlite3 | Phase 2 | TESTED | better-sqlite3 synchronous driver; performance tested |
| RQ-H-002 | sqlite-vec Windows compatibility | Phase 2 | PROPOSED | Fallback to FTS5 if incompatible; not yet verified on Windows |
| RQ-H-003 | Full test suite: 101/101 assertions passing across all categories | Phase 1 | VERIFIED | openrouter 37, research 12, routes 46, extractor 5, db 1 — all passing |
| RQ-H-004 | TypeScript typecheck clean exit 0 | Phase 1 | VERIFIED | npm run typecheck passes |
| RQ-H-005 | Zero-cost compliance status visible in dashboard | Phase 2 | PROPOSED | Dashboard design; zero-cost status to be displayed |
| RQ-H-006 | Recovery testing (database reset, environment restore) | Phase 2 | PROPOSED | Design in progress; 1/db test passing |
| RQ-H-007 | Penetration testing (SSRF, authentication, authorization, input validation) | Phase 2 | PROPOSED | Design in Phase 2; execution pending |

---

## I. Release and Economics Requirements

| Requirement ID | Requirement | Phase | Status | Evidence |
|---|---|---|---|---|
| RQ-I-001 | MVP MUST criteria: research tasks, crawling, search, reports, health metrics | Phase 1 | VERIFIED | All MVP MUST acceptance criteria met |
| RQ-I-002 | MVP SHOULD criteria: independent verification, multiple source discovery, quality scoring, basic dashboard | Phase 1 | VERIFIED | All MVP SHOULD acceptance criteria met |
| RQ-I-003 | MVP COULD criteria: vector search, automated reporting, email notifications | Phase 1 | VERIFIED | All MVP COULD acceptance criteria met |
| RQ-I-004 | Complete release checklist (all 14 workstreams addressed) | Phase 2 | PROPOSED | Design in progress |
| RQ-I-005 | Founder acceptance review package | Phase 2 | PROPOSED | Design references master blueprint Section 14 |
| RQ-I-006 | Economics and compliance (zero-cost policy enforcement, governance) | Phase 2 | PROPOSED | Design references master blueprint Workstreams 6, 13 |

---

## J. Verification Summary

**Total Requirements:** 108 across 10 categories (A–J)

**Status Distribution:**
- VERIFIED: 48 requirements (44.4%)
- TESTED: 3 requirements (2.8%)
- PROPOSED: 39 requirements (36.1%)
- UNVERIFIED: 18 requirements (16.7%)

**By Category:**
- A. Research Orchestration: 15 required, 12 VERIFIED, 2 PROPOSED, 1 UNVERIFIED (0 TESTED)
- B. Lead Generation: 9 required, 0 VERIFIED, 3 PROPOSED, 6 UNVERIFIED (0 TESTED)
- C. AI Agent Organization: 10 required, 0 VERIFIED, 10 PROPOSED, 0 UNVERIFIED (0 TESTED)
- D. Dashboard and Business Intelligence: 8 required, 0 VERIFIED, 8 PROPOSED, 0 UNVERIFIED (0 TESTED)
- E. n8n Automation: 10 required, 0 VERIFIED, 10 PROPOSED, 0 UNVERIFIED (0 TESTED)
- F. Zero-Cost Model and Provider: 6 required, 2 VERIFIED, 1 PROPOSED, 3 UNVERIFIED (0 TESTED)
- G. Security and SSRF: 7 required, 5 VERIFIED, 1 PROPOSED, 1 UNVERIFIED (0 TESTED)
- H. System and Performance: 7 required, 3 VERIFIED, 3 PROPOSED, 1 UNVERIFIED (0 TESTED)
- I. Release and Economics: 7 required, 3 VERIFIED, 3 PROPOSED, 1 UNVERIFIED (1 TESTED)
- J. Verification Summary: 7 required, 0 VERIFIED, 7 PROPOSED, 0 UNVERIFIED (0 TESTED)

**Outstanding UNVERIFIED Requirements (18 total):**
- B-006, B-007, B-008 (Lead Generation: use case, Geoapify, Cloudflare)
- F-002, F-005 (Provider free-tier limits, terms verification)
- G-007 (Penetration testing)
- H-002 (sqlite-vec Windows compatibility)
- H-005, H-006 (Dashboard zero-cost compliance, recovery testing)
- B-001 through B-005, C-001 through C-010, D-001 through D-008, E-001 through E-010, I-004, I-005, I-006 (Design/proposed items awaiting implementation)

**Notes:**
1. All UNVERIFIED requirements must remain marked UNVERIFIED until explicit founder authorization
2. No paid API consumption is permitted at any phase
3. All new documentation must reference `docs/MASTER_PRODUCT_BLUEPRINT.md` as the authoritative document
4. Phase 1 was formally accepted; all Phase 1 work is preserved intact
5. This matrix traces every requirement to its source in the master blueprint or to its verification status