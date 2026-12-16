# Documentation Status

**Status:** PARTIALLY CURRENT — INDEPENDENT VERIFICATION REQUIRED  
**Last reviewed:** 2026-12-16  
**Phase:** Phase 1 — Search & Research (not accepted as complete)

## Important correction

This file previously stated that all documentation, integration tests and security implementations had been verified. That statement is no longer valid as a current repository-wide conclusion. The latest CI run must pass, and several documents still contain design-only or stale implementation descriptions.

The evidence-based current assessment is maintained in [PROJECT_READINESS_STATUS.md](PROJECT_READINESS_STATUS.md). That report supersedes earlier broad readiness claims.

## Documentation inventory

| Area | Current status |
|---|---|
| Architecture and orchestration | Present; must be checked against the final integrated branch |
| AI model roles | Model IDs have current official free-model references; availability and quotas can change |
| Research workflow | Partially implemented; the full crawl-to-lead pipeline is not integrated |
| Lead discovery | Partially stale; structured parsing and DB review queue exist, but lead mapping and review API are incomplete |
| Source provenance | Design specification; full persistent provenance model is not implemented |
| SSRF/security | SSRF controls exist; API authentication, authorization and tenant isolation are not demonstrated |
| Testing | Tests exist; latest GitHub Actions verification has not yet passed |
| Operations/configuration | Present; must be updated after final environment and provider decisions |

## Required documentation rules

- Label each capability **IMPLEMENTED**, **PARTIAL**, **PLANNED**, or **NOT IMPLEMENTED**.
- A design document is not evidence that a feature exists.
- A typecheck is not a test-suite pass.
- A local test report is not a GitHub Actions result.
- A database constant is not proof of a provider's current quota or free availability.
- Update this file only after verifying the source branch and test evidence.
