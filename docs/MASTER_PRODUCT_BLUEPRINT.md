# AI Growth OS — Master Product Blueprint

Updated: 2026-12-17
Status: Canonical consolidated product direction

This document consolidates the approved product direction and the implementation boundaries visible in the Phase 1 engineering repository. It does not claim that future capabilities are already implemented.

## 1. Vision

AI Growth OS is a zero-cost-first, evidence-backed AI Search, Research and Lead Growth platform. It discovers relevant organizations, gathers public evidence, extracts structured business information, qualifies opportunities and supports human review before information is treated as approved.

The goal is a complete business-growth operating system, not merely a scraper or chatbot.

## 2. Founder constraints — non-negotiable

1. Strict $0 policy: no paid APIs, models, subscriptions, credit-card-required plans, automatic paid fallback or surprise billing. If a free quota is exhausted or uncertain, stop the affected operation.
2. No automatic provider substitution that can incur cost. Provider selection must be explicit, allowlisted and auditable.
3. API keys stay in local environment variables or a proper secret store; never in source, logs, reports, commits or chat.
4. Evidence before claims. Store source URLs, fetch time, extraction details and provenance. Distinguish sourced facts from model-generated interpretations.
5. Human approval for consequential changes, provider activation, paid services, destructive data operations and public deployment.
6. Preserve user data. Back up before migrations or maintenance. Never reset, overwrite or delete the Founder’s database without explicit authorization.
7. Keep operations beginner-friendly, with simple setup, verification and recovery instructions.

## 3. Product outcomes

The completed product must allow the user to:
- Define target market, geography, industry, service and ideal-customer profile.
- Discover organizations from approved public sources.
- Safely crawl permitted public websites within strict resource limits.
- Extract identity, contact channels, location, category, services and public signals.
- Deduplicate organizations and preserve provenance for material fields.
- Enrich and qualify prospects with explainable criteria and confidence.
- Review, approve, reject, correct and export lead records.
- Search structured fields, full text and semantic vectors.
- Monitor tasks, provider usage, quotas, errors and evidence.
- Automate repeatable research and lead workflows through local n8n HTTP APIs/webhooks.
- Produce traceable reports that explain what is known, unknown and inferred.

## 4. Architecture

### Application foundation
- Node.js 24+ and TypeScript.
- Fastify API.
- SQLite persistence with FTS5.
- sqlite-vec for vector retrieval.
- Hybrid lexical/vector retrieval using Reciprocal Rank Fusion.
- Durable SQLite task queue with claims, leases, retries and restart recovery.
- Local single-user dashboard for research submission, task status, saved-result search, review and evidence.
- Unit/integration tests, production build/start smoke tests, browser E2E and Windows native SQLite/vector smoke tests.

### Discovery and extraction
Use a provider registry with explicit enablement, per-provider quota guards, bounded concurrency, timeouts and failure handling. Candidate sources include Google Places, Geoapify, OpenStreetMap-derived data, Bright Data SERP/Web Scraper, LangSearch and LocationIQ.

An API key alone does not authorize a provider. Verify free terms, card requirements, billing behavior, quotas, attribution, data rights and actual account status first.

The current crawler processes server-delivered HTML only. It uses DNS validation and pinned HTTP(S) connections, streaming byte ceilings, timeouts, strict URL/port checks and no redirects. It does not execute JavaScript on untrusted pages. Playwright is for controlled browser tests, not untrusted-page crawling.

### AI model responsibilities
- Research: synthesize retrieved material and propose structured candidates.
- Qualification: apply explicit scoring rules and explain evidence for each criterion.
- Quality review: identify omissions, contradictions and unsupported claims.
- Embeddings: generate vectors only when a verified free route is enabled.

A model reviewer is not an independent factual verifier. Facts must be grounded in source evidence. Model outputs remain proposals until validated and, where required, approved by a human.

Configured OpenRouter free model IDs currently include qwen/qwen3.8-27b:free and google/gemma-4-31b-it:free. Recheck live availability and terms at activation. Gemma is a quality reviewer only, not a truth verifier. No automatic routing or paid fallback.

Ollama is not a Phase 1 dependency. The Founder’s known computer has approximately 7.7 GB RAM; useful local inference is not assumed feasible without a separate hardware test.

## 5. Lead lifecycle

1. Target definition.
2. Source/provider planning and quota reservation.
3. Organization discovery.
4. Safe website fetch and extraction.
5. Candidate normalization and deduplication.
6. Evidence and provenance persistence.
7. AI-assisted qualification using a documented rubric.
8. Quality review and unsupported-claim checks.
9. Human review and approval.
10. Export, reporting and scheduled follow-up.

A lead is not verified merely because an AI model generated or repeated a claim.

## 6. Search and evidence

FTS5 supports lexical retrieval; sqlite-vec supports semantic retrieval; hybrid retrieval combines ranked result sets using Reciprocal Rank Fusion. Evidence records are append-only. Each field should carry source/provenance metadata where available. Raw page bodies are not retained by default; follow the repository data-retention policy. Evidence must remain inspectable from the dashboard.

## 7. Automation

n8n automation is a mandatory future capability. Integrate through local HTTP APIs and webhooks, not the previously problematic runtime n8n MCP integration.

Planned workflows include scheduled market discovery, retries/backoff, quota-aware provider selection, enrichment, qualification, review notifications, export, monitoring and failure alerts. They must obey the same $0 and human-approval rules.

## 8. Delivery roadmap

| Phase | Outcome | Status |
|---|---|---|
| 1 — Engineering Foundation | API, persistence, hybrid search, durable tasks, safe crawler, evidence, dashboard and CI | Accepted by separate evidence record |
| 2 — Master Blueprint and Requirements Reconciliation | Freeze requirements, data contracts, lead lifecycle and traceability | Next |
| 3 — Documentation and Architecture Consolidation | Canonical architecture, decisions, provider/model registry and operations | Planned |
| 4 — Core Product Completion | Close gaps between foundation and full research-to-lead workflow | Planned |
| 5 — Lead Growth Product | Discovery, enrichment, qualification, review, reports and export | Planned |
| 6 — n8n Automation | Scheduled research/lead workflows and observability | Planned |
| 7 — Zero-Cost Provider and Model Validation | Account terms, quotas, bounded live tests and model-node selection | Planned |
| 8 — System Assurance | Security, performance, recovery, reliability and end-to-end tests | Planned |
| 9 — Release Readiness | Final evidence, Founder acceptance and controlled release | Planned |

Lead generation and n8n are mandatory future outcomes, not optional features and not claims of Phase 1 completion.

## 9. Phase 1 boundary

Phase 1 establishes the reliable local single-user engineering foundation. It does not claim the full lead-generation product, multi-user access, JavaScript-rendered crawling, all provider integrations, live account activation or n8n workflows are complete.

External providers remain disabled until their individual zero-cost conditions are proven. Account-specific checks are activation gates for those providers, not a reason to enable them prematurely.

## 10. Source of truth

- docs/MASTER_PRODUCT_BLUEPRINT.md — product intent and roadmap.
- docs/ARCHITECTURE_DECISIONS/RUFLO_AND_ARCHITECTURE_DECISION.md — orchestration and technical decisions.
- docs/CURRENT_IMPLEMENTATION_RECONCILIATION.md — implemented versus planned.
- docs/PHASE1_FINAL_ACCEPTANCE.md — Phase 1 decision and evidence.
- docs/PROJECT_READINESS_STATUS.md — operational readiness snapshot.
