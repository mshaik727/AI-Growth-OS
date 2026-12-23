# AI Growth OS V4 — Import and Safety Guide

## Current authoritative status

- Workflow file: `n8n/workflows/AI_Growth_OS_Universal_Business_Discovery_V4.json`
- Branch: `feature/ai-growth-os-v4-workflow`
- Workflow version: 4.0.4
- Workflow node count: 26
- Workflow active state in JSON: `false`
- Production zero-cost provider allowlist: empty
- Production zero-cost model allowlist: empty
- Product/release status: NOT READY
- No provider or model is currently approved. No live provider/model calls or successful n8n runtime execution are claimed.

**Do not activate the workflow or bypass the zero-cost gate.** This guide supersedes older paragraphs in previous revisions that described Qwen/Gemma or Geoapify as approved, gave fixed quota numbers, or suggested a provider was ready for a smoke test. Those earlier statements are not current approval.

## What the V4 workflow is designed to do

1. Receive a business discovery request with country, city, categories, opportunity types and lead limit.
2. Validate the request and create a run ID.
3. Check backend health and provider/model policy.
4. Stop before provider search unless the backend returns explicit, verified, non-empty allowlists.
5. Search categories through the backend Provider Registry.
6. Normalize, deduplicate and filter business candidates, excluding general retail categories.
7. Crawl candidate websites within strict safety limits; extract public contact/social candidates and source evidence.
8. Run AI assessment and independent review only if exact workflow model IDs are verified and the quota gate passes.
9. Produce preliminary SEO and proposal drafts for human review only.
10. Save lead records into the shared SQLite CRM foundation and verify read-back.
11. Report actual counts, evidence limitations and failures.

A crawl success proves only that a candidate URL responded. It does not prove that the URL is the business's official website or that the business owns it. Missing website data does not prove that a business has no website. Public phone, email and social URLs remain candidates, not verified contact ownership or permission to contact.

## Zero-cost policy — BLOCKED by design

The production backend currently returns a zero-cost policy with:
- `verified: false`
- `eligibleProviders: []`
- `modelsVerified: false`
- `eligibleModels: []`

The API blocks provider search, research-task execution and AI model generation while these gates are closed. The V4 workflow's pre-search gate requires both provider and model allowlists. It also checks that any model allowlist exactly matches the model IDs hardwired into its AI nodes:
- `qwen/qwen3.8-27b:free`
- `google/gemma-4-31b-it:free`

These IDs are implementation dependencies, **not approved free models**. A `:free` suffix or zero catalogue price does not prove no-card account eligibility, commercial permission, no billing exposure, or a guaranteed quota. The backend also disables model rows in its database at startup. Do not manually change policy booleans, allowlists, database rows, quota values or workflow code to force execution.

No provider is approved either. Local adapter counters are not authoritative provider quotas and are not a provider-side billing hard stop. Unknown terms or billing exposure mean BLOCKED. There is no paid fallback or automatic upgrade.

## Example request shape

This is an example payload shape only. It does not mean the current workflow can successfully search while the gate is closed.

```json
{
  "country": "India",
  "city": "Bengaluru",
  "query": "businesses with website or SEO improvement opportunities",
  "categories": ["Dental clinics", "Hotels", "Restaurants"],
  "opportunityTypes": ["website_development", "seo_improvement"],
  "limit": 25,
  "enableAI": true
}
```

Retail/general retail filtering is a keyword/category filter, not a fully semantic classifier. Ambiguous categories should be reviewed.

## Local administrator authentication

The production backend now protects every API route except the read-only health check, dashboard HTML shell and token-login endpoint. The dashboard requires the local administrator token. The V4 workflow's seven protected HTTP Request nodes require one shared n8n Header Auth credential.

Before using the dashboard or importing/running V4, follow [Local administrator setup](v4-admin-auth-setup.md). Do not embed the token in workflow JSON, node expressions, screenshots or Git. Node 03 health check is the only backend HTTP node that does not require authentication. The other seven nodes must use the saved credential.

Authentication does not open the zero-cost gate. Provider/model use remains blocked, V4 remains inactive, and all live execution remains unapproved until the separate zero-cost verification and test gates pass.

## Credential handling

Provider and model credentials belong only in the backend project's local `.env` file beside `package.json`. Never put keys in workflow JSON, n8n node fields, browser code, GitHub, screenshots or chat. Do not edit the separate Claude Desktop or FreeLLMAPI configuration.

The current `.env.example` is a variable template only. Adding a key does not approve a provider/model or open the safety gate. NVIDIA, direct Google Gemini and FreeLLMAPI adapters are not implemented in this backend.

See [provider credential setup](provider-credentials-setup.md) for the safe local procedure.

## Dashboard

The backend contains a basic embedded dashboard at:

`http://127.0.0.1:3000/dashboard`

It displays summary counts, provider/gate status, lead search/list/detail and CRM status updates. Discovery controls remain disabled while the gate is closed. This is not yet the complete product dashboard: the full cascading prompt builder, live job/node execution monitor, run history, full evidence workspace and communication centre are still outstanding.

## Beginner-friendly node labels

- Each node title begins with its two-digit sequence number.
- Every node has a plain-English Notes explanation.
- The main route is numbered 01–24; nodes 25 and 26 are alternative safe-stop paths.
- Branches and safe-stop nodes do not necessarily execute in a single straight sequence.
- Notes are visible on the canvas where supported; otherwise select a node and read its Notes panel.

## Validation commands for the local Windows project

Run these in PowerShell from the project folder containing `package.json`:

```powershell
npm ci
npm run typecheck
npm test
npm run build
```

GitHub Actions has passed the automated test suite, TypeScript typecheck and production build for the current V4 commit. These commands have **not** yet been run against the current branch in the user's Windows environment. If any command fails, stop and capture the full error output before attempting changes. Do not import or activate V4 until these checks pass.

## Evidence status

| Check | Status |
|---|---|
| V4 JSON parses | TESTED (static inspection) |
| 26 nodes and connection targets | TESTED (static inspection) |
| 15 Code-node bodies compile as JavaScript syntax | TESTED (static inspection) |
| Exact model-pair check in workflow gate | IMPLEMENTED; static inspection only |
| Backend model gate closed by default | IMPLEMENTED; static inspection only |
| Provider gate closed by default | IMPLEMENTED; static inspection only |
| CRM outreach blocked on create/update/startup migration | IMPLEMENTED; tests added but not executed |
| Crawl/extract bounds and DNS mixed-answer fix | IMPLEMENTED; tests added but not executed |
| TypeScript typecheck/build | TESTED — GitHub Actions PASS (2026-12-23); Windows-local run pending |
| Automated test suite | TESTED — GitHub Actions PASS (2026-12-23); Windows-local run pending |
| Import into local n8n | UNVERIFIED |
| n8n execution / live node run indicators | UNVERIFIED |
| Provider account terms and no-charge hard stops | BLOCKED / NOT VERIFIED |
| Exact model account eligibility and no-card/billing status | BLOCKED / NOT VERIFIED |
| Full dashboard and communication centre | NOT IMPLEMENTED |

## Product boundaries

V4 does not send email, WhatsApp messages, social DMs or phone calls. Those are separate future workflows connected to the same CRM. Before any channel can be enabled, the product must verify contact ownership/deliverability, permission/consent, opt-out/suppression, provider/platform rules, genuine zero-cost access, and explicit human approval. Public contact discovery alone is never permission to send.

V2 and V3 are preserved. Do not merge branches, activate V4, or enable outbound communication without the owner's explicit approval.
