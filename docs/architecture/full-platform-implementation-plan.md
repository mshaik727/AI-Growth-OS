# AI Growth OS — Full Platform Implementation Plan

## Status and scope

This document defines the next engineering scope beyond the V3 n8n discovery workflow. It is a plan, not a claim that the dashboard, CRM interface, account connections, or outreach automations have already been implemented.

V2 remains unchanged. V3 remains a separate inactive workflow. Do not merge either branch or activate workflows without the owner's explicit approval.

## Product outcome

Build one connected application with a dashboard, shared CRM, n8n orchestration, AI research/qualification, and a communication centre. A user should be able to create a discovery job, watch its progress, inspect evidence-backed leads, review SEO reports and proposal drafts, then approve permitted outreach.

## Target architecture

- Dashboard: responsive web application with cascading country, city, category and opportunity selectors; prompt builder; job progress; lead counts; run history; reports; approvals.
- Backend: existing Node.js/TypeScript/Fastify API remains the system-of-record boundary. Add typed APIs for discovery jobs, provider status, leads, evidence, reports, proposals, integrations and campaign activity.
- n8n: executes long-running discovery/enrichment tasks and emits progress/status events to the backend. n8n is not the CRM database and does not hold provider secrets.
- Database: SQLite remains the MVP source of truth. Add migrations for discovery jobs, provider attempts/usage, evidence, social profiles, reports, proposals, integrations, outreach consent/suppression, campaigns and message/call activity.
- AI router: a provider-neutral adapter layer for approved free models only. Every model request must be checked against an explicit zero-cost allowlist and budget/quota guard before the request.
- Secrets: backend environment variables or a local encrypted secret store. Never put credentials in browser code, n8n workflow JSON, Git, logs or chat.

## Dashboard workflow

1. Select country (initial default India).
2. Select city from country-scoped options.
3. Select one or more non-retail business categories.
4. Select opportunity: website development, SEO improvement, or both.
5. Choose search depth/lead cap and review which verified-free providers are enabled.
6. Preview the generated search prompt and launch a discovery job.
7. Show job stages and per-provider status: queued, running, succeeded, no results, quota exhausted, blocked, or failed.
8. Show counts separately: raw discovered, normalized, deduplicated, qualified, rejected, saved, with verified website, no website found after checks, and unknown.
9. Open a lead to inspect original evidence, public contact sources, website checks, social profile verification, SEO report and proposal draft.
10. Require human approval before any outreach.

## Lead data and evidence rules

- Support businesses both with and without websites. Do not exclude a candidate solely because the discovery provider omitted its website.
- Website status is three-state: verified active website; no website found after reasonable checks; unknown/not checked.
- Keep public phone, email and social URLs only when sourced. Social profile ownership must be verified or clearly marked as an unverified candidate.
- Keep source provider, source URL, observed field, retrieval time and verification result for each important claim.
- Retail shops and general retail stores are excluded; ambiguous categories go to review instead of being silently classified.
- Outreach-ready requires a credible business identity and at least one verified public contact channel. Otherwise keep the record in needs-enrichment/review.
- Never fabricate names, contact details, website absence, SEO findings or business facts.

## Zero-cost provider gate

A provider is disabled by default until its current free-plan terms, payment-card requirements, billing exposure, API access, rate limits, quota reset and exhaustion behavior have been verified. A key being present does not make a provider eligible.

Implement a hard allowlist and a pre-request reservation system. If allowance is unknown, exhausted, or a provider may auto-bill, block the request. Record every attempt and its result. Do not silently fall back to a paid provider or model.

The current provider classes contain hard-coded daily counters. Those are not authoritative provider quotas and must not be treated as proof of free usage. Replace them with verified configuration and provider-specific outcome reporting before activation.

## Communication centre

- Email: connect an account using supported OAuth or a user-approved provider method; draft messages from evidence; approval queue; send only after explicit user approval; track delivery/reply where supported.
- WhatsApp: use an officially supported WhatsApp Business integration only after checking current fees, templates, opt-in and messaging-window rules. No unofficial browser automation.
- Social: connect only supported official APIs/accounts; show permissions and limitations; verify business profile ownership; respect platform messaging and rate limits.
- Phone: separate click-to-call/manual call logging from automated calling. Automated calls require a supported provider and explicit cost/compliance review. No automatic calls by default.
- All channels: consent/legitimate-contact review, suppression list, opt-out handling, frequency caps, audit log and human approval before first contact.

## Delivery phases

### Phase 0 — Repository and contract audit
Inspect current routes, provider adapters, database schema, tests, frontend presence, n8n instance assumptions and secrets handling. Produce an evidence-based gap list. No live outreach or workflow activation.

### Phase 1 — Provider safety and discovery backend
Fix provider configuration gaps; add typed provider health/status and per-provider outcomes; implement verified-free allowlist, hard quota reservation and fail-closed behavior; add country/city/category fan-out with bounded concurrency; add pagination and dedupe collision review.

### Phase 2 — CRM and evidence model
Add migrations and APIs for discovery jobs, lead evidence, contact channels, website status, social profile verification and audit history. Keep existing lead API compatibility.

### Phase 3 — Dashboard
Build the responsive discovery prompt builder, live job progress, provider status, counts, lead table/detail, saved searches and execution/run viewer. Display only real backend data; no mock counts in production.

### Phase 4 — AI, SEO and proposal review
Add model-provider adapters only after exact free model IDs, API schemas and billing behavior are verified. Add schema validation and evidence references for qualification, preliminary SEO reports and proposal drafts. Keep all drafts unsent.

### Phase 5 — Communication integrations
Implement email first, then evaluate official WhatsApp Business and social APIs, then phone workflows. Each integration is separately gated by verified free access, OAuth/security, consent and approval controls.

### Phase 6 — End-to-end validation
Run tests using a tiny controlled batch and providers confirmed to have no billing exposure. Verify n8n node execution data, database read-back, progress counters, provider error handling, quota lockout, retries, duplicate handling and no-contact/no-send behavior.

## Acceptance criteria

- Dashboard category/city cascade produces the correct backend request.
- Multiple categories fan out safely and progress is visible.
- Provider errors, empty results and quota exhaustion are distinguishable.
- No paid-capable provider or model can be called unless explicitly approved and configured; default behavior is fail-closed.
- Counts reconcile with stored job and lead records.
- Every lead field has provenance or is marked unknown.
- Website status is not inferred from a missing provider field.
- Social profile ownership is not asserted without evidence.
- SEO and proposal drafts are reviewable and never auto-sent.
- Email, WhatsApp, social and phone actions are disabled until account connection, policy checks and explicit approval are complete.
- Tests and actual execution evidence are recorded separately from static validation.

## Current verified repository observations — V4 branch

The following describes the inspected `feature/ai-growth-os-v4-workflow` branch, not a claim that the complete product is ready for use.

### Implemented in source (runtime status not established)

- Node.js / TypeScript / Fastify backend with SQLite-backed lead records, research task records, search indexes, and local quota-reservation tables.
- A basic HTML dashboard is embedded in `src/api/routes.ts`. It displays summary counts, provider gate status, lead search/list/detail, and CRM status updates. It is not yet the full responsive prompt-builder, cascading selector, live job-progress, run-history and reporting dashboard described above.
- Lead CRUD and research-task API routes exist.
- Provider adapters are registered for Google Places, Geoapify, OpenStreetMap, Bright Data SERP, LangSearch, Bright Data Web Scraper, LocationIQ, Tavily and SerpAPI.
- The backend reads all eight provider key variables shown in `.env.example`, plus the OpenRouter key/base URL.
- A 26-node V4 n8n discovery workflow exists and remains inactive.
- Crawl and extraction inputs have bounded request limits; DNS proxy resolution retains all returned addresses for private-address checks.
- CRM persistence forces outreach eligibility to blocked on new records, updates and database startup migration.
- Production provider and model zero-cost allowlists are empty and the policy is default-deny.

### Explicitly blocked or not yet delivered

- No search provider or AI model is currently approved for production use. API keys and local quota counters do not establish free access or billing protection.
- V4 has not been imported and executed against the user's current local n8n instance in this audit.
- No end-to-end discovery run, real provider test, or real AI model request has been performed.
- The embedded dashboard's discovery controls remain disabled while the zero-cost gate is closed.
- The full cascading country/city/category/opportunity prompt builder, live per-node execution monitor, saved searches, and complete run-history/reporting UI are not yet delivered.
- The current research orchestration service uses fixed Qwen and Gemma model IDs. The API research-task route now rejects a model allowlist that does not exactly match those IDs, but this path remains blocked by the production default-deny policy.
- CRM is a useful lead-store foundation, not yet a complete evidence-led CRM. Dedicated normalized evidence records, contact-channel verification, social ownership verification, consent/suppression records, and audit history remain incomplete.
- There is no complete email, WhatsApp Business, social messaging, or automated phone integration. These remain separate future modules and must each pass the zero-cost and compliance gates.
- A local administrator bearer-token layer now protects production API routes; the dashboard keeps the token in memory and n8n uses a shared Header Auth credential. This is source-implemented but not yet runtime-tested or configured on the user's machine. The server still binds to loopback only and rejects remote binding; do not expose it to a LAN or public network.
- Build, typecheck, and automated test execution have not been verified in the user's Windows environment. Static source checks must not be represented as runtime tests.

### Required delivery order

1. Close remaining backend correctness/security gaps and get Windows typecheck/build/tests passing.
2. Complete provider evidence review without opening any provider gate; document each provider's no-card status, terms, quota and hard-stop behavior.
3. Finish the shared CRM evidence/contact/consent model and migration tests.
4. Deliver the actual dashboard prompt builder, cascading selectors, live job/node progress, run history, lead evidence views, and reconciled counts.
5. Align the V4 n8n workflow with backend job contracts and test import/execution in the local n8n instance while the zero-cost gate remains safely closed.
6. Add model adapters only after the exact no-cost and account eligibility checks are satisfied. Keep model execution disabled otherwise.
7. Build communication modules as independent CRM-connected workflows, beginning with a cost-verified and permission-safe email option. Do not assume WhatsApp, social APIs or phone services can be used free.
8. Run small controlled end-to-end tests only after all relevant zero-cost, security, consent and human-approval gates are satisfied.

## Evidence labels

Use CONFIRMED, IMPLEMENTED, TESTED, UNVERIFIED, MISSING and BLOCKED. Static code inspection or syntax validation must never be described as live runtime testing.


## Security implementation update (2026-12-23)

A first local authentication layer is now implemented on the V4 branch:
- Strong administrator token from local `.env`, default-deny when missing/weak.
- Rate-limited login endpoint and constant-time token comparison.
- Protected API routes, dashboard memory-only token handling and shared n8n Header Auth configuration.
- No token in workflow JSON, Git, browser persistent storage or chat.
- This is a local single-administrator control, not multi-user identity, role-based access, remote access or a complete audited user-management system. Keep the backend loopback-only.
- CI is queued/pending; tests, typecheck/build and Windows/n8n runtime remain unverified.
