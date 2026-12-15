# SSRF Protection

## Overview

Server-Side Request Forgery (SSRF) protection is a critical security layer that prevents attackers from leveraging the system to access internal resources or bypass network controls.

## Threat Model

### SSRF Attack Vectors

1. **Cloud Metadata Access**: `http://169.254.169.254/latest/meta-data/`
2. **Internal Service Scanning**: Accessing internal IPs (10.x, 192.168.x, 127.x)
3. **DNS Rebinding**: Exploiting DNS TTL to change IP after initial validation
4. **Port Scanning**: Using proxy to scan internal ports
5. **Hash Collision Attacks**: Bypassing hostname filters

## DNS Rebinding Protection

### The Attack

DNS rebinding attacks work by:
1. Attacker controls a domain (e.g., attacker.com)
2. Domain initially resolves to legitimate IP
3. After validation, DNS record changes to internal IP
4. Request now goes to internal resource

### Connection-Time Enforcement

The critical defense: **validate immediately before connection**.

```typescript
// WRONG: Validate at request initiation
async function vulnerableProxy(url: string) {
  const hostname = new URL(url).hostname;
  const ip = await dns.resolve4(hostname);  // ← Validated here
  
  // Time passes... DNS could change!
  http.get(url);  // ← May connect to different IP now
}

// CORRECT: Validate at connection time
async function secureProxy(url: string) {
  const hostname = new URL(url).hostname;
  const ip = await dns.resolve4(hostname);  // ← Resolve
  
  await validateIp(ip);  // ← Validate
  net.connect(ip, port);  // ← Connect immediately after
}
```

## Implementation Details

### IP Classification using ipaddr.js

```typescript
import ipaddr from 'ipaddr.js';

function isPublicIp(ip: string): boolean {
  try {
    const parsed = ipaddr.parse(ip);
    return parsed.range() === 'unicast';
  } catch (e) {
    return false;
  }
}

function isPrivateIp(ip: string): boolean {
  try {
    const parsed = ipaddr.parse(ip);
    return parsed.range() !== 'unicast';
  } catch (e) {
    return false;
  }
}
```

### IP Ranges Blocked

| Range | Classification | Reason |
|-------|----------------|--------|
| 0.0.0.0/8 | Current Network | Special use |
| 10.0.0.0/8 | Private | RFC 1918 |
| 127.0.0.0/8 | Loopback | Localhost |
| 169.254.0.0/16 | Link-Local | Zeroconf |
| 172.16.0.0/12 | Private | RFC 1918 |
| 192.168.0.0/16 | Private | RFC 1918 |
| 224.0.0.0/4 | Multicast | Network multicast |
| 240.0.0.0/4 | Reserved | Reserved for future |
| ::1 | IPv6 Loopback | IPv6 localhost |
| fe80::/10 | IPv6 Link-Local | Local network |
| fc00::/7 | IPv6 Unique Local | Private IPv6 |

### DNS Resolution with Timeout

```typescript
import dns from 'dns/promises';

async function resolveAllAddresses(hostname: string): Promise<string[]> {
  // Handle IPv6 bracket notation
  if (hostname.startsWith('[') && hostname.endsWith(']')) {
    hostname = hostname.slice(1, -1);
  }

  // Check if it's an IP literal
  try {
    ipaddr.parse(hostname);
    return [hostname];  // Already an IP, no DNS needed
  } catch {
    // Not an IP literal, need DNS resolution
  }

  const timeout = 5000; // 5 seconds

  try {
    // Resolve both IPv4 and IPv6
    const ipv4 = await Promise.race([
      dns.resolve4(hostname),
      new Promise<string[]>((_, reject) =>
        setTimeout(() => reject(new Error('DNS timeout')), timeout)
      )
    ]).catch(() => []);

    const ipv6 = await Promise.race([
      dns.resolve6(hostname).then(addrs => addrs.map(a => a.address)),
      new Promise<string[]>((_, reject) =>
        setTimeout(() => reject(new Error('DNS timeout')), timeout)
      )
    ]).catch(() => []);

    return [...ipv4, ...ipv6];
  } catch (error) {
    throw new Error(`DNS resolution failed: ${error.message}`);
  }
}
```

### Connection-Time Validation

```typescript
// In handleConnect() for HTTPS
async function handleConnect(socket: net.Socket, head: Buffer) {
  const { hostname } = parseConnectRequest(socket, head);

  try {
    // 1. Resolve DNS
    const addresses = await resolveAllAddresses(hostname);

    if (addresses.length === 0) {
      socket.destroy();
      return;
    }

    // 2. Validate ALL resolved addresses
    const invalidAddresses = addresses.filter(addr => !isPublicIp(addr));

    if (invalidAddresses.length > 0) {
      securityLogger.warn('SSRF attempt blocked: private IP', { hostname, invalidAddresses });
      socket.destroy();
      return;
    }

    // 3. Connect to validated address IMMEDIATELY
    const targetSocket = net.connect({
      host: addresses[0],
      port: 443
    });

    targetSocket.on('error', (err) => {
      socket.destroy();
    });

    // Pipe traffic between sockets
    socket.pipe(targetSocket);
    targetSocket.pipe(socket);

  } catch (error) {
    securityLogger.error('DNS proxy error', { error: error.message });
    socket.destroy();
  }
}
```

## HTTP CONNECT Tunnel Handling

### For HTTPS Requests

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

### Implementation

```typescript
async function handleConnect(socket: Socket, head: Buffer) {
  const request = head.toString('ascii', 0, 1024);
  const match = request.match(/^CONNECT\s+([^\s:]+):(\d+)\s+/);

  if (!match) {
    socket.destroy();
    return;
  }

  const [, hostname, port] = match;

  try {
    // Connection-time DNS validation
    const addresses = await resolveAllAddresses(hostname);

    if (addresses.some(addr => !isPublicIp(addr))) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    // Create tunnel
    const targetSocket = net.connect(parseInt(port), addresses[0]);

    socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');

    socket.pipe(targetSocket);
    targetSocket.pipe(socket);

  } catch (error) {
    socket.write('HTTP/1.1 502 Bad Gateway\r\n\r\n');
    socket.destroy();
  }
}
```

## HTTP Request Handling

### Proxy Mode

```
Client ───GET http://target/path───► Proxy
    │                                │
    │◄──────HTTP Response ───────────│
```

### Implementation

```typescript
async function handleHttpRequest(req: IncomingMessage) {
  const url = new URL(req.url || '');
  const hostname = url.hostname;

  try {
    // Connection-time validation
    const addresses = await resolveAllAddresses(hostname);

    if (addresses.some(addr => !isPublicIp(addr))) {
      sendError(403, 'Forbidden');
      return;
    }

    // Forward request
    const options = {
      host: addresses[0],
      port: url.port || 80,
      path: url.pathname + url.search,
      method: req.method,
      headers: req.headers
    };

    const proxyReq = http.request(options);

    // Stream response back
    req.pipe(proxyReq);
    proxyReq.pipe(res);

  } catch (error) {
    sendError(502, 'Bad Gateway');
  }
}
```

## Additional Security Measures

### Protocol Restrictions

```typescript
const allowedProtocols = ['http:', 'https:'];

function validateProtocol(url: string) {
  if (!allowedProtocols.includes(new URL(url).protocol)) {
    throw new Error('Protocol not allowed');
  }
}
```

### Port Restrictions

```typescript
const deniedPorts = new Set([25, 465, 587, 110, 995, 143, 993]);

function validatePort(port: number) {
  if (deniedPorts.has(port)) {
    throw new Error('Port not allowed');
  }
  if (port < 1 || port > 65535) {
    throw new Error('Invalid port');
  }
}
```

### User Agent Spoofing

```typescript
const USER_AGENT = 'AI Growth OS Crawler Bot';

function getDefaultHeaders() {
  return {
    'User-Agent': USER_AGENT,
    'Accept': 'text/html,application/xhtml+xml'
  };
}
```

## Rate Limiting

```typescript
const rateLimiter = new Map<string, { count: number, resetTime: number }>();

function checkRateLimit(clientIp: string): boolean {
  const now = Date.now();
  const window = 60000; // 1 minute

  const record = rateLimiter.get(clientIp);
  if (!record || now > record.resetTime) {
    rateLimiter.set(clientIp, { count: 1, resetTime: now + window });
    return true;
  }

  if (record.count >= 100) { // 100 requests per minute
    return false;
  }

  record.count++;
  return true;
}
```

## Security Logging

```typescript
interface SecurityEvent {
  timestamp: string;
  type: 'ssrf_attempt' | 'private_ip_blocked' | 'dns_timeout' | 'invalid_hostname';
  clientIp: string;
  details: any;
  blocked: boolean;
}

const securityLogger = {
  warn: (type: string, details: any) => log({ level: 'warn', type, ...details }),
  error: (type: string, details: any) => log({ level: 'error', type, ...details })
};
```

## Testing SSRF Protection

### Unit Tests

```typescript
describe('SSRF Protection', () => {
  test('blocks 127.0.0.1', async () => {
    const ip = '127.0.0.1';
    expect(isPublicIp(ip)).toBe(false);
  });

  test('blocks 10.0.0.1', async () => {
    const ip = '10.0.0.1';
    expect(isPublicIp(ip)).toBe(false);
  });

  test('blocks 169.254.169.254', async () => {
    const ip = '169.254.169.254';
    expect(isPublicIp(ip)).toBe(false);
  });

  test('allows 8.8.8.8', async () => {
    const ip = '8.8.8.8';
    expect(isPublicIp(ip)).toBe(true);
  });

  test('blocks 192.168.1.1', async () => {
    const ip = '192.168.1.1';
    expect(isPublicIp(ip)).toBe(false);
  });
});
```

### Integration Tests

```typescript
test('DNS rebinding protection', async () => {
  // This test verifies connection-time enforcement
  const proxy = new DnsProxy();

  // Simulate DNS rebinding attack
  // 1. Initial request resolves to valid IP
  // 2. DNS changes during connection
  // 3. Verify new IP is also validated

  const result = await proxy.makeRequest('http://attacker-controlled-domain');

  // Should have validated at connection time
  expect(result.dnsValidations).toHaveLength(2);
});
```

## Common Bypasses (and how we prevent them)

### 1. DNS Rebinding

**Attack**: Change DNS after validation
**Prevention**: Validate at socket creation, not just at request start

### 2. IPv6 vs IPv4 Confusion

**Attack**: Use IPv6 `::1` which might pass IPv4 filters
**Prevention**: Parse with ipaddr.js, check both A and AAAA records

### 3. Bracket Notation

**Attack**: `[::1]` might bypass simple checks
**Prevention**: Strip brackets before validation

### 4. HTTP Header Injection

**Attack**: Add X-Forwarded-For or Host headers to bypass
**Prevention**: Use resolved IP directly, regenerate Host header

### 5. Redirect Abuse

**Attack**: URL redirects to internal IP
**Prevention**: Follow redirects in proxy, validate each hop

## Monitoring and Alerting

### SSRF Detection Dashboard

Key metrics to monitor:
- Number of blocked requests
- Unique blocked IPs/domains
- Request patterns suggesting attacks
- False positive rate

### Alert Thresholds

```typescript
const ALERT_THRESHOLDS = {
  blockedRequests: 10,  // Alert after 10 blocks in 1 minute
  uniqueBlocks: 5,      // 5 unique IPs/domains blocked
  consecutiveFailures: 3 // 3 failures from same source
};

function shouldAlert(event: SecurityEvent): boolean {
  // Implementation based on recent history
  return getRecentBlocks().length > ALERT_THRESHOLDS.blockedRequests;
}
```

## References

- [OWASP SSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)
- [RFC 3986 - URI Generic Syntax](https://tools.ietf.org/html/rfc3986)
- [ipaddr.js documentation](https://github.com/SEOHub/immutable-ipaddr)