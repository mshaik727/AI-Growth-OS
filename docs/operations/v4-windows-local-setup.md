# AI Growth OS V4 — Windows local setup and verification

This guide is for the owner running the project on Windows. It deliberately avoids asking for .env, API keys, or the administrator token to be uploaded or pasted into chat.

## Security first

- Keep .env on your own computer in the repository root beside package.json.
- Never upload .env, paste its contents into chat, commit it, or put keys in n8n workflow JSON.
- The interactive setup CLI generates the administrator token locally. It offers an explicit one-time display prompt so you can copy it for local dashboard/n8n setup; keep the terminal private and never paste the value into chat.
- Do not edit Claude Desktop or FreeLLMAPI settings as part of this project setup.
- Keep the backend bound to 127.0.0.1.
- V4 must remain inactive while zero-cost provider/model approval is blocked.

## 1. Confirm the project folder

Open File Explorer and open the AI Growth OS repository folder — the folder containing package.json, src, n8n and .env.example.

Open PowerShell in that folder. You can click the File Explorer address bar, type powershell, and press Enter.

## 2. Run the interactive local setup

Run:

    npm run setup:local

The CLI will:
- If .env already exists, preserve its provider API-key entries.
- If .env is missing but api.env exists, ask whether to use api.env as the starting configuration. The original api.env is kept unchanged.
- If neither file exists, create .env from .env.example.
- Ask before generating a secure administrator token.
- If a valid token already exists, ask whether to keep it or rotate it.
- Save the token in .env, then optionally display it once in the terminal only if you choose Yes. Choose No to keep it hidden.
- Stop safely if duplicate administrator-token entries are found.

The CLI uses Node.js built-in crypto and does not require a paid service or internet access. It does not transmit credentials, test provider APIs, approve providers/models, or open any zero-cost gate.

## 3. Run the automated Windows preflight

After setup finishes, run:

    powershell -ExecutionPolicy Bypass -File .\scripts\verify-windows-setup.ps1

The script checks Node.js 24+, npm, .env presence and administrator-token format, then runs:

1. npm ci
2. npx playwright install chromium
3. npm test
4. npm run typecheck
5. npm run build

It never prints .env values. If any command fails, stop and share only the error text after removing paths or details you consider private. Do not continue to n8n import until the failure is resolved.

## 4. Start the backend

After the preflight passes, run:

    npm run dev

Leave this PowerShell window open. The backend should report that it is listening on http://127.0.0.1:3000.

In a browser, open http://127.0.0.1:3000/health. A successful health response confirms only that the backend process is responding; it does not approve providers or models.

Open http://127.0.0.1:3000/dashboard and sign in with the local administrator token you copied when the setup CLI offered to display it. If you chose No or lost the value, rerun `npm run setup:local`, choose to rotate the token, and opt in to its one-time display. Rotating it means you must update the n8n Header Auth credential too. Never paste the token into chat. (The setup CLI intentionally does not print secrets.)

## 5. Configure local n8n only after the backend checks pass

Open your local n8n instance at http://localhost:5678. Import:

    n8n/workflows/AI_Growth_OS_Universal_Business_Discovery_V4.json

Create one **Header Auth** credential named **AI Growth OS Local Admin**:
- Header name: Authorization
- Header value: Bearer followed by the same local token stored in .env

Select this credential on all seven protected HTTP Request nodes:
- 04 — Check Provider Availability
- 08 — Search Each Requested Category via Provider Registry
- 12 — Crawl Public Business Websites
- 14 — AI Research and Score with Qwen
- 15 — Gemma Independent Assessment Check
- 20 — Persist Lead to SQLite API
- 22 — Read Back Exact Saved Lead

Node 03 — Check Backend Health does not need the credential. Do not paste the token into a node parameter or workflow JSON.

**Do not activate V4.** Import and credential configuration are not proof of a safe provider, model, quota, or successful execution.

## 6. What must still be verified

| Check | Required evidence |
|---|---|
| Windows tests/typecheck/build | All commands in the preflight finish successfully |
| Backend runtime | Server starts and health endpoint responds |
| Dashboard authentication | Local token signs in; protected API requests succeed |
| n8n import | Workflow imports without errors and contains 26 nodes |
| n8n credentials | All seven protected nodes use the shared Header Auth credential |
| n8n runtime | A controlled execution produces real node-level execution records |
| Provider/model zero-cost | Exact account terms, no-card access, commercial rights, quotas, resets, exhaustion and no-billing hard stops independently verified |
| End-to-end discovery | Only approved providers/models used; exact records saved and read back from CRM |

The current production provider/model allowlists are empty. No provider or model is approved. The workflow remains inactive. The Windows preflight does not open these gates.

## 7. Current product boundary

The dashboard already has basic CRM views, discovery request controls, a prompt preview, gate checks and persisted run history. It is not yet the complete product dashboard. Full cascading country/city/category selection, live n8n node-state monitoring, full research/evidence workspace and communication centre remain outstanding.

Email, WhatsApp, social and phone automation must be separate CRM-connected modules. They remain disabled until official integration rules, genuine zero-cost access, contact verification, permission/consent, opt-out/suppression, frequency limits and explicit human approval are all implemented and tested. Do not assume that an API or account is free merely because it has a free tier.
