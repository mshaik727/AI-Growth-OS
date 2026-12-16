# Testing Strategy

**Current status:** CI run [49895396385](https://github.com/mshaik727/AI-Growth-OS/actions/runs/49895396385) passed on commit `38afcb48923b44cd9da41bfb4f6e5ba4105dab43`, including the current code/test head `04364c58c430a7ba28cd72be448ffa5d6b7d6f88`. See [current project readiness](../PROJECT_READINESS_STATUS.md).

## CI verification workflow

The repository workflow `.github/workflows/ci.yml` runs:

1. `npm ci`
2. `npx playwright install --with-deps chromium`
3. `npm run typecheck`
4. `npm test`

The Playwright browser install is required for the real-browser crawler tests. A typecheck pass alone is not a test pass.

## Actual test scripts

The authoritative commands are the scripts in `package.json`:

| Command | Coverage | Last observed result |
|---|---|---|
| `npm run test:openrouter` | OpenRouter unit, quota and circuit-breaker tests | 7 + 23 + 7 passed |
| `npm run test:research` | Research orchestration | 12 passed |
| `npm run test:routes` | Fastify route integration, crawler and SSRF tests | 46 passed |
| `npm run test:extractor` | JSON-LD and Microdata content extraction | 5 passed |
| `npm run test:db` | Legacy DB migration, FTS backfill/synchronization and review-queue behavior | Passed |
| `npm run typecheck` | Application and test TypeScript projects | Passed |

The last successful GitHub Actions run completed all of the above. It therefore covered 100 individually counted tests across OpenRouter, research, routes and content extraction, plus the database migration test program. Do not reuse the earlier 95-test figure; it omitted the extractor and database test scripts.

## Test isolation and safety

- Database migration tests create temporary databases and remove their temporary directory.
- The CI runner is a disposable environment; it does not contain the user's original local `data/leads.db`.
- Never point tests at the original local database.
- Live provider calls are not required for the deterministic test suites; mocked services are used where indicated by test code.
- Playwright Chromium is installed in CI before crawler integration tests.

## Coverage limits

Passing tests establish only the behavior covered by those tests. They do not establish:
- complete authentication, authorization or workspace isolation;
- a full provider search → crawl → structured extraction → normalized lead → persistence workflow;
- complete source provenance, human review actions or a frontend;
- production deployment readiness or live provider availability;
- performance targets or production reliability.

Coverage percentages, latency targets and success-rate figures are not reported here because no reproducible coverage or performance benchmark run is currently published.

## Local verification

From a clean checkout:

```bash
npm ci
npx playwright install chromium
npm run typecheck
npm test
```

Use the same Node.js major version as CI (Node 24). On Linux CI, `--with-deps` installs the browser's operating-system dependencies as well.

## Failure handling

1. Preserve the failing CI run and exact commit SHA.
2. Read the failed job log and identify the first failing step.
3. Reproduce with the same Node version and browser prerequisites.
4. Fix the root cause in a feature branch.
5. Re-run the full CI workflow; do not report success based on typecheck alone.

---

## Current CI and test-command correction — 2026-12-17

The earlier CI commit reference and Playwright-crawler test description above are historical. Current CI run [49893038245](https://github.com/mshaik727/AI-Growth-OS/actions/runs/49893038245) passed both jobs on commit `36861b315f012707545f02e602d72f5bee6f33ec`.

The authoritative test commands are those in the current root `package.json`. The Linux full suite includes OpenRouter, research orchestration, API routes, content extraction, database migration, task queue, worker lifecycle, server security, vector/RRF, embedding safety, crawler streaming byte limits and Geoapify UTC quota rollover. The Windows job validates dependency installation, typecheck, production build/start and native SQLite/sqlite-vec vector behavior; it does not run every Linux test suite.

The crawler test is now a local HTTP streaming test, not a Playwright browser test. See [current implementation reconciliation](../CURRENT_IMPLEMENTATION_RECONCILIATION.md).



## Current crawler test prerequisite correction — 2026-12-17

Older instructions above that require installing Playwright Chromium for crawler integration tests are historical. The current untrusted-page crawler uses bounded streaming HTTP(S); the crawler regression tests use local HTTP fixtures and do not launch Chromium. Run `npm test` to execute the crawler byte-limit and API-schema tests. The Playwright package and CI browser-install step remain in the repository, but they are not required by the current crawler test suite.
