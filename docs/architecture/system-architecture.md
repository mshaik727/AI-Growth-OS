# System Architecture

## Overview

AI Growth OS is an AI Search & Research Engine built with a layered architecture that prioritizes security, reliability, and correct AI orchestration. All network requests are protected by connection-time DNS validation to prevent SSRF and DNS rebinding attacks.

## Architecture Layers

```
┌─────────────────────────────────────────────────────────────────┐
│                      Presentation Layer                         │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐│
│  │   Web UI        │  │   API Clients   │  │  CLI Tools       ││
│  └─────────────────┘  └─────────────────┘  └─────────────────┘│
├─────────────────────────────────────────────────────────────────┤
│                      Application Layer                            │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐│
│  │   Crawler       │  │   Lead          │  │   AI            ││
│  │   Service       │  │   Discovery     │  │   Service       ││
│  └─────────────────┘  └─────────────────┘  └─────────────────┘│
├─────────────────────────────────────────────────────────────────┤
│                      Security Layer                             │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐│
│  │   DNS Proxy     │  │   SSRF Guard    │  │   Request       ││
│  │                 │  │                 │  │   Validator     ││
│  └─────────────────┘  └─────────────────┘  └─────────────────┘│
├─────────────────────────────────────────────────────────────────┤
│                      Data Access Layer                          │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐│
│  │   SQLite DB     │  │   Cache         │  │   Storage       ││
│  │   (leads.db)    │  │                 │  │   Adapter       ││
│  └─────────────────┘  └─────────────────┘  └─────────────────┘│
├─────────────────────────────────────────────────────────────────┤
│                      External Integrations                        │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐│
│  │   OpenRouter    │  │   Playwright    │  │   HTTP Services  ││
│  │   API           │  │   Browser       │  │                  ││
│  └─────────────────┘  └─────────────────┘  └─────────────────┘│
└─────────────────────────────────────────────────────────────────┘
```

## Core Components

### 1. DNS-Validating Proxy (`src/services/DnsProxy.ts`)

**Purpose:** Security gate for all network requests with connection-time DNS validation

**Key Features:**
- **Connection-time DNS validation**: Validates resolved IPs immediately before socket creation
- **IP classification using ipaddr.js**: Accurate public/private IP detection
- **HTTP/HTTPS proxy**: Transparent proxy for all outbound requests
- **HTTP CONNECT tunnel**: Secure HTTPS tunneling via CONNECT method
- **DNS rebinding protection**: Pins resolved IPs to detect changes

**Exported Functions:**

```typescript
// IP validation and classification
export function isPublicIp(ip: string): boolean    // Checks if IP is routable (unicast)
export function isPrivateIp(ip: string): boolean    // Returns true for non-public IPs
export function isLoopbackIp(ip: string): boolean   // Checks for loopback addresses
export function isAllowedDestination(ip: string, allowLoopbackForTests: boolean): boolean

// IP normalization
export function normalizeIp(ip: string): string     // Normalizes to canonical lowercase

// DNS resolution
export async function resolveAllAddresses(hostname: string): Promise<string[]>  // Resolves A/AAAA with timeout

// Server startup
export async function startDnsProxy(options: DnsProxyOptions): Promise<DnsProxyServer>
```

**Connection-Time Validation Flow:**

1. **DNS Resolution**: Resolve hostname to IP addresses (both IPv4 and IPv6)
2. **IP Validation**: Check each resolved IP using `ipaddr.js.range() === 'unicast'`
3. **Socket Creation**: Only proceed with `net.connect()` or `tls.connect()` after validation
4. **Connection Verification**: Verify the actual remote address matches the validated IP

```typescript
const addresses = await resolveAllAddresses(hostname);

for (const addr of addresses) {
  if (!isAllowedDestination(addr, allowLoopbackForTests)) {
    throw new Error(`Blocked prohibited destination address: ${addr}`);
  }
}

const upstream = net.connect({ host: selectedIp, port, family });

// Verify connection target
if (normalizeIp(upstream.remoteAddress) !== normalizeIp(selectedIp)) {
  throw new Error('Upstream remote address does not match validated IP');
}
```

### 2. Crawler Service (`src/services/CrawlerService.ts`)

**Purpose:** Web content extraction and processing with SSRF protection

**Key Features:**
- Playwright browser automation for JavaScript-rendered content
- DNS-validating proxy integration for connection-time DNS enforcement
- URL validation and normalization before any network request
- Content extraction and structuring

**Connection Flow with SSRF Protection:**

```
URL Request
    │
    ▼
CrawlerService.validateAndResolveUrl()
    │  → DNS resolution + IP validation
    │  → DNS pinning check
    ▼
Playwright Browser (with DNS Proxy)
    │
    ▼
Route Handler: validateAndResolveUrl() for each resource
    │  → Blocks external resource requests
    ▼
Content Extraction
    │
    ▼
Database Storage
```

**Key Methods:**

```typescript
async startDnsValidProxy(): Promise<void>    // Starts the DNS-validating proxy
getProxyAddress(): string | undefined         // Returns proxy address for browser config
async validateAndResolveUrl(url: string, baseUrl?: string): Promise<string | null>
async crawl(url: string, options: CrawlConfig): Promise<CrawlResult>
async crawlMultiple(urls: string[], options: CrawlConfig): Promise<CrawlResult[]>
async close(): Promise<void>
```

**DNS Pinning for Rebinding Protection:**

```typescript
private pinnedIpMap: Map<string, string>;

async validateAndResolveUrl(url: string): Promise<string | null> {
  // ...

  // Detects DNS rebinding - IP changed from previously pinned value
  const pinnedIp = pinnedIpMap.get(hostname);
  if (pinnedIp && !addresses.includes(pinnedIp)) {
    return null; // DNS rebinding attack blocked
  }

  // Pin the first address for subsequent validations
  if (!pinnedIpMap.has(hostname)) {
    pinnedIpMap.set(hostname, addresses[0]);
  }

  return absoluteUrl;
}
```

### 3. AI Orchestration (`src/services/AIService.ts`)

**Purpose:** Intelligent task routing and model coordination

**Key Features:**
- Qwen as primary reasoning model
- Gemma for independent verification
- Model selection based on task type
- Response aggregation

### 4. Database Layer

**Purpose:** Persistent storage and data management

**Schema:**

```sql
leads (
  id INTEGER PRIMARY KEY,
  source_url TEXT,
  company_name TEXT,
  contact_name TEXT,
  email TEXT,
  phone TEXT,
  notes TEXT,
  created_at TIMESTAMP,
  verified INTEGER DEFAULT 0
)
```

**Access:** `better-sqlite3` with parameterized queries

## Data Flow Architecture

### 1. HTTP Request Flow (with SSRF Protection)

```
Client Request
     │
     ▼
[DnsProxy.handleRequest()] ← HTTP Server
     │
     ├──────────────────────────────────────┐
     ▼                                      ▼
[HTTP]                                [HTTPS]
     │                                      │
     ▼                                      ▼
[validateAndConnectHttp()]            [handleConnect()]
     │                                      │
     │ DNS Resolve → IP Validate → Socket    │ DNS Resolve → IP Validate → Socket
     │                                      │
     ▼                                      ▼
[net.connect()]                       [net.connect()]
     │                                      │
     ▼                                      ▼
[Upstream HTTP Server]           [Upstream HTTPS Server]
     │                                      │
     ▼                                      ▼
[Response Stream]──────────────► Client Response
```

### 2. Playwright Crawl Flow

```
crawl(url)
     │
     ▼
[validateAndResolveUrl(url)] ← DNS rebinding check
     │
     ▼
[startDnsValidProxy()] ← Initialize proxy
     │
     ▼
[Browser.newContext({proxy})] ← Route through proxy
     │
     ▼
[page.route(**)] → validateAndResolveUrl() ← Block external resources
     │
     ▼
[page.goto(url)]
     │
     ├──────────────┐
     ▼              ▼
[Success]     [Redirect] → validateRedirectDestination()
                    │
                    ▼
              [validateAndResolveUrl()] ← Check redirect target
```

### 3. Lead Discovery Flow

```
Source URL
     │
     ▼
[Playwright Crawl] → SSRF-protected
     │
     ▼
[Qwen Analysis] ← Initial extraction
     │
     ▼
[Gemma Verification]
     │
     ▼
[Lead Candidate]
     │
     ▼
[Database Persistence]
```

## Security Architecture

### Defense-in-Depth

1. **DNS Proxy Layer**: Validates all outbound connections at connection time
2. **IP Validation**: Strict unicast-only IP checking using ipaddr.js
3. **SSRF Prevention**: Connection-time enforcement prevents DNS rebinding attacks
4. **DNS Pinning**: Detects when DNS records change mid-session
5. **Timeout Controls**: All DNS and network operations have timeouts
6. **Error Isolation**: Safe error messages without sensitive data
7. **Port Restrictions**: Only ports 80 and 443 allowed for proxy connections
8. **Response Size Limits**: 2MB max response size

### SSRF Protection Implementation

```typescript
// 1. Hostname extraction
const url = new URL(inputUrl);
const hostname = url.hostname;

// 2. DNS resolution
const addresses = await resolveAllAddresses(hostname);

// 3. IP validation (connection-time)
for (const addr of addresses) {
  if (!isPublicIp(addr)) {
    throw new Error('Private IP not allowed');
  }
}

// 4. Socket creation only after validation
net.connect({ host: validatedAddress, port: targetPort, family });
```

### HTTP CONNECT Tunnel (HTTPS)

```
Client ───CONNECT hostname:443───► Proxy
    │                                   │
    │◄──────200 Connection Established─│
    │                                   │
    │ TLS Handshake goes through proxy │
    │                                   │
    │ HTTP Request over TLS ───────────►│
    │                                   │
    │ ◄──────────── HTTP Response ──────│
```

### Proxy Mode (HTTP)

```
Client ───GET http://target/path───► Proxy
    │                                │
    │◄──────HTTP Response ───────────│
```

## Component Dependencies

### External Dependencies (package.json)

| Package | Purpose | Version |
|---------|---------|---------|
| better-sqlite3 | Database | ^9.0.0 |
| playwright | Browser automation | ^1.47.0 |
| ipaddr.js | IP classification | ^1.9.0 |
| cockatiel | Circuit breakers | ^4.0.0 |
| axios | HTTP client | ^1.6.0 |
| cheerio | HTML parsing | ^1.0.0-rc.12 |

### Internal Dependencies

```
CrawlerService → DnsProxy
CrawlerService → AIService
AIService → OpenRouter API
DnsProxy → (uses net.Socket, no database)
```

## Configuration

### Environment Variables

```bash
# Database
DATABASE_URL=./data/leads.db

# Security
DNS_TIMEOUT_MS=5000
MAX_RESPONSE_SIZE=10485760

# AI Models
Qwen_MODEL=qwen/qwen3.8-27b:free
Gemma_MODEL=google/gemma-4-31b-it:free

# OpenRouter
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
OPENROUTER_TIMEOUT=30000

# Crawler
MAX_PAGES=10
HEADERS_TIMEOUT=10000
```

### DNSProxyOptions

```typescript
interface DnsProxyOptions {
  allowLocalHost: boolean;   // Allow localhost/loopback for testing
  timeout: number;           // Request timeout in ms
  pinnedIpMap: Map<string, string>;  // DNS pinning for rebinding protection
}
```

## Monitoring & Observability

- Error logging with context (no secrets)
- Request timing metrics
- DNS resolution statistics
- Model response tracking
- SSRF attempt counts

## Scalability Considerations

- SQLite suitable for development/small-scale
- Connection pooling for high-concurrency
- Caching layer for repeated DNS lookups
- Horizontal scaling via multiple crawler instances

## Test Architecture

The test suite verifies:

1. **SSRF Protection Tests (12 tests)**: Private IP blocking, DNS rebinding simulation, IPv6 validation, timeout handling
2. **Integration Tests**: HTTP/HTTPS proxy functionality, Playwright crawling, error handling
3. **TypeScript Compilation**: Strict mode compliance
4. **Database Preservation**: Production database never modified by tests

---

## Current implementation correction — 2026-12-17

The Playwright browser-crawler diagrams and redirect-validation flow above are historical design material, not current runtime behavior. Untrusted public pages are fetched through the bounded streaming HTTP(S) transport in `src/services/CrawlerService.ts`. The transport pins validated DNS addresses, caps response bytes while streaming, rejects compressed responses and does not follow redirects. JavaScript rendering is intentionally unavailable until the browser network boundary can enforce equivalent pre-buffer byte limits. The Playwright package remains in the dependency/CI setup but is not the untrusted-page crawler.

Current implementation and limitations: [docs/CURRENT_IMPLEMENTATION_RECONCILIATION.md](../CURRENT_IMPLEMENTATION_RECONCILIATION.md).

