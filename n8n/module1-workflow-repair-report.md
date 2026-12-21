# Module 1 n8n Workflow Repair Report

**Authoritative workflow:** `n8n/module1-workflow-corrected.json`  
**Status:** Corrected structural design; inactive; local n8n import and end-to-end execution remain required.  
**n8n instance:** Repository changes do not import, activate, or modify a running n8n instance.

## What changed in this repair

The earlier workflow had a circular Merge-node topology, field-name mismatches after a keep-only-fields Set node, a mismatched array/object shape during deduplication, and direct model/provider calls that duplicated application orchestration. It also attempted a POST to `/providers/search`, while the application exposes that endpoint as GET.

The replacement workflow is intentionally small and delegates research processing to the existing application API:

1. **Receive Business Discovery Request** — POST webhook at `/discover`, responds with the final HTTP Request node result.
2. **Validate Discovery Request** — validates non-empty `query` and `location`; accepts optional `category`; validates `limit`/`maxLeads` as an integer from 1 to 100 (default 25).
3. **Run AI Growth OS Research Task** — POSTs the validated JSON to `http://127.0.0.1:3000/research/tasks`.

The API route creates a research task and calls the application's `processResearchTask` handler. The n8n workflow does not independently call provider or model endpoints. This avoids duplicating orchestration and creating conflicting data paths.

**Response semantics:** the route currently returns a task acknowledgement containing `id`, `success`, and `status`; it does not return a complete list of discovered leads in the immediate HTTP response. The webhook therefore returns that acknowledgement/status response. Results should be retrieved through the application's task/result APIs or database-backed UI, according to the application's implemented interface.

## Runtime prerequisites

- The AI Growth OS API must be running on the same Windows machine and listening on `127.0.0.1:3000`.
- n8n must run on that same machine. If n8n is later moved to Docker or another host, change the API URL to a reachable host address.
- The application must have its own configured model credentials and provider settings. The workflow does not contain API keys.
- Import the workflow while inactive, then test with a small request before considering activation.

## Request example

```json
{
  "query": "dental clinics",
  "location": "Bengaluru, Karnataka, India",
  "category": "dental clinics",
  "limit": 10
}
```

## Validation status

- **Workflow file:** standard n8n importable workflow JSON; it must not be passed to a Workflow SDK JavaScript parser.
- **JSON structure:** parsed and inspected; 3 nodes, 2 directed connections, no cycle; workflow remains inactive.
- **Node parameter compatibility:** Claude reports that the official n8n `validate_node_config` MCP validator returned `valid: true` for all three nodes: Webhook v2, Code v2, and HTTP Request v4.2. This is a reported result; raw validator output was not included in the repository.
- **TypeScript:** Claude's local audit reports `npm run typecheck` passed with zero errors. ChatGPT did not execute commands on the user's Windows machine.
- **Tests:** Claude's local audit reports 44 tests passed and 2 Playwright E2E crawler/DnsProxy tests could not run successfully because `chrome-headless-shell.exe` was missing. No browser was installed. ChatGPT did not independently rerun the local suite.
- **API route:** independently inspected in `src/api/routes.ts`; `POST /research/tasks` exists. It creates a task, invokes `processResearchTask`, then returns an acknowledgement/status object. The route catches processing exceptions and logs them, so HTTP success alone should not be interpreted as proof that research completed successfully.
- **Security:** the workflow JSON contains no embedded API key or credential.
- **Activation:** not performed.

## Removed obsolete artifacts

- `n8n/module1-workflow-sdk.ts` was removed because it was an incompatible, stale SDK draft.
- `n8n/ai-growth-os-module1-workflow.ts` was also removed during independent review. It was a separate, obsolete 13-node SDK draft containing stale/nonexistent endpoint assumptions and conflicting logic. It is not the authoritative workflow.
- The authoritative deliverable is only `n8n/module1-workflow-corrected.json`.

## TypeScript coverage

The blanket `src/workflows` exclusion was removed from both TypeScript configurations. The main TypeScript configuration includes `src/**/*` and excludes test files; the test configuration includes `src/**/*.ts` and no longer blanket-excludes `src/workflows`.

## Local Audit Results (reported by Claude, 2026-12-21)

- **TypeScript:** `npm run typecheck` passed with 0 errors.
- **Tests:** 44 tests passed; 2 Playwright E2E crawler/DnsProxy tests failed because local `chrome-headless-shell.exe` binaries were missing.
- **n8n node validation:** Claude reports all 3 nodes returned `valid: true` from `validate_node_config`.
- **API route:** `POST /research/tasks` exists in `src/api/routes.ts`.
- **Not verified:** importing the JSON into the user's installed n8n instance; executing the webhook against a running local API; verifying completed research and persisted leads; activation. Activation is intentionally deferred.

## Independent GitHub review (2026-12-21)

- Confirmed the branch contains the 3-node authoritative JSON and the raw API URL (not Markdown link syntax).
- Confirmed the API route exists and returns a task acknowledgement/status response.
- Found and removed the second obsolete TypeScript SDK workflow draft, which the earlier report had not accounted for.
- The PR remains open and in draft state. No merge or workflow activation was performed.
