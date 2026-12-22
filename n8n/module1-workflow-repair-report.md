# Module 1 n8n Workflow Repair Report

**Authoritative workflow:** `n8n/module1-workflow-corrected.json`  
**Repository branch:** `fix/n8n-workflow-dataflow-review`  
**Status:** Updated in GitHub; local n8n import, node validation and end-to-end execution remain UNVERIFIED.  
**Existing live workflow:** Reported ID `TjTBBJIJh8p8GdkG`; this GitHub update does not modify that live instance.

## What was corrected

The previous workflow had three nodes and stopped after POSTing to `/research/tasks`. That endpoint returns a task acknowledgement rather than the full lead result. It could therefore make an accepted task look like the final output.

The corrected workflow now has five connected nodes:

1. **Receive Business Discovery Request** — POST webhook at `/discover`.
2. **Validate Discovery Request** — validates query, location, optional category and a lead limit from 1 to 100 (default 25).
3. **Create and Run Research Task** — POSTs the validated request to the implemented `/research/tasks` route.
4. **Retrieve Completed Research Task** — GETs `/research/tasks/:id` using the returned task ID.
5. **Format Final Lead Results** — parses the database task's `results_json` and returns task status, actual lead records, counts, analysis, verification, sources and timestamps.

## Backend contract verified from source

Inspected `src/api/routes.ts` on this branch:

- `POST /research/tasks` creates the task, awaits `processResearchTask`, then returns `{ id, success, status }`.
- `GET /research/tasks/:id` returns the persisted task record, including `status` and `results_json`.
- `processResearchTask` performs provider discovery, attempts AI orchestration, persists discovered leads and writes final task results.
- Processing errors are caught and task status is set to failed; the POST route can still return an acknowledgement. Therefore the new GET step is necessary to expose the actual final status and results.

Inspected `src/db/index.ts`: `getResearchTask` returns the persisted task row, including `results_json`.

## Important limitations

- The backend's research orchestration currently attempts Qwen and Gemma model calls through `OpenRouterService`. This is not proven compliant with the user's zero-cost-only rule. Model availability, billing behavior and configured gateway routing must be verified before treating AI analysis as enabled.
- If model quota is unavailable, backend code may still complete with raw provider results and a quota-limited research status. The final response exposes that status rather than claiming verified AI analysis.
- The backend persists each discovered result, but this workflow does not independently query the leads table to reconcile saved row counts. The response's discovered count is the number of lead records in task results, not a separately verified database count.
- The workflow relies on the backend doing provider discovery, enrichment/analysis and persistence. It does not duplicate those operations as separate n8n provider branches.
- This is a five-node orchestration workflow, not a claim that every internal backend operation has its own n8n node.

## Validation and deployment status

- **IMPLEMENTED:** GitHub workflow JSON updated on `fix/n8n-workflow-dataflow-review`.
- **IMPLEMENTED:** Five nodes and four directed connections authored; final response now retrieves task results instead of returning only the acknowledgement.
- **CONFIRMED:** Backend route and task-result field names inspected in repository source.
- **UNVERIFIED:** Import compatibility with the user's installed n8n version.
- **UNVERIFIED:** n8n node validator output.
- **UNVERIFIED:** Live webhook execution, actual lead output and database row reconciliation.
- **UNVERIFIED:** Live workflow ID, active state and deployment.
- **NOT CHANGED:** Existing live workflow and activation state.

## Safe test request

```json
{
  "query": "dental clinics",
  "location": "Bengaluru, Karnataka, India",
  "category": "healthcare",
  "limit": 5
}
```

Expected final output should contain `taskId`, `status`, `discoveredLeadCount`, `leads`, `researchStatus`, and timestamps. A failed task must return `success: false` and a clear error field. Do not interpret a task acknowledgement alone as a successful discovery run.

## Next required verification

Import this corrected JSON into a separate inactive staging workflow, validate all five nodes against the installed n8n version, execute the safe test request, inspect the task result and reconcile returned lead IDs with the database. Preserve the currently active production workflow until the staging test passes and a controlled cutover is approved.
