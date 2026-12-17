# Architecture Decisions

This document captures significant architectural decisions made during the development of AI Growth OS.

## Decision Log

### 1. DNS-Validating Proxy for SSRF Protection

**Status:** ACCEPTED  
**Date:** 2024-01-15  
**Deciders:** Security Team, Architecture Review

**Context:**
The system needs to make outbound HTTP/HTTPS requests to crawl web content. This creates a potential SSRF vulnerability where malicious URLs could access internal resources (cloud metadata, internal services).

**Decision:**
Implement a DNS-validating HTTP/HTTPS proxy that performs IP validation at connection time.

**Consequences:**
- Positive: Strong SSRF protection against most attack vectors
- Positive: DNS rebinding attacks are mitigated
- Negative: Slight performance overhead from DNS resolution
- Neutral: Requires additional code complexity

**See:** [Security/ssrf-protection.md](../security/ssrf-protection.md)

---

### 2. ipaddr.js for IP Classification

**Status:** ACCEPTED  
**Date:** 2024-01-10  
**Deciders:** Security Team, Engineering

**Context:**
Need accurate IP address classification to distinguish public vs private addresses.

**Decision:**
Use ipaddr.js library instead of regex-based IP detection.

**Alternatives Considered:**
- Custom regex implementation (rejected - error-prone, doesn't handle all IPv6 formats)
- net.isPrivate() (rejected - limited coverage, no public IP detection)
- ipaddr.js (accepted - comprehensive, handles all edge cases)

**Consequences:**
- Positive: Accurate IP classification for all RFC ranges
- Positive: Handles IPv6 properly including bracket notation
- Positive: Well-tested open source library
- Negative: Additional dependency

---

### 3. Two-Model Orchestration Strategy

**Status:** ACCEPTED  
**Date:** 2024-01-05  
**Deciders:** Product Team, Engineering

**Context:**
Need to balance cost, quality, and verification capabilities in AI processing.

**Decision:**
Use Qwen as the primary reasoning model and Gemma as the verification model.

**Alternatives Considered:**
- Single model (rejected - no independent verification)
- Multiple paid models (rejected - violates zero-paid-API requirement)
- Qwen + Gemma (accepted - satisfies all requirements)

**Consequences:**
- Positive: Independent verification capability
- Positive: Zero-paid-API compliance
- Positive: Cost-effective combination
- Negative: Requires coordination logic

---

### 4. SQLite for Data Storage

**Status:** ACCEPTED  
**Date:** 2024-01-01  
**Deciders:** Architecture, Engineering

**Context:**
Need persistent storage for lead data with simple deployment requirements.

**Decision:**
Use SQLite with better-sqlite3 for all data persistence.

**Alternatives Considered:**
- PostgreSQL (rejected - heavier operational burden)
- MongoDB (rejected - no ACID guarantees for critical data)
- SQLite (accepted - zero config, ACID, file-based)

**Consequences:**
- Positive: Zero external dependencies
- Positive: ACID transactions for data integrity
- Positive: Easy backup and migration
- Negative: Not suitable for horizontal scaling

---

### 5. Better-SQLite3 for Database Access

**Status:** ACCEPTED  
**Date:** 2024-01-02  
**Deciders:** Engineering

**Context:**
Need synchronous, safe database access without connection pool complexity.

**Decision:**
Use better-sqlite3 for its synchronous API and prepared statement support.

**Alternatives Considered:**
- sqlite3 (rejected - callback-based, error-prone)
- Sequelize (rejected - ORM overhead, not needed for simple schema)
- better-sqlite3 (accepted - synchronous, safe, performant)

**Consequences:**
- Positive: No callback hell or Promise overhead
- Positive: Native prepared statements prevent SQL injection
- Positive: Simple, predictable API
- Negative: Blocking operations (acceptable for this use case)

---

### 6. Playwright for Browser Automation

**Status:** ACCEPTED  
**Date:** 2024-01-08  
**Deciders:** Engineering

**Context:**
Need reliable web content extraction with modern JavaScript support.

**Decision:**
Use Playwright as the browser automation engine.

**Alternatives Considered:**
- Puppeteer (rejected - Chrome-only, larger install)
- Selenium (rejected - slow, flaky, external browser needed)
- Playwright (accepted - multi-browser, reliable, fast)

**Consequences:**
- Positive: Reliable content extraction
- Positive: Modern JS support
- Positive: Fast execution
- Negative: Larger installed size

---

### 7. HTTP Proxy Mode vs HTTPS CONNECT

**Status:** ACCEPTED  
**Date:** 2024-01-12  
**Deciders:** Architecture, Security

**Context:**
Need to support both HTTP and HTTPS proxying through the DNS-validating proxy.

**Decision:**
Implement both HTTP proxy mode (forwarding request) and HTTPS CONNECT tunnels.

**Alternatives Considered:**
- CONNECT only (rejected - HTTP traffic would be broken)
- HTTP-only (rejected - HTTPS traffic needed)
- Both (accepted - complete coverage)

**Consequences:**
- Positive: Full HTTP/HTTPS support
- Positive: Proper security isolation for HTTPS
- Negative: More complex implementation

---

### 8. Connection-Time DNS Validation

**Status:** ACCEPTED  
**Date:** 2024-01-14  
**Deciders:** Security Team

**Context:**
DNS rebinding attacks can bypass validation if DNS is checked at request initiation only.

**Decision:**
Perform DNS resolution and IP validation immediately before socket creation.

**Alternatives Considered:**
- Validate at request start (rejected - vulnerable to DNS rebinding)
- Validate and retry on mismatch (rejected - complexity, still vulnerable)
- Validate at connection time (accepted - true protection)

**Consequences:**
- Positive: Effective DNS rebinding protection
- Positive: SSRF protection maintained
- Negative: Slight latency increase
- Neutral: Requires careful implementation

---

### 9. JSON Storage for Lead Data

**Status:** ACCEPTED  
**Date:** 2024-01-03  
**Deciders:** Product, Engineering

**Context:**
Leads have varying structure depending on source and extraction method.

**Decision:**
Store raw extracted data as JSON alongside structured fields.

**Alternatives Considered:**
- Fully normalized schema (rejected - too rigid)
- NoSQL database (rejected - operational complexity)
- SQLite with JSON column (accepted - flexible, queryable)

**Consequences:**
- Positive: Flexibility for different sources
- Positive: Queryable raw data for debugging
- Positive: Backward compatible with schema changes
- Negative: Larger storage footprint

---

### 10. Circuit Breaker Pattern for Model API

**Status:** ACCEPTED  
**Date:** 2024-01-20  
**Deciders:** Reliability Team

**Context:**
External model API can fail or become slow, affecting overall system reliability.

**Decision:**
Implement circuit breaker using cockatiel library.

**Alternatives Considered:**
- Simple timeout (rejected - no failure isolation)
- Retry loop (rejected - can amplify failures)
- Circuit breaker (accepted - controlled failure mode)

**Consequences:**
- Positive: Fault isolation
- Positive: Graceful degradation
- Positive: Automatic recovery
- Negative: Additional complexity

---

### 11. Environment-Based Configuration

**Status:** ACCEPTED  
**Date:** 2024-01-04  
**Deciders:** DevOps, Security

**Context:**
Need different configurations for development, staging, and production.

**Decision:**
Use environment variables for all configuration.

**Alternatives Considered:**
- Config files (rejected - secrets in repo risk)
- External config service (rejected - operational overhead)
- Environment variables (accepted - 12-factor app compliant)

**Consequences:**
- Positive: Secrets never in code
- Positive: Easy deployment to different environments
- Positive: Standard practice
- Negative: Need documentation for all variables

---

### 12. Zero-Paid-API Requirement

**Status:** ACCEPTED  
**Date:** 2024-01-06  
**Deciders:** Product, Legal, Security

**Context:**
Product requirement to not incur API costs.

**Decision:**
Use only open/free-tier models, with no paid fallback.

**Alternatives Considered:**
- Free tier with paid fallback (rejected - violates requirement)
- Paid only (rejected - violates requirement)
- Open models with fallback handling (accepted)

**Consequences:**
- Positive: Zero operational costs
- Positive: Complies with budget constraints
- Negative: Limited when models unavailable
- Neutral: Requires careful model selection

---

## Decision Record Template

When recording new decisions:

```markdown
### N. Title

**Status:** PROPOSED | ACCEPTED | REJECTED | SUPERSEDED  
**Date:** YYYY-MM-DD  
**Deciders:** [Names/Roles]

**Context:** [What problem are we solving?]

**Decision:** [What did we decide?]

**Alternatives Considered:** [Other options and why rejected]

**Consequences:** [Positive, negative, and neutral impacts]
```

## Review Schedule

- Architecture decisions reviewed quarterly
- Security decisions reviewed monthly
- Performance decisions reviewed on demand

---

## Decision supersession — 2026-12-17

The earlier decision to use Playwright for untrusted public-page crawling is superseded for the current Phase 1 implementation. A post-navigation DOM-size check cannot guarantee a response-memory bound because the browser may buffer content before the check. The current decision is to use DNS-pinned streaming HTTP(S) with a strict byte cap, no redirect following and no JavaScript rendering. Reconsider browser rendering only after an independently tested network boundary can enforce the byte limit before browser buffering.

See [the current implementation reconciliation](../CURRENT_IMPLEMENTATION_RECONCILIATION.md).

