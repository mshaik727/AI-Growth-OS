# Local administrator setup (V4)

This is a one-time local setup. Keep the administrator token on your own computer. Never paste it into ChatGPT, GitHub, screenshots, workflow JSON or a shared document.

## 1. Create your local token

Open PowerShell in the AI Growth OS project folder and run:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Copy the generated 43-character value. It is a secret; anyone who has it can access the local AI Growth OS API.

## 2. Add it to the local .env file

In the project root, create or open `.env` (not `.env.example`) and add:

```dotenv
AI_GROWTH_OS_ADMIN_TOKEN=PASTE_YOUR_GENERATED_VALUE_HERE
```

Replace the placeholder with your generated value. Do not add quotation marks. Keep all existing provider keys in the same local file. Do not upload or commit `.env`.

## 3. Restart the backend

Stop the running AI Growth OS backend and start it again using the project's normal local start command. The server reads `.env` at startup.

Open `http://127.0.0.1:3000/dashboard`. Enter the token on the sign-in screen. The dashboard holds it only in memory in that browser tab; refreshing or signing out requires signing in again.

## 4. Create one n8n credential

In the local n8n interface:

1. Open **Credentials** and choose **Add credential**.
2. Search for **Header Auth**.
3. Give the credential the name **AI Growth OS Local Admin**.
4. Set the header name to `Authorization`.
5. Set the header value to `Bearer ` followed by the exact same token from your local `.env`.
6. Save the credential.

Do not paste the token into workflow node fields, expressions, workflow JSON or Git.

## 5. Attach the credential to V4's protected HTTP nodes

Open the imported V4 workflow. For each of these seven HTTP Request nodes, set Authentication to **Generic Credential Type**, choose **Header Auth**, and select the saved **AI Growth OS Local Admin** credential:

- 04 — Check Provider Availability
- 08 — Search Each Requested Category via Provider Registry
- 12 — Crawl Public Business Websites
- 14 — AI Research and Score with Qwen
- 15 — Gemma Independent Assessment Check
- 20 — Persist Lead to SQLite API
- 22 — Read Back Exact Saved Lead

Node 03 — Check Backend Health only calls the read-only health endpoint and does not need the credential.

The workflow must remain inactive while provider/model zero-cost approvals are blocked. This authentication setup does not approve any provider, model, quota or paid service and does not authorize outbound communications.

## Troubleshooting

- **503 admin_auth_not_configured:** the backend did not load a strong `AI_GROWTH_OS_ADMIN_TOKEN`. Check that `.env` is in the project root, contains the variable, and restart the backend.
- **401 unauthorized:** the dashboard or n8n credential token does not exactly match the local `.env` value. Re-enter it locally; do not send it to anyone.
- **n8n HTTP node reports missing credentials:** select the shared Header Auth credential on that node.
- Do not change `HOST` away from `127.0.0.1`. The backend is designed to remain local-only.
