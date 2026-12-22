# AI Growth OS Documentation

This documentation distinguishes implemented source, tested behavior, blocked capabilities and planned product work. Historical reports are not current release evidence.

## Start here

- [Current product delivery status and acceptance checklist](product/AI-Growth-OS-product-delivery-status.md)
- [Full-platform implementation plan](architecture/full-platform-implementation-plan.md)
- [V4 workflow import and safety guide](operations/v4-workflow-import-and-run-guide.md)
- [V4 remediation progress](operations/v4-remediation-progress-2026-12-23.md)
- [Provider credential setup](operations/provider-credentials-setup.md)
- [Current configuration reference](operations/configuration.md)

## Documentation structure

- [Architecture](architecture/) — system design and data flow
- [AI Models](ai-models/) — model roles and orchestration; no model is currently approved
- [Research](research/) — lead discovery, evidence and provenance
- [Security](security/) — SSRF and security controls
- [Integrations](integrations/) — external service integration notes
- [Testing](testing/) — test strategy and historical test evidence
- [Operations](operations/) — configuration, credentials and workflow run guides
- [Decisions](decisions/) — architecture decisions
- [Product](product/) — product delivery scope and acceptance criteria

## Local validation

From PowerShell in the repository root:

```powershell
npm ci
npm run typecheck
npm test
npm run build
```

These commands must be executed against the current branch before runtime use. Historical test results in older documents do not prove that the current V4 branch passes.

## Critical safety notice

The current production zero-cost provider and model allowlists are empty. V4 is inactive. Do not manually open gates or enable paid-capable services. The backend is loopback-only because authentication/authorization is not implemented. Never commit `.env` or place secrets in n8n workflow JSON, browser code, GitHub or chat.
