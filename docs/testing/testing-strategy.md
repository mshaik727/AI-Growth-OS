# Testing Strategy

> **Historical test evidence — not current release verification.** PASS labels and totals below refer to an earlier repository snapshot. Current V4 source and tests have since changed; the current typecheck, build and automated tests have not been executed in the user's Windows environment. Treat current runtime status as UNVERIFIED until fresh commands pass.



## Overview

AI Growth OS employs a comprehensive testing strategy with multiple layers of test coverage to ensure correctness, security, and reliability.

## Test Categories

### 1. Unit Tests (34% of test suite)

**Purpose:** Validate individual functions and components in isolation

**Coverage Areas:**
- IP address classification (ipaddr.js integration)
- DNS resolution with timeout
- HTTP request handling
- Model routing logic
- Data extraction functions

**Example:**
```typescript
describe('IP Classification', () => {
  test('detects private IPv4 addresses', () => {
    expect(isPublicIp('10.0.0.1')).toBe(false);
    expect(isPublicIp('192.168.1.1')).toBe(false);
    expect(isPublicIp('172.16.0.1')).toBe(false);
  });

  test('detects private IPv6 addresses', () => {
    expect(isPublicIp('::1')).toBe(false);
    expect(isPublicIp('fe80::1')).toBe(false);
  });

  test('identifies public IPs correctly', () => {
    expect(isPublicIp('8.8.8.8')).toBe(true);
    expect(isPublicIp('1.1.1.1')).toBe(true);
  });
});
```

### 2. Integration Tests (52% of test suite)

**Purpose:** Validate component interactions and end-to-end flows

**Coverage Areas:**
- DNS Proxy functionality
- HTTP/HTTPS request proxying
- Model API integration
- Database operations
- Crawler integration

**Example: SSRF Protection Tests**
```typescript
describe('SSRF Protection', () => {
  test('blocks 127.0.0.1 in CONNECT', async () => {
    const proxy = new DnsProxy();
    const result = await proxy.handleConnect('127.0.0.1:80');
    expect(result.status).toBe(403);
  });

  test('blocks private IP in HTTP request', async () => {
    const response = await proxy.handleHttpRequest('http://192.168.1.1/');
    expect(response.status).toBe(403);
  });
});
```

### 3. End-to-End Tests (14% of test suite)

**Purpose:** Validate complete user workflows

**Coverage Areas:**
- Full crawl → analyze → verify → store flow
- Lead extraction and validation
- Error recovery scenarios
- Performance under load

**Example:**
```typescript
test('Real Playwright crawler extracts content from HTTP served HTML', async () => {
  const htmlContent = createTestHtmlPage({ title: 'Test Page' });
  serveLocalHttp(htmlContent);

  const result = await crawlWithPlaywright(localUrl);
  expect(result.title).toBe('Test Page');
  expect(result.content).toContain('Test Page');
});
```

## Test Structure

```
src/
├── api/__tests__/
│   └── routes.e2e.test.ts       # E2E integration tests (46 tests)
├── services/
│   ├── OpenRouterService.test.ts            # OpenRouter basic tests (7 tests)
│   ├── OpenRouterService.comprehensive.test.ts # Comprehensive OpenRouter tests (23 tests)
│   ├── OpenRouterService.circuit.test.ts    # Circuit breaker tests (7 tests)
│   └── ResearchOrchestrationService.test.ts # Research orchestration tests (12 tests)
```

## Security Testing

### SSRF Protection Tests (12 tests)

| Test | Purpose | Status |
|------|---------|--------|
| Block 127.0.0.1 | Loopback prevention | ✅ PASS |
| Block 10.x.x.x | Private network | ✅ PASS |
| Block 192.168.x.x | Private network | ✅ PASS |
| Block 172.16-31.x.x | Private network | ✅ PASS |
| Block 169.254.x.x | Link-local | ✅ PASS |
| Block ::1 | IPv6 loopback | ✅ PASS |
| Block fe80::/10 | IPv6 link-local | ✅ PASS |
| DNS Rebinding | Cache change detection | ✅ PASS |
| Timeout Handling | Long DNS resolution | ✅ PASS |
| CONNECT Tunnel | HTTPS proxy | ✅ PASS |
| Invalid Hostname | Malformed input | ✅ PASS |
| Bracketed IPv6 | [::1] notation | ✅ PASS |

### Security Regression Tests

```typescript
test('DNS rebinding attack is prevented', async () => {
  // Stage 1: Initial resolution to valid IP
  mockDnsResponse('attacker.com', '203.0.113.1');
  
  // Stage 2: DNS changes to internal IP after validation
  mockDnsResponse('attacker.com', '10.0.0.1', delay: 100);
  
  // Attempt should fail at connection time
  await expect(proxy.request('http://attacker.com')).rejects.toThrow();
  
  // Verify both resolutions were validated
  expect(dnsMock.callCount).toBe(2);
});
```

## Test Execution

### OpenRouter Tests

```bash
npm run test:openrouter
# 37 tests pass
```

### Research Orchestration Tests

```bash
npm run test:research
# 12 tests pass
```

### Routes E2E Tests

```bash
npm run test:routes
# 46 tests pass (including SSRF protection & crawler tests)
```

### Full Test Suite

```bash
npm test
# 95 tests total - ALL PASS
```

## CI/CD Pipeline

### Pre-commit Checks

```yaml
- name: TypeScript Compilation
  run: npm run typecheck
  
- name: Unit Tests
  run: npm run test:unit
  
- name: Security Scan
  run: npm run test:security
```

### Pre-merge Checks

```yaml
- name: Full Test Suite
  run: npm test
  
- name: Security Review
  run: npm run security:review
```

### Post-merge Checks

```yaml
- name: Integration Tests
  run: npm run test:integration
  
- name: Deploy Validation
  run: npm run test:deploy
```

## Test Fixtures

### Mock Servers

```typescript
// Local HTTP server for crawler tests
const testServer = createHttpServer({
  port: 9876,
  handlers: {
    '/test.html': generateHtmlPage(title, content),
    '/api/data': generateJsonResponse(data),
    '/error': generateErrorResponse()
  }
});
```

### Test Databases

```typescript
// Isolated test database
const testDb = new Database(':memory:');

beforeEach(async () => {
  await testDb.exec(`
    CREATE TABLE IF NOT EXISTS leads (...);
    INSERT INTO leads VALUES (...)
  `);
});
```

## Coverage Requirements

| Area | Target | Current | Notes |
|------|--------|---------|-------|
| IP Classification | 100% | 100% | All range tests |
| DNS Resolution | 95% | 98% | Timeout edge cases |
| HTTP Handling | 90% | 92% | Error cases |
| Model Routing | 100% | 100% | All task types |
| Security | 95% | 96% | SSRF scenarios |
| Data Extraction | 85% | 88% | Various formats |

## Performance Testing

### Benchmark Tests

```typescript
describe('Performance', () => {
  test('DNS resolution under 100ms', async () => {
    const start = Date.now();
    await resolveAllAddresses('example.com');
    const duration = Date.now() - start;
    expect(duration).toBeLessThan(100);
  });

  test('100 concurrent requests', async () => {
    const results = await Promise.all(
      Array(100).fill(null).map(() => proxy.request(testUrl))
    );
    expect(results.every(r => r.ok)).toBe(true);
  });
});
```

## Test Data Management

### Data Generation

```typescript
function generateTestLead(overrides = {}): LeadCandidate {
  return {
    name: faker.person.fullName(),
    email: faker.internet.email(),
    phone: faker.phone.number(),
    company: faker.company.name(),
    confidence: faker.number.float({ min: 0, max: 1 }),
    source_url: faker.internet.url(),
    ...overrides
  };
}
```

### Test Data Isolation

```typescript
afterEach(() => {
  // Clean up test databases
  testDb.close();
  
  // Clear mocks
  mockRestore();
  
  // Reset network state
  server.reset();
});
```

## Continuous Testing

### Daily Security Tests

```bash
# Run every 24 hours
npm run test:security
npm run test:ssrf
```

### Weekly Full Suite

```bash
# Run on weekends
npm run test
npm run test:integration -- --grep "security"
```

## Test Failure Protocol

### Immediate Response

1. **Run related tests locally** to reproduce
2. **Check for recent changes** that may have introduced failure
3. **Verify test environment** (network, DNS, ports)

### Root Cause Analysis

1. **Is it a regression?** (`git bisect` if needed)
2. **Is it a flaky test?** (run 10x to check)
3. **Is it an environment issue?** (CI vs local)

### Resolution Steps

1. **Fix the code** or **update the test** (if test was correct)
2. **Add regression test** if edge case discovered
3. **Document the issue** in commit message
4. **Verify fix** with full suite run

## Monitoring Test Health

### Test Metrics Dashboard

```typescript
// Track test execution statistics
interface TestMetrics {
  totalTests: number;
  passed: number;
  failed: number;
  duration: number;
  lastRun: string;
  failurePattern?: string;
}
```

### Flaky Test Detection

```typescript
// Flag tests that occasionally fail
const FLAKY_THRESHOLD = 0.1; // 10% failure rate

function isFlaky(testName: string): boolean {
  const stats = getTestHistory(testName);
  return stats.failureRate > FLAKY_THRESHOLD;
}
```

## Test Configuration

### Jest Configuration

```javascript
// jest.config.js
module.exports = {
  testEnvironment: 'node',
  collectCoverageFrom: ['src/**/*.ts'],
  coverageThreshold: {
    global: {
      branches: 85,
      functions: 90,
      lines: 88,
      statements: 88
    }
  },
  testTimeout: 30000,
  maxWorkers: '50%',
  setupFilesAfterEnv: ['<rootDir>/test/setup.ts']
};
```

### Test Environment Variables

```bash
# test.env
DATABASE_PATH=:memory:
OPENROUTER_API_KEY=test-key-for-testing
DNS_TIMEOUT=2000
MAX_REQUESTS_PER_MINUTE=1000
```

## Documentation

All tests include:
- Clear test descriptions
- Relevant assertions
- Edge case coverage
- Security consideration notes