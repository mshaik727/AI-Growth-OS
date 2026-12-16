# Documentation Status — AI Growth OS

**Snapshot:** 2026-12-17  
**Current source-of-truth:** [Current Implementation Reconciliation](CURRENT_IMPLEMENTATION_RECONCILIATION.md)  
**Current acceptance gate:** [Phase 1 Verification and Acceptance Gate](PROJECT_READINESS_STATUS.md)

## Current classifications

| Area | Status | Current evidence / limitation |
|---|---|---|
| API, SQLite, FTS5 | IMPLEMENTED | Linux/Windows CI build and startup pass |
| sqlite-vec and hybrid retrieval | IMPLEMENTED | Windows extension/vector smoke test passes; live embedding account remains unverified |
| Research task queue and worker | IMPLEMENTED | Worker regression test passes in Linux CI |
| Structured extraction and lead candidate mapping | IMPLEMENTED | Automated tests; live provider end-to-end acceptance outstanding |
| Manual review queue and API actions | IMPLEMENTED | Local single-user API only; no role authorization |
| Crawler | IMPLEMENTED WITH LIMITS | Streaming byte cap, DNS pinning and timeouts; strict API option schema rejects local-host override; server-delivered HTML only; no JS rendering or redirects |
| Evidence provenance | PARTIAL | Append-only evidence records exist; per-field pointers, extractor version and security-decision audit remain missing |
| OpenRouter Qwen/Gemma free variants | PUBLICLY VERIFIED; LIVE ACCOUNT TEST PENDING | Current official model pages list configured free IDs; shared 50/day and 20/minute application limits |
| Geoapify | CODE IMPLEMENTED; PROVIDER DISABLED | 3,000-credit local cap and UTC rollover test; Founder account/live query/attribution check pending |
| Cloudflare embeddings | CODE IMPLEMENTED; PROVIDER DISABLED | BGE-M3 1024-dimension adapter and local budget; reindex quota-stop/restart/idempotency tests pass; account/model eligibility and actual neuron usage pending |
| Authentication/authorization | PARTIAL | Local bind and optional token guard; no user/role/tenant model |
| Dashboard | NOT IMPLEMENTED | Founder product decision required |
| Founder Windows acceptance | PENDING | GitHub Windows CI passed; local checkout/database not remotely verified |

## Documentation corrections required in older reports

The following files contain historical descriptions or status statements that are superseded by the current reconciliation:
- `ENGINEERING_READINESS_PHASE4.md` — already marked historical; earlier readiness/test claims are not current acceptance evidence.
- `ENGINEERING_READINESS_RECONCILIATION_AND_PHASE5_PLAN.md` — prior claims that structured extraction, review queue and evidence persistence are absent are outdated.
- `GITHUB_STATUS_REPORT.md` and `final_verification_report.md` — historical Phase 3.1 / earlier Phase 4 snapshots.
- `docs/research/lead-discovery.md` — older text says structured mapping and review API are missing; current source implements them.
- `docs/research/research-workflow.md`, `docs/architecture/system-architecture.md`, and `docs/decisions/architecture-decisions.md` — older Playwright crawler descriptions are superseded by the bounded streaming HTTP crawler.
- `docs/security/security-review.md` and `docs/testing/testing-strategy.md` — earlier CI-pending and test-command status must be read alongside the current CI run.

See the current reconciliation document for exact implemented behavior, source limits, official provider references and remaining acceptance gates.

## Rules for future documentation changes

- Use IMPLEMENTED, PARTIAL, PLANNED or NOT IMPLEMENTED precisely.
- Distinguish automated/mocked tests from live provider tests.
- Cite the exact commit SHA and CI run for every pass claim.
- Public pricing/model pages do not prove the Founder’s account plan or live usage.
- Never describe AI output as factual verification without independent evidence.
- Never claim Phase 1 accepted until every acceptance gate is satisfied.


**Latest CI evidence:** [run 49894730233](https://github.com/mshaik727/AI-Growth-OS/actions/runs/49894730233) passed Linux and Windows on commit `04364c58c430a7ba28cd72be448ffa5d6b7d6f88`. The Linux suite executed the new Geoapify rollover, embedding reindex recovery and crawler API schema tests.
