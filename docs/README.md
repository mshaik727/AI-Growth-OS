# AI Growth OS Documentation

AI Growth OS is an AI Search & Research Engine designed for automated lead discovery and intelligence gathering.

## Documentation Structure

- **[Architecture](../architecture/)** - System design, components, and data flow
- **[AI Models](../ai-models/)** - Model roles and orchestration
- **[Research Workflow](../research/)** - Lead discovery and intelligence gathering
- **[Security](../security/)** - SSRF protection and security measures (canonical: `docs/security/ssrf-protection.md`)
- **[Integrations](../integrations/)** - External service integrations
- **[Testing](../testing/)** - Testing strategy and test results
  - [OpenRouter Integration Tests](../testing/openrouter-integration-tests.md) - 37 tests for OpenRouter service
- **[Operations](../operations/)** - Configuration and deployment
- **[Architecture Decisions](../decisions/)** - Key architectural choices

## Quick Start

1. Install dependencies: `npm install`
2. Run typecheck: `npm run typecheck`
3. Run tests: `npm run test`

## Security Notice

This repository contains security-critical code for SSRF protection. Do not modify security implementations without proper review.

## Reconstructed Documentation

The following documents were reconstructed from source code analysis as the original versions were not recoverable:

- OpenRouter Integration
- System Architecture
- AI Orchestration
- Data Flow
- Model Roles