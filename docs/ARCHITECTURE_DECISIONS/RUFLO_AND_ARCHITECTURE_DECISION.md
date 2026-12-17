# AI Growth OS — Ruflo and Architecture Decision

Decision date: 2026-12-17
Status: Approved architecture direction; adoption remains staged.

## 1. Decision summary

- Keep the MVP runtime simple: TypeScript, Fastify, SQLite/FTS5, sqlite-vec, a durable SQLite task queue and local HTTP/webhook integration with n8n.
- Do not introduce a multi-agent orchestration framework as a runtime dependency for the MVP.
- Ruflo (formerly Claude Flow) may be evaluated as a development-time orchestration aid only, in an isolated branch/worktree.
- Do not add Docker, Redis or PostgreSQL to the initial local MVP without a measured requirement and Founder approval.
- Preserve the strict $0 policy across models, APIs and orchestration.

## 2. Ruflo decision

Selected option: defer runtime adoption; allow a bounded development-only evaluation.

Potential value:
- Coordinate specialized coding/review agents.
- Parallelize documentation and implementation tasks.
- Maintain task dependencies and review checkpoints.
- Reduce repetitive coordination.

Risks and limits:
- Agent coordination does not replace engineering judgment, test evidence or code review.
- Additional agents can increase token use, complexity, duplicate work and conflicting edits.
- Fixed percentage productivity claims are not accepted without a reproducible benchmark on this repository.
- Ruflo/AgentDB storage and HNSW functionality are separate from the application's sqlite-vec retrieval layer.
- No agent may bypass the zero-cost, data-preservation or approval rules.

Adoption gate:
1. Verify exact repository, release, license, Node compatibility and installation instructions from official sources.
2. Evaluate in an isolated development branch.
3. Measure task completion time, defect rate, review burden and actual $0 usage.
4. Confirm no paid model fallback, unapproved network service or secret exposure.
5. Retain only if it provides reproducible benefit without destabilizing the MVP.

Until those gates pass, Ruflo is proposed for development-only evaluation, not an installed or required runtime component.

## 3. Core architecture decisions

| Area | Decision | Reason |
|---|---|---|
| Runtime | Node.js 24+ and TypeScript | Existing project baseline and supported CI |
| API | Fastify | Lightweight typed HTTP service |
| Primary data | SQLite | Local-first and simple operations |
| Lexical search | SQLite FTS5 | Exact and lexical retrieval |
| Vector search | sqlite-vec | Persistent vector retrieval in local data layer |
| Hybrid ranking | FTS5 + vectors + RRF | Combine lexical and semantic recall |
| Queue | Durable SQLite queue | Retry, leases and restart recovery without Redis |
| Crawler | Bounded HTTP(S) fetcher | DNS validation, pinned connections, streaming limits and strict URL policy |
| Browser automation | Playwright for controlled E2E | Not for crawling untrusted pages |
| Dashboard | Local single-user dashboard | Avoid multi-tenant claims |
| n8n | Local HTTP API/webhooks | Avoid runtime MCP dependency |
| Deployment | Local-first initially | No public deployment before security and Founder approval |

## 4. AI model responsibilities

- Research model: summarize retrieved evidence and propose candidates.
- Qualification model: apply a deterministic documented rubric and explain score contributions.
- Quality reviewer: identify omissions, contradictions and unsupported statements.
- Embedding model: produce vectors only when a verified free endpoint is enabled.

No model is an authoritative source of truth. Model output must point to supporting evidence. Gemma is a quality reviewer, not an independent fact verifier.

## 5. Zero-cost routing rules

1. Only explicitly registered exact free model IDs may be selected.
2. No auto, fusion, paid model IDs or automatic paid fallback.
3. Provider activation is deny-by-default.
4. Enforce application quotas and stop on exhaustion.
5. A local cap is not proof of a provider's free quota.
6. Verify account billing and plan before activating an external provider.
7. If terms or account state are unclear, keep the provider disabled.

## 6. Security and data rules

- Validate DNS and pin outbound connections to prevent rebinding/SSRF.
- Reject private/reserved addresses, embedded credentials and disallowed ports.
- Apply timeouts and streaming byte ceilings before body assembly.
- Do not follow redirects in the untrusted-page crawler.
- Keep evidence append-only.
- Do not store API keys in Git or logs.
- Back up before schema migrations or maintenance.
- Never delete or overwrite the Founder’s database without explicit authorization.

## 7. Deferred architecture

Deliberately deferred:
- Multi-user, role-based and tenant-isolated access.
- JavaScript execution on untrusted websites.
- Distributed queue or multi-node deployment.
- Docker, Redis and PostgreSQL.
- Ruflo as a runtime orchestration dependency.
- Public deployment.

Reconsider only when product requirements and measured constraints justify them.

## 8. Change control

Any proposal that changes the runtime database, queue, crawler trust boundary, model billing behavior, data-retention policy, public exposure or deployment model requires a written decision and explicit Founder approval.
