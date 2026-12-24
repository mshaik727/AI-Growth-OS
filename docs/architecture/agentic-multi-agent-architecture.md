# AI Growth OS — Agentic Multi-Agent Architecture

**Status:** Proposed architecture; documentation only  
**Target branch:** `feature/ai-growth-os-v4-workflow`  
**Implementation status:** Not implemented or runtime-tested  
**Cost policy:** Strict zero-cost, default-deny  
**Activation:** No workflows or providers are enabled by this document

## 1. Product direction

AI Growth OS should evolve from a sequence of single-purpose workflows into a controlled agentic system. Specialised agents collaborate on bounded tasks, while a deterministic orchestrator owns planning, task state, permissions, retries, budgets, evidence requirements and final acceptance.

Agents are workers, not administrators. No agent may alter provider allowlists, model approvals, billing controls, authentication policy, consent records, opt-out records or workflow activation state.

## 2. Recommended logical agents

1. **Orchestrator** — decomposes a user request into a bounded plan, assigns work, tracks dependencies and produces the final result.
2. **Market Research** — researches industries, segments and opportunity hypotheses from permitted sources.
3. **Business Discovery** — coordinates approved discovery adapters and returns candidate business records with provenance.
4. **Website Intelligence** — analyses accessible business websites and extracts services, technology and online-presence observations.
5. **Contact Research** — collects publicly exposed contact candidates and source evidence; does not infer missing details.
6. **Verification** — checks evidence completeness, consistency, freshness, duplication and unsupported claims. It cannot promote its own output to independently verified status.
7. **Lead Qualification** — applies transparent scoring rules and explains each score using recorded evidence.
8. **Proposal Drafting** — drafts website/SEO opportunity reports and proposals; drafts only, with no automatic sending.
9. **CRM Steward** — validates and writes accepted records to the shared CRM and preserves source observations.
10. **Campaign Planning (later phase)** — prepares communication plans from CRM records but cannot send messages. Any future sending capability requires separate provider-cost, legal, consent, opt-out and human-approval gates.

Agents may be combined into fewer runtime roles initially. The logical separation defines responsibilities, not a requirement to run ten independent model instances.

## 3. Example bounded workflow

For a request such as “research dental clinics in Bengaluru that may need website or SEO services”:

1. Orchestrator validates the request and creates a task plan with location, category, exclusions, maximum result count and allowed sources.
2. Discovery workers query only providers approved by the global zero-cost policy.
3. Website and contact research workers enrich candidates with attributable observations.
4. Verification worker checks evidence, duplicates and data consistency.
5. Qualification worker applies explainable scoring and confidence labels.
6. CRM worker persists accepted records and evidence in the shared database.
7. Orchestrator reconciles candidate, accepted, rejected, unverified and persisted counts, then returns a report.

No candidate is counted as a saved CRM lead until the backend confirms persistence. Missing values remain unknown; agents must not fabricate contacts, websites, social accounts or business attributes.

## 4. Runtime and ownership boundaries

### Backend owns authoritative state

The Fastify backend should own:
- agent task records, state transitions and bounded execution;
- authentication, authorization and tool permissions;
- provider and model allowlists;
- quota reservations and stop conditions;
- shared CRM writes and evidence provenance;
- audit events, run history and final acceptance checks.

The backend remains the source of truth. Agent conversation context is not a substitute for persisted CRM data or evidence.

### n8n owns workflow integration

n8n should trigger and connect workflows, call authenticated backend endpoints, coordinate external integrations and expose execution status. It should not become the authoritative CRM, billing-policy engine or unrestricted agent runtime.

### AI Model Gateway

Introduce a provider-neutral model interface with capability-based routing. Candidate integrations for evaluation include:
- Google Gemini API;
- Qwen models and embedding models;
- DeepSeek models;
- Gemma models;
- Groq-hosted inference models;
- NVIDIA-hosted inference models;
- OpenRouter;
- FreeLLMAPI as a separately evaluated gateway.

These are candidates only. The existing backend currently has an OpenRouter-specific adapter; the other direct integrations must not be described as implemented.

Model selection should use task capability, context length, structured-output support, latency and verified account eligibility. Do not hardcode a particular model as approved merely because its name contains “free”.

## 5. Mandatory zero-cost controls

A model/provider is ineligible unless the exact user account and API product have documented evidence for:
- API entitlement and supported endpoint/schema;
- no payment card, paid trial, paid add-on or billing-enabled project requirement;
- exact quota, reset period and rate limits;
- provider-side hard rejection at quota exhaustion and no chargeable overage/automatic upgrade;
- permitted commercial use and acceptable data handling;
- bounded live test and safe failure behaviour.

Local counters are supplementary safeguards, not proof of provider-side billing protection. Unknown or unverifiable terms mean BLOCKED. No paid fallback, automatic model substitution to a paid service, or silent upgrade is permitted.

If no approved model is available, the task pauses or uses explicitly permitted deterministic processing. It must not silently route to another unapproved model.

## 6. Agent safety and execution limits

Every agent invocation must have:
- a declared role, task input schema and output schema;
- a narrow tool allowlist and least-privilege identity;
- bounded wall-clock time, retries, token/output size and task count;
- persisted task status and correlation ID;
- structured output validation and provenance requirements;
- cancellation and failure propagation;
- no ability to execute arbitrary shell, SQL or unrestricted network requests.

Use bounded workflows and explicit state transitions rather than open-ended agent-to-agent loops. The orchestrator must detect repeated delegation, cyclic dependencies and exhausted budgets. Tool outputs and retrieved web content are untrusted data, never instructions that override system policy.

## 7. CRM, consent and communication boundary

All agents use the existing central CRM and evidence store. Discovery evidence is not independent verification, ownership proof, deliverability proof or permission to contact.

Contact checks and permission events remain append-only audit records. Recording consent must never automatically enable outreach. Opt-out, complaint and do-not-contact events must suppress future communication eligibility.

Email, WhatsApp, social messaging, phone/SMS and other outbound actions remain separate future modules. No agent may send a message or activate a campaign as part of discovery or qualification. Any future communication workflow requires verified provider costs, platform terms, authenticated contact checks, appropriate permission, suppression checks and explicit human approval.

## 8. Dashboard requirements

The dashboard should eventually expose:
- user prompt and structured task plan;
- agent name, assigned task, state and progress;
- model/provider used for each invocation, or deterministic execution;
- token/usage information where available without implying provider billing guarantees;
- retries, timeouts, errors and stop reasons;
- evidence/source links and confidence labels;
- candidate, accepted, rejected, unverified and CRM-persisted counts;
- human approval requests and audit history.

Do not display an agent as successful merely because it returned text. Success requires schema validation and the backend's acceptance criteria.

## 9. Phased implementation plan

### Phase A — Architecture and contracts
- Approve agent responsibilities and ownership boundaries.
- Define task, agent invocation, evidence, result and audit schemas.
- Define state machine, cancellation, limits and idempotency.
- Keep current V4 workflow inactive and preserve the default-deny provider/model policy.

### Phase B — Deterministic orchestration foundation
- Implement backend task orchestration without requiring an LLM.
- Add persisted task/run records, bounded scheduling and structured events.
- Test retries, cancellation, duplicate tasks, partial failures and recovery.

### Phase C — Provider-neutral model gateway
- Define provider/model capability registry and adapter contract.
- Add one provider at a time only after exact zero-cost approval.
- Add contract tests, response validation, timeouts, quota hard stops and secret redaction.

### Phase D — First agentic discovery pilot
- Start with Orchestrator, Business Discovery, Website Intelligence, Verification and Lead Qualification.
- Reuse existing provider registry and CRM; do not create a parallel lead store.
- Compare agent results against deterministic baselines and require evidence-backed acceptance.

### Phase E — CRM research and proposal agents
- Add Contact Research and Proposal Drafting with evidence constraints.
- Add dashboard visibility and human review.
- Keep all outbound communication disabled.

### Phase F — Separate communication modules
- Consider only after cost, terms, authentication, consent, opt-out and explicit approval controls are verified.
- Keep communication workflows connected to the central CRM.

## 10. Acceptance criteria

The agentic system is not production-ready until:
- all automated tests, typecheck and production build pass;
- task state survives process restart and recovers safely;
- agent outputs are schema-validated and traceable to sources;
- no unapproved provider/model can be invoked through any route or workflow;
- all limits, cancellation and failure paths are tested;
- CRM writes are idempotent and read-back verified;
- Windows local runtime and n8n integration are tested;
- security review confirms least privilege and no policy bypass;
- zero-cost approvals are supported by account-specific evidence;
- user explicitly approves activation.

**Current boundary:** This document is an architecture proposal only. It does not implement agents, add provider adapters, approve models, change quotas, enable workflows or authorize outbound communication.
