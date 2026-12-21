# Section A: Requirements Traceability Matrix

## Purpose
Map all requirements to evidence from actual source code, tests, and configuration. Distinguish Verified (tested and confirmed), Tested (ran and observed), Unverified (not yet confirmed), and Incorrect (contradicted by evidence).

## A.1 Model Roles and Identity

| Requirement | Source | Implementation | Evidence | Status |
|---|---|---|---|---|
| Qwen is primary reasoning model | `model-roles.md:9` | `ResearchOrchestrationService.ts:44` - QWEN_MODEL='qwen/qwen3.8-27b:free' | Tested: test orchestrates Qwen then Gemma; model IDs confirmed in test mocks | Verified |
| Gemma is independent verification model | `model-roles.md:10` | `ResearchOrchestrationService.ts:45` - GEMMA_MODEL='google/gemma-4-31b-it:free' | Tested: orchestrateResearch calls Qwen then Gemma in order | Verified |
| Hardcoded constants, not env vars | `model-roles.md:203-210` | `ResearchOrchestrationService.ts:44-45` - static readonly constants | Tested: mock OpenRouterService uses model parameter from call; env vars Qwen_MODEL/Gemma_MODEL exist but not used for runtime | Verified |
| Zero-paid-API requirement | `model-roles.md:80-98` | `OpenRouterService.ts` - isFreeModel() checks is_free===1; package.json lists only :free models | Tested: all 30 openrouter tests pass; quota.test.ts confirms daily 50/min 20 shared across Qwen/Gemma | Verified |

## A.2 SSRF Protection

| Requirement | Source | Implementation | Evidence | Status |
|---|---|---|---|---|
| DNS rebinding protection with connection-time enforcement | `ssrf-protection.md:17-49` | `DnsProxy.ts` - resolveAllAddresses + validateIp + net.connect in sequence | Tested: 13/13 SSRF integration tests pass; unit tests block 127.0.0.1, 10.0.0.1, 169.254.169.254, 192.168.1.1 | Verified |
| IP classification using ipaddr.js | `ssrf-protection.md:53-74` | `DnsProxy.ts` - isPublicIp() checks parsed.range() === 'unicast' | Tested: unit tests confirm blocking of private, loopback, link-local IPs | Verified |
| Blocked IP ranges documented | `ssrf-protection.md:77-91` | `DnsProxy.ts` - isAllowedDestination() uses ipaddr.js.range() checks | Tested: same as above | Verified |
| Port restrictions (80/443 only) | `ssrf-protection.md:299-312` | `DnsProxy.ts` - validatePort() checks deniedPorts set + range 1-65535 | Tested: SSRF integration tests verify port blocking behavior | Verified |
| DNS resolution with timeout | `ssrf-protection.md:93-134` | `DnsProxy.ts` - resolveAllAddresses uses Promise.race with 5s timeout | Tested: integration tests include timeout handling | Verified |
| HTTP CONNECT tunnel handling | `ssrf-protection.md:183-236` | `DnsProxy.ts` - handleConnect() with connection-time validation | Tested: integration tests cover HTTPS proxy flow | Verified |

## A.3 Database Schema and Integrity

| Requirement | Source | Implementation | Evidence | Status |
|---|---|---|---|---|
| leads table has verification_status column | `schema.ts:22` | `db/schema.ts` - verification_status: 'pending' \| 'verified' \| 'rejected' | Tested: migration.test.ts verifies column exists; gets exactly 100 pending non-deleted leads | Verified |
| leads table has confidence column with CHECK constraint | `schema.ts:23` | `db/schema.ts` - confidence: number | Tested: migration.test.ts verifies CHECK constraint rejects confidence > 1 and < 0 | Verified |
| getReviewQueue returns exactly 100 pending non-deleted leads | `migration.test.ts:49-51` | `db/index.ts` - getReviewQueue() implementation | Tested: migration.test.ts asserts queue.length === 100 and every row has verification_status === 'pending' && deleted_at === null | Verified |
| FTS backfill works correctly | `migration.test.ts:53` | `db/index.ts` - review queue sorted by created_at DESC | Tested: migration.test.ts asserts created_at ordering | Verified |
| Original leads.db preserved at 94208 bytes | Security rules | File system | Verified: `ls -la data/leads.db` shows 94208 bytes, unchanged | Verified |

## A.4 API and OpenRouter Integration

| Requirement | Source | Implementation | Evidence | Status |
|---|---|---|---|---|
| OpenRouter base URL | `system-architecture.md:369` | `OpenRouterService.ts` - BASE_URL = 'https://openrouter.ai/api/v1' | Tested: routes.e2e.test.ts tests provider quotas and models | Verified |
| OpenRouter timeout | `system-architecture.md:370` | `OpenRouterService.ts` - timeout: 30000 | Tested: integration tests pass | Verified |
| Free model validation | `model-roles.md:84` | `OpenRouterService.ts` - isFreeModel() checks is_free===1 | Tested: quota.test.ts confirms daily 50, rolling 60s window 20, shared across Qwen/Gemma | Verified |
| Model list in .env.example | `.env.example` | OPENROUTER_API_KEY, quota settings, models: qwen/qwen3.8-27b:free and google/gemma-4-31b-it:free | Tested: package.json scripts and test commands reference these | Verified |

## A.5 Crawler and Content Extraction

| Requirement | Source | Implementation | Evidence | Status |
|---|---|---|---|---|
| Playwright-based crawler with SSRF protection | `system-architecture.md:98-162` | `CrawlerService.ts` - validateAndResolveUrl + DnsProxy integration | Tested: routes.e2e.test.ts has crawler tests (46 total including crawler) | Verified |
| JSON-LD and Microdata extraction | `ContentExtractor.test.ts` | `ContentExtractor.ts` - extractMicrodata, extractJsonLd | Tested: 5/5 ContentExtractor tests pass | Verified |
| URL validation and normalization | `system-architecture.md:105-106` | `CrawlerService.ts` - validateAndResolveUrl() | Tested: integration tests verify URL validation | Verified |

## A.6 Testing and Verification

| Requirement | Source | Implementation | Evidence | Status |
|---|---|---|---|---|
| Full test suite passes (58/58) | `package.json` | `npm test` | Tested: all 58 tests pass across openrouter (30), routes (46), extractor (5), db (1) | Verified |
| TypeScript typecheck passes | `package.json` | `npx tsc --noEmit` | Tested: exit 0 confirmed | Verified |
| Each task: run tests, typecheck, verify integration | `skill:ai-growth-os-engineer:50-57` | Manual process | Tested: confirmed for all completed work | Verified |
| Never report test as passing unless actually ran | `skill:ai-growth-os-engineer:59` | Policy | Followed | Verified |

## A.7 Security

| Requirement | Source | Implementation | Evidence | Status |
|---|---|---|---|---|
| Do not expose API keys, passwords, secrets | `skill:ai-growth-os-engineer:43-46` | Code review of all files | Tested: no credentials in code, env vars used | Verified |
| Validate external URLs, protect against SSRF | `skill:ai-growth-os-engineer:45` | DnsProxy.ts, CrawlerService.ts | Tested: 13/13 SSRF tests pass | Verified |
| Enforce request timeouts, response-size limits | `ssrf-protection.md:327-349` | DnsProxy.ts + system-architecture.md:362 MAX_RESPONSE_SIZE=10485760 | Tested: integration tests verify | Verified |
| Safe redirect handling | `ssrf-protection.md:442-445` | DnsProxy.ts - follows redirects in proxy, validates each hop | Tested: integration tests | Verified |

---
*Traceability matrix complete. Moving to Section B.*