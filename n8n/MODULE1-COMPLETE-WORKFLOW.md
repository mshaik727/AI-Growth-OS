# AI Growth OS — Module 1 complete n8n workflow

## Artifact

- Import file: `n8n/module1-complete-workflow.json`
- Workflow name: **AI Growth OS — Module 1 — Complete Business Discovery & Lead Generation**
- Nodes: 14, connected linearly
- Activation: `active: false` (intentionally inactive)
- Backend: `http://127.0.0.1:3000`
- Webhook: POST `/webhook/ai-growth-os/discover` after import and activation

## Request

```json
{
  "query": "Dental clinics",
  "location": "Bengaluru, Karnataka, India",
  "category": "Healthcare",
  "limit": 50
}
```

The workflow accepts `limit` or `maxLeads`, from 1 through 100. Query and location are required.

## 14 stages

1. **Receive Discovery Request** — webhook entry point.
2. **Validate Discovery Request** — validates and normalizes the request and generates a workflow-run ID.
3. **Check Provider Availability** — reads the backend provider registry quota/availability snapshot.
4. **Plan Discovery** — records the actual available providers and discovery parameters.
5. **Discover Businesses** — calls the backend provider registry.
6. **Normalize and Deduplicate** — normalizes provider results, removes duplicate websites/businesses and caps the result set.
7. **Enrich Business Websites** — uses the backend's DNS-validated crawler, bounded to one page per business URL.
8. **Extract Public Contacts** — extracts public email/phone strings from crawled website HTML and retains the website evidence URL.
9. **Verify Lead Evidence** — computes evidence completeness and flags missing fields; it does not claim external validation of phone/email ownership.
10. **AI Lead Qualification** — calls the configured backend model gateway using the existing Qwen free-model candidate. The HTTP node continues on error so the run can use a deterministic evidence-completeness fallback.
11. **Apply AI Qualification** — parses the model's JSON response, clamps the score to 0–100, or applies the fallback score when the model is unavailable.
12. **Persist Qualified Leads** — writes each lead to the shared leads database and stores `workflowRunId`, evidence, verification notes and qualification metadata.
13. **Verify Database Persistence** — reads the records back from SQLite through the new `GET /leads?workflowRunId=...` API filter.
14. **Return Complete Lead Report** — returns actual database-read records, counts, scoring summary and partial-persistence status.

## Backend change included

- `LeadDatabase.getLeadsByWorkflowRunId()` reads only non-deleted records whose JSON metadata contains the exact workflow-run ID.
- `GET /leads?workflowRunId=<id>` exposes that read-back query.
- The route E2E suite now includes a deterministic test for workflow-run filtering.

The lookup uses SQLite JSON functions (`json_valid` and `json_extract`). Confirm the local SQLite build supports JSON functions by running the route tests.

## Important provider and cost limitations

- The workflow uses the providers actually registered in the backend. The registry always registers OpenStreetMap; other providers require configured API keys.
- A configured API key or a quota number in the local database does **not** prove that a service is genuinely free, commercial-use eligible, or within a provider's current terms. Confirm each provider's current terms and free allowance before configuring it.
- The AI model ID is an existing project candidate, not a guarantee that the model is available or free through the configured gateway. The workflow continues with evidence-based fallback scoring if the call fails. Do not configure any paid fallback.
- Contact extraction is heuristic. It does not verify deliverability, phone ownership, consent, or legal permission to contact a person.
- The crawler is constrained by its existing SSRF protections and configured response/page limits. Respect site terms, robots policies and rate limits.

## Import and test procedure

1. Start the backend locally and confirm `GET http://127.0.0.1:3000/health`.
2. Run `npm run typecheck` and `npm run test:routes` from the project root.
3. Import `n8n/module1-complete-workflow.json` as a **new workflow**, keeping existing workflows untouched.
4. Confirm all 14 nodes and connections render without import warnings.
5. Keep the workflow inactive until the user explicitly authorizes activation.
6. For a controlled test, use a small limit (for example 3) and a query/location with known public business listings. Review provider costs/terms first.
7. Inspect each node's input/output. Confirm the final response's `databaseVerification.verifiedByReadAfterWrite` and `summary.persisted` match the rows returned by the database read-back node.
8. Do not activate production use or send external messages as part of this workflow.

## Current verification status

- **IMPLEMENTED in GitHub branch:** workflow JSON, task-run lookup API and route test.
- **STATIC validation only:** workflow JSON structure and 14-node design must still be independently re-read after commit.
- **NOT TESTED here:** TypeScript typecheck, backend tests, n8n import, live node execution, actual provider response quality, AI gateway availability, and database read-after-write on the user's machine.
- **NOT ACTIVATED:** intentionally.
