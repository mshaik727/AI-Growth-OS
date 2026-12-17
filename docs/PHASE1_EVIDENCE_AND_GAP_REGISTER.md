# Phase 1 — Evidence Reconciliation and Gap Register

**Review date:** 2026-12-17  
**Repository:** `mshaik727/AI-Growth-OS`  
**Evidence branch:** `docs/phase1-evidence-reconciliation`  
**Evidence branch base / inspected engineering commit:** `1fcc6a616699e780549f7b1efaaddddf4a51f848`  
**CI run:** [GitHub Actions run 50063069925](https://github.com/mshaik727/AI-Growth-OS/actions/runs/50063069925)  
**PR:** [#4 — Phase 1 foundation and safety hardening](https://github.com/mshaik727/AI-Growth-OS/pull/4)

## 1. Decision and evidence standard

This register distinguishes:
- **VERIFIED IN SOURCE:** the named code was inspected at the recorded commit.
- **TESTED IN CI:** the named automated test or workflow step completed successfully on that commit.
- **HISTORICAL:** evidence belongs to an earlier commit/run and is not silently treated as current.
- **UNVERIFIED:** no direct evidence was available in this review.
- **GAP:** a test, implementation, operational check or record is still required.

**Scope-limited conclusion:** The Phase 1 local engineering foundation has substantial source and CI evidence. This is not proof of full commercial-product completion, live provider access, zero-cost account billing, multi-user security, or successful operation on the Founder’s local computer. The earlier Phase 1 engineering-foundation acceptance remains limited to the scope stated in `PHASE1_FINAL_ACCEPTANCE.md`; this register supersedes unsupported or ambiguous evidence claims.

## 2. Exact CI evidence

GitHub Actions API returned the following run metadata:

| Field | Observed value |
|---|---|
| Run ID | `50063069925` |
| Event | `pull_request` |
| Branch | `fix/phase1-safety-hardening` |
| Head commit | `1fcc6a616699e780549f7b1efaaddddf4a51f848` |
| Created | `2026-12-17T13:23:40Z` |
| Completed | `2026-12-17T13:25:06Z` |
| Overall conclusion | `success` |

Both jobs report the same head commit and successful conclusion:

| Job | Job ID | Conclusion |
|---|---:|---|
| Typecheck, dependency audit and tests | `154338700353` | SUCCESS |
| Windows native SQLite and vector extension smoke test | `154338701031` | SUCCESS |

### Linux job steps observed as successful

- Checkout and Node setup.
- Install dependencies from lockfile.
- Dependency audit.
- Install Playwright Chromium.
- Typecheck application and tests.
- Build production output.
- Smoke-test production server startup.
- Run test suites.

The retrieved Linux job log contains successful outputs for these suites/groups:
- OpenRouter basic tests: 7 passed.
- OpenRouter comprehensive tests: 23 passed.
- OpenRouter circuit tests: 7 passed.
- Research orchestration: 12 passed.
- API routes E2E: 60 passed, 0 failed, 0 skipped.
- Content extractor: 5 passed.
- Server bind/CORS security: 11 passed.
- Additional successful test commands/groups for authentication, database migrations, durable research queue, worker lifecycle, sqlite-vec/hybrid RRF, Cloudflare embedding safety, crawler byte limits, Geoapify quota rollover, embedding reindex recovery, and crawler API schema.

**Do not sum these displayed group counts into a canonical total.** The workflow output does not establish that every displayed group is a disjoint set of tests, and other test commands report success without a numeric count. Do not repeat the historical 101 or 95 figures as the count for this commit.

The dependency audit step completed successfully; the retrieved output reported zero vulnerabilities. This is evidence about the dependency tree at this commit and run, not a guarantee that future advisories will not appear.

### Windows job steps observed as successful

- Dependency installation.
- Application and test typecheck.
- Production build.
- Production server startup smoke test.
- Native sqlite-vec Windows smoke test.

The retrieved log identifies a Windows Server 2025 runner, Node.js 24.23.0 and npm 11.21.3. It reports 164 packages installed and zero audit vulnerabilities. The native sqlite-vec test and vector persistence/hybrid RRF smoke tests completed successfully.

**Interpretation:** This is actual GitHub-hosted Windows CI evidence. It is not a test of the Founder’s Windows 11 laptop, local working tree, local databases, or provider accounts.

## 3. Source inspection findings

The following files were inspected on `fix/phase1-safety-hardening` at commit `1fcc6a616699e780549f7b1efaaddddf4a51f848`:

| Area | Source inspected | Finding |
|---|---|---|
| SQLite, FTS5, vectors, quota persistence | `src/db/index.ts` | FTS5 virtual table, sqlite-vec vector table and quota reservation logic are present. |
| HTTP server and routes | `src/server.ts`, `src/api/routes.ts` | Fastify server and API routes are present. |
| Crawler transport | `src/services/CrawlerService.ts`, `src/services/DnsProxy.ts` | Bounded HTTP(S) crawler and destination validation/pinned-connection protections are present. |
| AI gateway | `src/services/OpenRouterService.ts` | Free-model validation and application quota reservation logic are present. |
| Cloudflare embeddings | `src/services/CloudflareEmbeddingService.ts` | Provider enablement and application budget gates are present. |
| Geoapify | `src/providers/GeoapifyProvider.ts` | Provider enablement and local credit accounting are present. |
| API integration/security tests | `src/api/__tests__/routes.e2e.test.ts` | Tests cover mocked research, provider gates, privacy checks, quota endpoints and crawler URL validation. |
| OpenRouter quota tests | `src/services/OpenRouterService.comprehensive.test.ts` | Tests cover model registry flags, shared reservations, rolling-window counts and quota blocking. |
| Cloudflare budget tests | `src/services/CloudflareEmbeddingService.test.ts` | A concurrent local budget test asserts that only one over-budget request reaches the mocked fetch. |

These are source-inspection findings and references to CI test files. They do not imply that every possible adversarial input or real provider route was tested.

## 4. Security evidence correction — crawler redirects and DNS rebinding

### What the current tests demonstrate

In `src/api/__tests__/routes.e2e.test.ts`, the suite includes tests for:
- Rejection of `file:`, `javascript:` and `data:` schemes.
- Blocking selected private IPv4 addresses.
- Blocking selected private IPv6 and IPv4-mapped IPv6 addresses.
- Blocking link-local, unspecified and multicast examples.
- Handling of localhost according to the crawler's local-host setting.
- A DnsProxy connection-time validation test.

### Defect in the redirect test's evidentiary value

The test named **“Connection-time validation blocks redirects to private IPs via DnsProxy”** starts its crawl at `http://127.0.0.1:<port>/redirect` while crawler local-host access is disabled. The initial URL is itself a loopback address. The crawler can reject that initial URL before reaching the test HTTP server and before receiving its redirect response.

Therefore, this test does **not** prove that a public initial URL was fetched, that an HTTP redirect response was received, and that the redirect destination was rejected. It must not be cited as proof of that complete redirect scenario.

The current crawler policy is to disable automatic redirect following. The test suite should separately prove that behavior using a permitted local test transport or a controlled public-origin fixture without weakening production SSRF protections.

### Required engineering test cases

The following are **GAPS / NOT YET VERIFIED**, not completed fixes:
1. A controlled test origin returns a redirect to loopback/private IPv4; prove the crawler never connects to the target.
2. A controlled test origin returns a redirect to private IPv6 and IPv4-mapped IPv6; prove the target is never contacted.
3. DNS resolution returns a public address during initial validation and a private address at connection time; prove connection-time validation blocks it.
4. Mixed DNS answers containing both public and prohibited addresses; prove the entire destination is rejected according to policy.
5. Redirect chains and multiple redirect hops; prove redirects are not followed at all.
6. DNS timeout, resolver failure, malformed answers and connection errors; prove fail-closed behavior.
7. IPv4-mapped IPv6, IPv6 unique-local, link-local, multicast, unspecified and other special-use ranges; verify coverage against a maintained IP classification source.
8. Verify the actual HTTP client uses the validated/pinned address while preserving correct Host and TLS SNI behavior.
9. Verify connection pooling/keep-alive cannot reuse a connection in a way that bypasses the destination validation policy.

No production crawler code was changed as part of this evidence reconciliation.

## 5. Zero-cost controls — precise claim boundaries

### OpenRouter

**VERIFIED IN SOURCE:** the application has a registry of explicitly configured free model IDs, validates the free-model suffix/registry status, reserves a shared application quota in SQLite, and rejects requests when the application quota is exhausted.

**TESTED IN CI:** unit/integration tests exercise free-model validation, shared reservations, per-minute window counting, daily quota blocking and rollback behavior.

**NOT VERIFIED:** whether the Founder’s actual upstream account is eligible, whether every gateway route behind a configurable OpenAI-compatible base URL is genuinely zero-priced, whether any upstream auto-routing/paid fallback is disabled, and whether a live call succeeds under the current account terms.

A `:free` model identifier alone is not proof that a gateway cannot route to a paid upstream. Any FreeLLMAPI connection must be pinned to exact approved IDs and have paid/automatic fallback disabled and independently checked before use.

### Geoapify

**VERIFIED IN SOURCE:** provider registration is gated by explicit allowlisting and a Free-plan confirmation setting; local credit accounting and UTC rollover tests exist.

**TESTED IN CI:** mocked tests exercise disabled behavior, explicit confirmation, pagination/credit reservation and quota rollover.

**NOT VERIFIED:** the Founder’s actual account plan, current account quota, actual credit consumption, live result behavior or rendered attribution. Keep disabled until the account and a bounded live test are confirmed.

### Cloudflare Workers AI

**VERIFIED IN SOURCE:** provider enablement requires explicit configuration/confirmation; the service has an application-side daily input budget and tests for budget enforcement.

**TESTED IN CI:** mocked fetch tests, disabled-provider behavior, privacy-redaction behavior and concurrent application-budget reservation.

**NOT VERIFIED:** actual account plan, current model eligibility, real neuron consumption, provider-side overage behavior or billing configuration. An application character cap is not a provider billing guarantee. Keep disabled until independently checked.

### General rule

Public pricing pages, model catalogue entries, environment flags, mock fetches and local counters do not prove private account eligibility or actual zero-cost provider use. No provider may be described as live-verified without a real, bounded request and inspection of the account's usage/billing state.

## 6. Operational evidence still missing

These checks require the Founder’s local machine or account access and cannot be claimed from remote repository inspection:

| Check | Status | Safe evidence required |
|---|---|---|
| Founder Windows 11 clean install/build/start | UNVERIFIED | Capture current working-tree status first; use documented install/build/start commands; do not overwrite local changes. |
| Preserve `data/leads.db` and `data/f5d3_verify.db` | UNVERIFIED | Record file paths, sizes, timestamps and cryptographic hashes before/after a read-only verification; no migrations or writes. |
| Live OpenRouter/FreeLLMAPI routing | UNVERIFIED | Exact endpoint/model route, no paid fallback, bounded request, usage record and no billing event. |
| Geoapify account | UNVERIFIED | Confirm Free plan and quota in account UI; perform a bounded request only after approval; record credit delta and attribution. |
| Cloudflare account | UNVERIFIED | Confirm Workers Free plan/model eligibility; inspect neuron usage and account billing; no upgrade or paid overage. |
| Founder dashboard acceptance | UNVERIFIED | Run locally and verify the approved workflows and visible source attribution. |

Do not ask the Founder to paste API keys, tokens or secrets into chat.

## 7. Git and change-control state

At the review point:
- PR #4 was open, draft and unmerged.
- PR head: `1fcc6a616699e780549f7b1efaaddddf4a51f848`.
- PR target: `integration/phase1-reconciled`.
- The successful CI run was triggered by a pull-request event on that head.
- This evidence register is documentation-only and is based on that engineering head.
- No source code, database, provider configuration, main branch, merge state or deployment is changed by this register.

## 8. Corrected acceptance wording

Use this wording consistently:

> **Phase 1 engineering foundation:** source implementation and automated GitHub-hosted Linux/Windows CI are evidenced at commit `1fcc6a616699e780549f7b1efaaddddf4a51f848`, with successful run `50063069925`. This supports acceptance of the defined local engineering-foundation scope. It does not certify comprehensive adversarial SSRF coverage, Founder-machine operation, preservation of the Founder’s local databases, live provider eligibility, or zero-cost upstream routing. Those remain explicit verification gates. The complete AI Growth OS product is not complete.

Do not use older “Phase 1 NOT ACCEPTED” statements as current status without identifying their commit/run snapshot. Do not silently erase them; label them historical and point to this register as the current evidence reconciliation.

## 9. Work permitted now versus later

**Documentation-only work in the current Phase 2 boundary:**
- Link this register from Phase 1 status documents.
- Correct stale status/commit/run references.
- Label unverified claims accurately.
- Carry the engineering test cases and Founder-only operational checks into the requirements traceability and acceptance plan.

**Engineering work requiring the appropriate implementation phase/authorization:**
- Add and run the missing adversarial SSRF/DNS-rebinding tests.
- Fix any defect those tests actually demonstrate.
- Re-run CI on the resulting source commit.
- Perform Founder-machine and provider-account acceptance using safe, non-destructive procedures.

No code change should be made solely to make the acceptance report look complete.


---

## 10. Follow-up security remediation — 2026-12-17

**Engineering branch:** `fix/phase1-safety-hardening`  
**Current head at this snapshot:** `8bb47b01973f80c3fb82e13b9419f7c2d4718a6e`  
**Review PR:** [#4](https://github.com/mshaik727/AI-Growth-OS/pull/4)  
**CI run:** [50081999530](https://github.com/mshaik727/AI-Growth-OS/actions/runs/50081999530)

### Defect discovered

The first adversarial mixed-answer test failed because `resolveAllAddresses()` only inspected the first address returned by each DNS family. This could miss a private address if a resolver returned a public address first and a private address later in the same A or AAAA response.

### Correction applied

The engineering branch now iterates over every returned IPv4 and IPv6 answer, normalizes each answer and returns the complete deduplicated set for the crawler's private-address and pinning checks. The previous misleading redirect test, which began at a loopback URL blocked before the test origin was contacted, was removed.

### New adversarial tests

- DNS changes from a pinned public IPv4 answer to a private IPv4 answer before transport.
- A previously pinned public address changes to a different public address.
- A mixed A response contains a public address followed by a private address.
- A public A answer is paired with a private IPv6 AAAA answer.
- DNS resolver failure rejects before an HTTP connection.
- Actual 301, 302, 303, 307 and 308 responses are received; the redirect destination is asserted to receive zero requests.

### Verification snapshot

- Linux CI job in run `50081999530`: **SUCCESS**. Dependency installation, audit, typecheck, production build, startup smoke test and the full test command completed successfully. The crawler test command printed `Crawler streaming and adversarial DNS/redirect tests passed`.
- Windows CI job in the same run: **SUCCESS**. Dependency installation, typecheck, production build, startup smoke test and native sqlite-vec Windows smoke test all completed successfully.
- The earlier first attempt `50081194409` failed in the mixed-answer test. That failure is retained as evidence that the test detected the resolver defect; it is not counted as a successful run.

### Still unverified

- Founder’s Windows 11 installation and local runtime.
- Preservation of `data/leads.db` and `data/f5d3_verify.db` on the Founder’s machine.
- Live provider account eligibility, actual free quota, upstream route restrictions, billing state and successful bounded API calls.

The DNS-answer handling defect is corrected in the engineering branch, but this change is not merged. The pull request remains open/draft for review. This remediation does not close the Founder-only operational or provider-account gates.


## 11. Founder-machine verification tooling — 2026-12-17

A safe local verification script has been added to the engineering branch:

- `scripts/verify-founder-windows.ps1`
- It records SHA-256, size, existence and last-write timestamp for `data/leads.db` and `data/f5d3_verify.db` before and after its checks.
- It runs TypeScript typecheck, production build, startup smoke test and crawler/adversarial SSRF tests.
- It does not run database migrations, read SQL contents, call external providers or print secrets.
- The startup smoke-test helper was changed to inject an isolated temporary SQLite database and clean it up, rather than defaulting to `data/leads.db`.

**Linux verification:** run `50082785305` completed the Linux job successfully, including typecheck, build, isolated startup smoke test and full test suite.

**Windows CI verification:** run `50082785305` completed successfully on Windows Server 2025. Dependency installation, typecheck, production build, the isolated startup smoke test and native sqlite-vec smoke test all passed. This tests the updated smoke-start helper on a GitHub-hosted Windows runner; it does not execute the Founder-specific PowerShell script or test the Founder’s local databases.

**Founder’s actual Windows 11 verification:** NOT RUN. The script is ready, but ChatGPT cannot execute a process on the Founder’s local computer. The Founder or the already-open local Claude Code session must run it once and return its output. This is the only remaining way to produce evidence from that specific machine without granting unsafe remote access.

The script's presence is not itself evidence that either local database was checked. Both local database-preservation and local Windows runtime statuses remain **UNVERIFIED** until the script completes on the Founder’s machine.
