# Current Implementation Reconciliation — AI Growth OS

**Snapshot date:** 2026-12-17  
**Repository:** `mshaik727/AI-Growth-OS`  
**Source commit independently checked:** `04364c58c430a7ba28cd72be448ffa5d6b7d6f88`  
**CI:** [run 49894730233](https://github.com/mshaik727/AI-Growth-OS/actions/runs/49894730233) — Linux and Windows jobs completed successfully.  
**Decision:** **Phase 1 is NOT ACCEPTED. Phase 2 remains BLOCKED.**

This is the current source-of-truth reconciliation for older engineering reports and design documents. It supersedes contradictory historical status statements unless a later, evidence-backed report replaces it.

## 1. Git and CI evidence

- Working branch: `fix/phase1-safety-hardening`.
- PR #4: open, draft, unmerged; targets `integration/phase1-reconciled`.
- Latest checked source/test head: `04364c58c430a7ba28cd72be448ffa5d6b7d6f88`.
- CI run 49894730233 passed:
  - Linux: lockfile install, dependency audit (0 vulnerabilities reported), TypeScript checks, production build, startup smoke test and full test suite.
  - Linux full suite includes crawler streaming byte-limit tests, strict crawler API-option schema tests, Cloudflare embedding safety tests, vector/RRF tests, Geoapify UTC quota-rollover test, and embedding reindex quota-stop/restart-resume/idempotency tests.
  - Windows: dependency install, typecheck, production build, startup smoke test and native SQLite/sqlite-vec vector smoke test.
- CI is automated evidence for GitHub runners, not proof of the Founder’s local checkout or provider accounts.

## 2. Implemented capabilities

| Capability | Current classification | Verified limitation |
|---|---|---|
| Fastify/TypeScript API and SQLite persistence | IMPLEMENTED | Single-user/local operation only |
| FTS5 search | IMPLEMENTED | Available through the Phase 1 dashboard |
| sqlite-vec persistent vectors and hybrid FTS5/vector RRF | IMPLEMENTED; Windows CI smoke-tested | Live embedding account/model acceptance not completed |
| Durable research-task queue, worker claims/leases/recovery | IMPLEMENTED; worker test included in CI | Founder-machine operational test remains |
| JSON-LD and Microdata extraction and candidate mapping | IMPLEMENTED | Extraction quality on live sites not accepted |
| Manual review queue and approve/reject API | IMPLEMENTED | No user identity/role authorization |
| Append-only lead evidence table | IMPLEMENTED; CI VERIFIED | Field-level structured-data pointers, extractor version and crawler security-decision metadata are persisted |
| Bounded streaming HTTP(S) crawler | IMPLEMENTED | Server-delivered HTML only; no JavaScript rendering; redirects not followed |
| API runtime schemas | IMPLEMENTED; path-parameter validation added | Request bodies, query strings and dynamic path identifiers are schema-validated; endpoint tests cover malformed IDs |
| Local bind and Bearer token guard | IMPLEMENTED; dedicated route test added | Token enforcement is single-user local protection, not a multi-user authorization system |
| User-facing dashboard | IMPLEMENTED; browser end-to-end CI PASSED | Founder-machine acceptance pending |
| User/role/workspace/tenant isolation | NOT IMPLEMENTED | Public or multi-user exposure prohibited |

## 3. Crawler and SSRF correction

The current crawler does **not** use Playwright for untrusted pages. It uses DNS-validated, pinned HTTP(S) connections and enforces the response byte ceiling while streaming, before assembling or parsing the body. It rejects compressed responses, oversized declared or streamed bodies, URL credentials and nonstandard public ports; request deadlines and idle timeouts are applied. Redirects are not followed.

This deliberately trades JavaScript-rendered page coverage for a defensible response-memory boundary. Older diagrams or text describing a Playwright/DNS-proxy browser crawler are historical and must not be treated as current behavior.

## 4. Model and zero-cost provider verification

### OpenRouter chat models

The configured IDs are currently listed as free variants on OpenRouter:
- `qwen/qwen3.8-27b:free`
- `google/gemma-4-31b-it:free`

OpenRouter’s public documentation currently states that `:free` variants are zero-priced and limited to 50 requests/day and 20 requests/minute on the Free plan. The application enforces one shared 50/day and 20/minute quota across its configured free models. The model pages and limits can change; recheck before use. Public listing verification is not a live API call or proof of the Founder’s account status.

References:
- https://openrouter.ai/qwen/qwen3.8-27b%3Afree
- https://openrouter.ai/google/gemma-4-31b-it%3Afree
- https://openrouter.ai/collections/free-models

### Cloudflare Workers AI embeddings

- Configured model: `@cf/baai/bge-m3`, 1024 dimensions.
- Cloudflare’s current Workers AI documentation describes a Free allocation of 10,000 Neurons/day, with overage requiring Workers Paid; some individual models require paid billing.
- The application enforces a 500,000 UTF-16 code-unit/day hard cap, but this is not a measurement of provider neuron use. Use a dedicated Workers Free account with no other AI workloads.
- Embeddings remain disabled until the Founder verifies that the actual account is Workers Free, checks the selected model’s eligibility, and confirms actual usage/stop behavior without adding billing or upgrading.

References:
- https://developers.cloudflare.com/workers-ai/platform/pricing/
- https://developers.cloudflare.com/workers-ai/models/bge-m3/

### Geoapify Places

- Official pricing currently lists 3,000 credits/day on Free, no credit card required, up to 5 requests/second, and requires Geoapify plus data-source attribution.
- The application has a 3,000-credit local daily budget, atomically reserves usage before requests, and now refreshes its in-memory quota at UTC midnight. A deterministic UTC rollover test passes in CI.
- This does not verify the Founder’s account plan, live result quality, actual account credit consumption or attribution in the product. Keep the provider disabled until those checks are completed.

Reference: https://www.geoapify.com/pricing/

## 5. Evidence and data handling

The append-only `lead_evidence` table records provider/task identity, discovery and fetched URLs, fetch time, crawl outcome, page title, content hash, structured entity summaries, field-level structured-data pointers, extractor version, crawler security-decision metadata and crawl error. SQLite triggers reject updates and deletes.

Operating policy now documented in [data-retention-policy.md](security/data-retention-policy.md): raw fetched page bodies are not retained; evidence hashes and structured summaries remain append-only; there is no automatic deletion; archival or disposal requires explicit Founder approval and a verified backup.

Not implemented by design:
- automated retention/deletion workflow; any future workflow requires separate Founder approval;
- redirect-chain evidence, because redirects remain disabled.

Do not weaken the current no-redirect crawler policy merely to populate redirect fields.

## 6. Reindex and API security

- Reindex endpoint is bounded to at most 64 records per call; local character budget reservations are atomic and stop further provider requests when exhausted.
- Existing tests cover service enablement, disabled behavior, vector shape validation and concurrent local budget reservation.
- Automated disposable-database tests now cover quota exhaustion, process/database restart, resumption of only missing vectors and repeated-run idempotency using a deterministic embedding adapter. Live Cloudflare provider quota/usage acceptance is still required.
- API defaults to localhost. When a Bearer token is configured it is enforced on dashboard and API routes (except health); non-loopback binding requires a 32-byte-minimum token. A dedicated automated test verifies the guard. There is no user identity, role-based access, workspace isolation or tenant isolation.
- Keep the application local and single-user. Do not expose it publicly or to untrusted users.

## 7. Founder-only acceptance gates

These cannot be truthfully completed from remote repository access alone:
1. Verify Geoapify Free account status and perform a bounded live query with attribution and credit inspection.
2. Verify Cloudflare Workers Free account/model eligibility and inspect actual neuron usage.
3. Run clean install/build/start and API acceptance on the Founder’s actual Windows checkout, first confirming the working tree and protecting the original database.
4. Founder approved the minimal dashboard. It is implemented with research submission, task tracking, saved-result search, provider usage, detailed evidence inspection and Geoapify/OpenStreetMap attribution. Latest browser CI passes; Founder local acceptance remains.

## 8. Release decision

- Phase 1: IN PROGRESS — NOT ACCEPTED.
- Phase 2: BLOCKED until Phase 1 is accepted.
- PR #4: keep draft and unmerged.
- No merge to `main`, deployment, public exposure, paid service activation, billing changes, destructive database operation or branch deletion is authorized.


## 9. Latest regression-test additions

- `test:geoapify`: proves the local daily credit view resets at UTC midnight without restarting the process.
- `test:reindex`: proves quota exhaustion stops the batch, persisted vectors survive a database reopen, remaining records resume, and a repeated reindex is a no-op.
- `test:crawl-schema`: proves unknown crawler options and caller-supplied `allowLocalHost` are rejected, supported bounded options are accepted, and out-of-range batch sizes fail validation.
- All three tests are part of `npm test` and passed in Linux CI run 49894730233. The Windows job passed native SQLite/sqlite-vec checks.
