# Phase 1 data retention and deletion policy

**Status:** Founder-review draft  
**Scope:** Phase 1 Search & Research Engine, local single-user operation

## 1. Data collected and retained

The crawler processes public, server-delivered HTML only. It does not store full fetched page bodies in the research database.

The application may retain:
- lead name, business category, public address, website and public business contact fields;
- research query, location, task status and task result summaries;
- source/provider identity, discovery URL and fetched URL;
- fetch timestamp, crawl outcome, page title and content SHA-256;
- structured-data entity summaries and field-level pointers into the extracted structured-data representation;
- extractor version and crawler security-policy outcome metadata;
- review status, confidence and vector embeddings when the optional embedding provider is explicitly enabled.

Direct lead names, contact details and raw query/location strings are excluded from the external AI quality-review prompt; only aggregate counts are provided to that review step.

## 2. Retention

- Research and lead records remain in the configured local SQLite database until the Founder explicitly authorizes archival or disposal.
- No automatic time-based deletion or background purging is configured.
- Append-only `lead_evidence` records are protected by SQLite triggers that reject updates and deletes.
- Evidence currently stores hashes and structured summaries, not raw page bodies.
- The database is local and single-user. It must not be exposed publicly or shared between untrusted users.

## 3. Deletion and archival

- There is no evidence-deletion API.
- The application must not automatically delete or overwrite the project database or evidence.
- Archival, database rebuild, or deletion requires explicit Founder approval.
- Before any approved disposal, create and verify a restorable backup, identify the exact records/database in scope, and record the approved action. Never use forceful database edits to bypass append-only triggers.
- A future user-facing retention/deletion workflow requires a separate design covering auditability, backup, restore, legal obligations and data-subject requests.

## 4. Security boundaries

- Only public, unauthenticated websites may be crawled. The crawler rejects private-network destinations, validates and pins DNS results, rejects compressed responses and enforces streaming size/time limits.
- Redirects are disabled.
- Do not enter credentials, private customer data or confidential documents into the crawler.
- Keep provider credentials in local environment configuration; never commit them or paste them into source control or chat.
- Keep external providers disabled until their actual Free-plan status and zero-cost behavior have been confirmed.

## 5. Acceptance note

This policy describes the current implementation and conservative operating rules. It does not establish compliance with any specific privacy law or contractual retention obligation. The Founder must approve any future retention period, archival process or deletion request before implementation.
