# Module 1 n8n Workflow Repair Report

**Authoritative workflow:** `n8n/module1-workflow-corrected.json`  
**Status:** Corrected structural design; inactive; local n8n import and execution still required.  
**n8n instance:** This repository change does not import, activate, or modify a running n8n instance.

## What changed in this repair

The earlier workflow had a circular Merge-node topology, field-name mismatches after a keep-only-fields Set node, a mismatched array/object shape during deduplication, and direct FreeLLMAPI calls that duplicated application orchestration. It also attempted a POST to `/providers/search`, while the application exposes that endpoint as GET.

The replacement workflow is intentionally small and delegates research orchestration to the existing application API:

1. **Receive Business Discovery Request** — POST webhook at `/discover`, responds with the final HTTP Request node result.
2. **Validate Discovery Request** — validates non-empty `query` and `location`; accepts optional `category`; validates `limit`/ `maxLeads` as an integer from 1 to 100 (default 25).
3. **Run AI Growth OS Research Task** — POSTs the validated JSON to `http://127.0.0.1:3000/research/tasks`.

The application's `POST /research/tasks` route already performs provider search, AI orchestration, and lead persistence. Calling separate provider and model nodes from n8n would duplicate that work and create conflicting data paths.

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

- Workflow JSON structure: generated as valid JSON in this repository update.
- Node parameter compatibility: not yet confirmed by importing into the user's installed n8n version.
- End-to-end execution: not run; requires the local API and n8n instance.
- Security: no API key or credential is embedded in the workflow.
- Activation: not performed.

## Removed obsolete artifact

`n8n/module1-workflow-sdk.ts` was removed because it was an incompatible, stale SDK draft and contradicted the authoritative JSON workflow.

## TypeScript coverage

The blanket `src/workflows` exclusion was removed from both TypeScript configurations. This ensures any tracked TypeScript files in that directory are no longer silently skipped. Typecheck results must be rerun on the target machine after pulling this branch.
