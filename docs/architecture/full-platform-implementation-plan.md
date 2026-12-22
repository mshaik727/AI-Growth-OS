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

## Current verified repository observations

- The V3 branch contains backend TypeScript/Fastify source and n8n workflow JSON; the inspected tree does not show a dashboard frontend.
- V3 is a 22-node inactive workflow and is only a discovery/qualification/report/proposal-drafting foundation.
- Provider adapters exist for Google Places, OpenStreetMap, Geoapify, Bright Data SERP, LangSearch, Bright Data Web Scraper, LocationIQ, Tavily and SerpAPI.
- The server config currently reads six provider key variables; Tavily and SerpAPI are checked in route registration but are not passed through the server config. This wiring gap must be fixed before those two can be enabled.
- Existing provider quota counters are locally hard-coded defaults; actual provider free-plan quotas and hard billing lockout are not established.
- The dashboard, CRM UI and communication centre are not present in the inspected branch tree.

## Evidence labels

Use CONFIRMED, IMPLEMENTED, TESTED, UNVERIFIED, MISSING and BLOCKED. Static code inspection or syntax validation must never be described as live runtime testing.
