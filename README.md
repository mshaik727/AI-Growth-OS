# AI Growth OS

AI Growth OS is being built as a unified business-discovery and growth platform: business discovery, website/SEO opportunity research, AI qualification, a shared CRM, a dashboard and separately controlled communication workflows.

> **Current release status: NOT READY.** The backend and V4 workflow exist in source, but the production zero-cost provider/model allowlists are intentionally empty. V4 is inactive. Do not bypass the safety gate or expect real provider searches until the exact provider and account terms have been verified. Current product status: [Product delivery status](docs/product/AI-Growth-OS-product-delivery-status.md).

## What is in this branch

- Fastify / TypeScript backend with SQLite lead storage and research-task records.
- Nine discovery/enrichment provider adapters in source.
- OpenRouter adapter in source; model records disabled and production model gate closed.
- Basic embedded dashboard at `/dashboard`.
- V4 n8n workflow: `n8n/workflows/AI_Growth_OS_Universal_Business_Discovery_V4.json` (26 nodes, inactive).
- Website crawler and extraction routes with bounded inputs and SSRF/DNS protections.
- CRM persistence safeguards that keep outreach blocked until a future verified consent/contact workflow exists.

This is not yet the complete target product. The full cascading discovery prompt builder, live job/node progress viewer, normalized evidence/contact/consent CRM, complete SEO/proposal review experience, and email/WhatsApp/social/phone modules remain outstanding. See the [full-platform implementation plan](docs/architecture/full-platform-implementation-plan.md).

## Safety rules

- No paid APIs, models, subscriptions, card-dependent trials, paid fallback, automatic upgrades or surprise billing.
- A key being present or a model ID ending in `:free` is not proof of no-cost account access.
- Unknown terms, card requirements, commercial/API permission, quotas, reset behavior or billing exposure means BLOCKED.
- Do not change the backend policy flags, provider/model allowlists, database model rows or V4 gate manually.
- Do not send emails, WhatsApp messages, social DMs or calls from this workflow.
- Keep the backend bound to loopback. All API routes except the read-only health check and dashboard shell require the local administrator bearer token. Do not expose the backend to a LAN or the public internet.
- Keep real credentials only in the local backend `.env` file. Never commit it or paste keys into chat.

## Local setup (Windows / PowerShell)

Prerequisite: use the project's supported Node.js runtime and npm. This source uses Node's built-in `.env` loader; Node 24 LTS is the intended local runtime.

1. Open PowerShell in the folder containing this `package.json`.
2. Install the locked dependencies and the Chromium browser used by the website crawler and its security tests:

   ```powershell
   npm ci
   npx playwright install chromium
   ```

3. Copy `.env.example` to `.env`. Generate and set `AI_GROWTH_OS_ADMIN_TOKEN` using the [local administrator setup guide](docs/operations/v4-admin-auth-setup.md). Leave provider values blank unless you have independently verified the exact free/no-card/billing terms. Adding a key does not open any gate.
4. Run validation:

   ```powershell
   npm run typecheck
   npm test
   npm run build
   ```

5. Only if the checks pass, start the local backend:

   ```powershell
   npm run dev
   ```

6. Open the dashboard at [http://127.0.0.1:3000/dashboard](http://127.0.0.1:3000/dashboard) and sign in using the local administrator token. The token stays in browser memory only.

If a command fails, stop and retain the full error output. Do not import or activate V4 until the current branch passes typecheck, tests and build. The current branch has not yet been validated in the user's Windows environment.

## n8n V4 workflow

Import this file manually into the user's local n8n instance only after local validation:

`n8n/workflows/AI_Growth_OS_Universal_Business_Discovery_V4.json`

After import, leave it **inactive**. Import compatibility and actual node execution are not yet verified. Never paste API keys into workflow nodes. See [V4 import and safety guide](docs/operations/v4-workflow-import-and-run-guide.md).

## Where credentials belong

- Search provider and OpenRouter keys: local backend project's `.env` beside `package.json`.
- Never place keys in GitHub, workflow JSON, browser code, screenshots or ChatGPT.
- Do not edit Claude Desktop or FreeLLMAPI configuration when setting up this backend.

See [provider credential setup](docs/operations/provider-credentials-setup.md) and [current configuration reference](docs/operations/configuration.md).

## Project delivery documents

- [Product delivery status and acceptance checklist](docs/product/AI-Growth-OS-product-delivery-status.md)
- [Full-platform implementation plan](docs/architecture/full-platform-implementation-plan.md)
- [V4 import and safety guide](docs/operations/v4-workflow-import-and-run-guide.md)
- [V4 remediation progress](docs/operations/v4-remediation-progress-2026-12-23.md)

## Branch discipline

Current working branch: `feature/ai-growth-os-v4-workflow`.

V2 and V3 are preserved. Do not merge branches, activate V4, enable any provider/model, or authorize outbound communication without explicit owner approval.
