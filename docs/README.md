# AI Growth OS Documentation

AI Growth OS is an AI Search & Research Engine. This documentation describes the current implementation and clearly labels design-only material.

## Documentation map

- [Architecture](architecture/) — system design and orchestration
- [AI models](ai-models/) — model roles and configuration
- [Research](research/) — research workflow, lead discovery and provenance
- [Security](security/) — SSRF protection and security review
- [Integrations](integrations/) — external service integrations
- [Testing](testing/) — test strategy and recorded test evidence
- [Operations](operations/) — configuration and operations
- [Architecture decisions](decisions/) — key technical decisions
- [Current implementation reconciliation](CURRENT_IMPLEMENTATION_RECONCILIATION.md)
- [Current project readiness and Phase 1 exit gate](PROJECT_READINESS_STATUS.md)
- [Documentation status](DOCUMENTATION_STATUS.md)

## Quick start (development)

1. Install the Node.js version specified by the repository's CI workflow.
2. Install dependencies with `npm ci`.
3. Create a local `.env` from `.env.example` and supply only credentials for services you have explicitly approved.
4. Run `npm run typecheck`.
5. Run `npm test`.

The current crawler tests use bounded local HTTP fixtures and do not require a Playwright browser. The Playwright dependency remains in the repository, but it is not used to crawl untrusted pages. The test suite requires local runtime prerequisites; a successful typecheck alone does not mean all tests or the production application have passed.

## Important status

The repository is not yet approved to exit Phase 1. Read [PROJECT_READINESS_STATUS.md](PROJECT_READINESS_STATUS.md) for the current evidence, known implementation gaps, CI state and acceptance criteria.

Documents describing planned provenance, enrichment, scoring, exports or CRM workflows are specifications unless the corresponding source implementation and tests are explicitly identified.
