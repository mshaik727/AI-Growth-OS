# Documentation Status

**Status:** PARTIALLY CURRENT — FINAL ACCEPTANCE PENDING  
**Snapshot:** 2026-12-16  
**Phase:** Phase 1 — Search & Research (not accepted)

The current evidence-based gate is [PROJECT_READINESS_STATUS.md](PROJECT_READINESS_STATUS.md).

## Current documentation map

| Area | Status |
|---|---|
| Architecture / orchestration | Present; final integrated-code cross-check still required |
| AI model roles | Free model IDs documented; provider availability and quotas must be rechecked |
| Research workflow | Search-to-crawl-to-structured-candidate pipeline implemented on integration branch; vector/semantic retrieval is not implemented; CI pending |
| Lead discovery | Updated for structured enrichment, partial evidence metadata and review endpoints |
| Source provenance | Append-only relational evidence rows and lead metadata are implemented; redirect chains, per-field evidence and security decision audit remain planned |
| Vector search | Not implemented; sqlite-vec is an unused dependency and no free embedding provider is verified |
| Security | Local-only default and optional token guard implemented in code; CI pending; no roles or tenant isolation |
| Testing | Regression tests added; current integration CI pending |
| Dependency safety | Patched transitive dependencies; `npm audit` reported 0 vulnerabilities and `npm ci` passed on the tested integration commit; rerun on final head |
| Frontend / operations | No integrated dashboard or verified production build |

## Documentation rules

- Mark capabilities IMPLEMENTED, PARTIAL, PLANNED or NOT IMPLEMENTED.
- A design document is not proof of implementation.
- A successful typecheck is not a successful test run.
- A mocked integration test is not a live-provider acceptance run.
- A CI pass on an earlier commit does not certify the current branch head.
- CORS is not authentication.
- Provider quotas and free terms must be verified from current official sources.
