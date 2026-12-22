# AI Growth OS V4 — Workflow Import and Run Guide

## Artifact
- Workflow: `n8n/workflows/AI_Growth_OS_Universal_Business_Discovery_V4.json`
- Webhook path: `POST /webhook/ai-growth-os-v4/discover` (after import and activation)
- Status: created on a separate branch; inactive; not runtime-tested.
- V2 and V3 files/branches are not modified by this V4 artifact.

## What V4 adds
1. Country and city request fields (country defaults to India; city is required).
2. One-to-many category expansion (up to 10 categories), with one backend search request per category.
3. Opportunity types: `website_development`, `seo_improvement`, `website_and_seo`, or `both`.
4. Evidence-aware website status: a crawl-success URL is marked verified active; an omitted website remains unknown/not checked, not “no website”.
5. Social links found in a website are marked unverified candidates; ownership is not asserted.
6. A final run report separates raw, accepted, rejected, saved/read-back-verified and website/contact-candidate counts.
7. Proposal generation remains draft-only; no email, WhatsApp, social message or phone call is sent.
8. A fail-closed zero-cost provider gate runs before any provider search.

## Important blocker — zero-cost gate
V4 expects `GET /providers/quotas` to return a verified gate contract:

```json
{
  "zeroCostGate": {
    "verified": true,
    "eligibleProviders": ["openstreetmap"]
  }
}
```

The current backend was previously inspected as returning provider quota/counter information, not this verified gate contract. Local counters and API keys do not prove a provider is free or protect against billing. Until the backend independently verifies each provider's current free terms, card/billing exposure, rate limits, quota reset and hard-stop behavior, V4 intentionally stops with `blocked_zero_cost_provider_verification` and does not call the search providers.

Do not work around this guard by editing the workflow to mark providers free. Implement and test the backend gate first. Paid-capable or unverified providers must remain disabled.

## Webhook request example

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

Retail/general retail filtering remains in the workflow. This is a category keyword filter, not a fully semantic classifier; ambiguous categories need review.

## Credential location
Never place API keys in workflow JSON, webhook request bodies, Git, browser code, or chat. Provider and model credentials belong in the AI Growth OS backend project's root `.env` file (beside its `package.json`), using the variable names in `docs/operations/provider-credentials-setup.md`. Restart the backend after changing environment variables. Do not edit Claude Desktop or FreeLLMAPI configuration for this.

Tavily and SerpAPI were previously found to be referenced by route registration but not wired through the server config. Adding their environment variables alone will not enable them until that backend gap is fixed.

## AI model limitations
The existing V3 Qwen and Gemma calls are retained through the current `/openrouter/generate` backend route. Exact model availability, endpoint compatibility, free quotas and billing behavior are not confirmed. NVIDIA, Google Gemini and FreeLLMAPI model adapters are not added by this workflow-only change. Do not treat the current model names as verified free services.

## What has and has not been tested
- IMPLEMENTED: separate V4 JSON artifact and workflow structure.
- TESTED (static): JSON parsed; all 26 node IDs are unique; all connection targets resolve; all 14 Code-node JavaScript bodies pass syntax compilation.
- UNVERIFIED: n8n import compatibility, backend endpoint response shapes, provider APIs/free quotas, model IDs/API calls, crawl behavior, database persistence and a real execution.
- BLOCKED: productive provider search until the backend zero-cost gate contract is implemented and verified.
- NOT IMPLEMENTED in this workflow: dashboard UI, persisted live job-progress API, complete CRM UI, independent discovery proving a business has no website, social profile ownership verification, NVIDIA/Gemini/FreeLLMAPI adapters, and email/WhatsApp/social/phone automation.

## Safe next step
Import V4 into the local n8n instance without activating it. Review the imported nodes and credentials, then implement the backend provider gate and model routing before any controlled test execution. Do not merge the branch or activate V4 without explicit approval.


## Beginner-friendly node labels (V4.0.1)

Every workflow node now has a two-digit sequence number and a plain-English description.

- The node title begins with its sequence number, for example `01 — Receive Discovery Request`.
- A short explanation is saved in the node's **Notes** field.
- The note is configured to show on the workflow canvas (`notesInFlow: true`).
- To read the explanation in n8n, look beneath the node title on the canvas. If your n8n layout does not show notes, select the node and read its **Notes** section in the node editor.
- The numbering follows the workflow's designed step order. Branches (such as safe-stop paths) may not execute in a simple straight line.

This is a visual/documentation update only. It does not change the node operations, API endpoints, credentials, or connections. The workflow remains inactive. Import and live execution have not been tested by this documentation update.


## V4.0.3 — Node numbering follows execution flow

The two-digit node numbers now follow the connected workflow path rather than the original canvas/file order.

- Nodes 01–24 follow the main successful route from receiving a request through the final execution report.
- Node 25 is the alternative safe-stop route when no valid named businesses are found.
- Node 26 is the alternative safe-stop route when the zero-cost provider check fails.
- Safe-stop nodes are alternatives; they do not run after the successful route in the same execution.
- Each node keeps its plain-English Notes explanation.

The node names, connection references, and expressions that refer to other node names have been updated together. This was checked for matching node/connection names in the saved workflow JSON. Actual import into n8n and runtime execution remain unverified.
