import * as http from 'http';
import * as https from 'https';
import * as tls from 'tls';
import { URL } from 'url';
import * as dnsPromises from 'dns/promises';
import * as dns from 'dns';
import * as net from 'net';
import * as ipaddr from 'ipaddr.js';
import { Socket } from 'net';

const DNS_TIMEOUT_MS = 3000;

export function normalizeIp(ip: string): string {
  return ipaddr.process(ip).toString().toLowerCase();
}

export function isLoopbackIp(ip: string): boolean {
  try {
    const parsed = ipaddr.process(ip);
    return parsed.range() === 'loopback';
  } catch {
    return false;
  }
}

export function isPublicIp(ip: string): boolean {
  try {
    const parsed = ipaddr.process(ip);
    return parsed.range() === 'unicast';
  } catch {
    return false;
  }
}

export function isPrivateIp(ip: string): boolean {
  try {
    const parsed = ipaddr.process(ip);
    return parsed.range() !== 'unicast';
  } catch {
    return true;
  }
}

/** Extract every IPv4/IPv6 answer from a DNS resolver result. */
export function collectDnsAnswerAddresses(records: unknown[]): string[] {
  const addresses: string[] = [];
  for (const record of records) {
    if (typeof record === 'string') {
      addresses.push(record);
    } else if (record && typeof record === 'object' && 'address' in record &&
               typeof (record as { address?: unknown }).address === 'string') {
      addresses.push((record as { address: string }).address);
    }
  }
  return [...new Set(addresses.map(normalizeIp))];
}

export function isAllowedDestination(
  ip: string,
  allowLoopbackForTests = false
): boolean {
  if (allowLoopbackForTests && isLoopbackIp(ip)) {
    return true;
  }

  return isPublicIp(ip);
}

async function resolveWithTimeout<T>(
  operation: Promise<T>,
  timeoutMs = DNS_TIMEOUT_MS
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      operation,
      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('DNS resolution timeout')),
          timeoutMs
        );
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function resolveAllAddresses(
  hostname: string
): Promise<string[]> {
  // Handle IP literals (both IPv4 and IPv6) before attempting DNS resolution
  // IP literals may be in bracket notation like [::1] or plain 127.0.0.1
  try {
    // Strip brackets from IPv6 notation (e.g., [::1] -> ::1)
    const cleanedHostname = hostname.replace(/^\[|\]$/g, '');
    const literal = ipaddr.parse(cleanedHostname);
    return [normalizeIp(literal.toString())];
  } catch {
    // Not an IP literal, proceed with DNS resolution
  }

  const results = await Promise.allSettled([
    resolveWithTimeout(dnsPromises.resolve4(hostname)),
    resolveWithTimeout(dnsPromises.resolve6(hostname))
  ]);

  const addresses: string[] = [];

  for (const result of results) {
    if (result.status === 'fulfilled') {
      // resolve4 returns string[], resolve6 returns {address, family}[]
      if (Array.isArray(result.value) && result.value.length > 0) {
        // Inspect every A/AAAA answer. Checking only the first answer can miss a
        // mixed public/private DNS response and permit access to an internal IP.
        addresses.push(...collectDnsAnswerAddresses(result.value));
      }
    } else {
      const error = result.reason as NodeJS.ErrnoException;

      if (
        error.code !== 'ENODATA' &&
        error.code !== 'ENOTFOUND' &&
        error.code !== 'EAI_AGAIN'
      ) {
        throw error;
      }
    }
  }

  const unique = [...new Set(addresses.map(normalizeIp))];

  if (unique.length === 0) {
    throw new Error(`No DNS addresses found for ${hostname}`);
  }

  return unique;
}

function parseConnectAuthority(authority: string): {
  hostname: string;
  port: number;
} {
  const url = new URL(`http://${authority}`);

  if (
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('Invalid CONNECT authority');
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const port = Number(url.port);

  if (!hostname || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid CONNECT destination');
  }

  return { hostname, port };
}

export interface DnsProxyOptions {
  allowLocalHost: boolean;
  timeout: number;
  pinnedIpMap: Map<string, string>;
}

export interface DnsProxyServer {
  close(): Promise<void>;
  server: http.Server;
  port: number;
}

interface TLSSocket extends NodeJS.ReadableStream, NodeJS.WritableStream {
  destroy(error?: Error): this;
}

class DnsValidatingProxy {
  private server: http.Server | null = null;
  private options: DnsProxyOptions;
  private activeSockets = new Set<Socket>();

  constructor(options: DnsProxyOptions) {
    this.options = options;
  }

  listen(port: number, hostname: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => this.handleRequest(req, res));
      (this.server as any).listen(port, hostname, () => resolve());
      (this.server as any).on('error', reject);

      (this.server as any).on('connect', (req: http.IncomingMessage, clientSocket: Socket, head: Buffer) => {
        void this.handleConnect(req, clientSocket, head);
      });
    });
  }

  getPort(): number {
    if (!this.server) throw new Error('Server not started');
    const address = (this.server as any).address();
    if (!address || typeof address === 'string') {
      throw new Error('Failed to get server port');
    }
    return address.port;
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    try {
      const parsedUrl = new URL(req.url || '/', `http://${req.headers.host}`);
      const hostname = parsedUrl.hostname;
      const method = (req as any).method || 'GET';

      if (parsedUrl.protocol === 'https:') {
        await this.handleHttpsRequest(req, res, parsedUrl, hostname, method);
      } else {
        await this.handleHttpRequest(req, res, parsedUrl, method);
      }

    } catch (error) {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end(`Proxy error: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  private async handleConnect(
    req: http.IncomingMessage,
    clientSocket: Socket,
    head: Buffer
  ): Promise<void> {
    let upstream: Socket | undefined;

    const cleanup = () => {
      if (upstream) {
        this.activeSockets.delete(upstream);
      }

      this.activeSockets.delete(clientSocket);
    };

    this.activeSockets.add(clientSocket);

    try {
      if (clientSocket.destroyed) return;

      const authority = req.url;

      if (!authority) {
        throw new Error('Missing CONNECT authority');
      }

      const { hostname, port } = parseConnectAuthority(authority);

      if (port !== 443) {
        throw new Error('CONNECT destination port not allowed');
      }

      let addresses: string[];

      try {
        const literal = ipaddr.parse(hostname);
        addresses = [normalizeIp(literal.toString())];
      } catch {
        addresses = await resolveAllAddresses(hostname);
      }

      const allowLoopbackForTests =
        this.options.allowLocalHost === true;

      for (const address of addresses) {
        if (!isAllowedDestination(address, allowLoopbackForTests)) {
          throw new Error(
            `Blocked prohibited destination address: ${address}`
          );
        }
      }

      const selectedIp = addresses[0];

      if (!selectedIp) {
        throw new Error('No validated destination IP');
      }

      upstream = net.connect({
        host: selectedIp,
        port,
        family: ipaddr.parse(selectedIp).kind() === 'ipv4' ? 4 : 6
      });

      this.activeSockets.add(upstream);

      const connectTimeout = setTimeout(() => {
        upstream?.destroy(new Error('Upstream connection timeout'));
      }, 10000);

      try {
        await new Promise<void>((resolve, reject) => {
          upstream!.once('connect', resolve);
          upstream!.once('error', reject);
        });
      } finally {
        clearTimeout(connectTimeout);
      }

      if (!upstream.remoteAddress) {
        throw new Error('Missing upstream remote address');
      }

      if (
        normalizeIp(upstream.remoteAddress) !== normalizeIp(selectedIp)
      ) {
        throw new Error('Upstream remote address does not match validated IP');
      }

      if (clientSocket.destroyed || upstream.destroyed) {
        throw new Error('Socket closed before tunnel establishment');
      }

      clientSocket.write(
        'HTTP/1.1 200 Connection Established\r\n' +
        'Proxy-Agent: AI-Growth-OS\r\n' +
        '\r\n'
      );

      if (head && head.length > 0) {
        upstream.write(head);
      }

      clientSocket.pipe(upstream);
      upstream.pipe(clientSocket);

      clientSocket.once('error', () => upstream?.destroy());
      upstream.once('error', () => clientSocket.destroy());

      clientSocket.once('close', () => {
        upstream?.destroy();
        cleanup();
      });

      upstream.once('close', () => {
        clientSocket.destroy();
        cleanup();
      });

    } catch (error) {
      upstream?.destroy();

      if (!clientSocket.destroyed) {
        clientSocket.end(
          'HTTP/1.1 502 Bad Gateway\r\n' +
          'Connection: close\r\n' +
          'Content-Length: 0\r\n' +
          '\r\n'
        );
      }

      cleanup();

      console.error(`DNS Proxy CONNECT error: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async validateAndConnectHttp(parsedUrl: URL, method: string, originalReq: http.IncomingMessage, res: http.ServerResponse, timeout: number): Promise<net.Socket> {
    const hostname = parsedUrl.hostname;
    const targetPort = parsedUrl.port ? parseInt(parsedUrl.port, 10) : 80;

    const addresses = await resolveAllAddresses(hostname);

    if (addresses.length === 0) {
      const specialLocalhostHostnames = ['localhost', 'localhost.localdomain', 'ip6-localhost', 'ip6-loopback'];
      if (specialLocalhostHostnames.includes(hostname)) {
        if (!this.options.allowLocalHost) {
          throw new Error('DNS-rebinding protection: localhost access blocked');
        }
        addresses.push('127.0.0.1');
        this.options.pinnedIpMap.set(hostname, '127.0.0.1');
      } else {
        throw new Error('DNS resolution failed');
      }
    }

    for (const addr of addresses) {
      if (!isAllowedDestination(addr, this.options.allowLocalHost)) {
        throw new Error('DNS-rebinding protection: private IP detected');
      }
    }

    const pinnedIp = this.options.pinnedIpMap.get(hostname);
    if (pinnedIp && !addresses.includes(pinnedIp)) {
      throw new Error('DNS-rebinding protection: IP changed from pinned value');
    }

    if (!this.options.pinnedIpMap.has(hostname)) {
      this.options.pinnedIpMap.set(hostname, addresses[0]);
    }

    const selectedIp = addresses[0];
    const selectedFamily = ipaddr.parse(selectedIp).kind() === 'ipv4' ? 4 : 6;

    const socket = await new Promise<Socket>((resolve, reject) => {
      const socket = net.connect({
        host: selectedIp,
        port: targetPort,
        family: selectedFamily
      });

      const timer = setTimeout(() => {
        socket.destroy();
        reject(new Error('HTTP connection timeout'));
      }, timeout);

      socket.once('connect', () => {
        clearTimeout(timer);
        resolve(socket);
      });
      socket.once('error', (err: Error) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    return socket;
  }

  private async validateAndConnectHttps(hostname: string): Promise<{ ip: string; family: number }> {
    const addresses = await resolveAllAddresses(hostname);

    if (addresses.length === 0) {
      const specialLocalhostHostnames = ['localhost', 'localhost.localdomain', 'ip6-localhost', 'ip6-loopback'];
      if (specialLocalhostHostnames.includes(hostname)) {
        if (!this.options.allowLocalHost) {
          throw new Error('DNS-rebinding protection: localhost access blocked');
        }
        addresses.push('127.0.0.1');
        this.options.pinnedIpMap.set(hostname, '127.0.0.1');
      } else {
        throw new Error('DNS resolution failed');
      }
    }

    for (const addr of addresses) {
      if (!isAllowedDestination(addr, this.options.allowLocalHost)) {
        throw new Error('DNS-rebinding protection: private IP detected');
      }
    }

    const pinnedIp = this.options.pinnedIpMap.get(hostname);
    if (pinnedIp && !addresses.includes(pinnedIp)) {
      throw new Error('DNS-rebinding protection: IP changed from pinned value');
    }

    if (!this.options.pinnedIpMap.has(hostname)) {
      this.options.pinnedIpMap.set(hostname, addresses[0]);
    }

    const selectedIp = addresses[0];
    const family = ipaddr.parse(selectedIp).kind() === 'ipv4' ? 4 : 6;

    return { ip: selectedIp, family };
  }

  private async handleHttpsRequest(
    originalReq: http.IncomingMessage,
    res: http.ServerResponse,
    parsedUrl: URL,
    hostname: string,
    method: string
  ): Promise<void> {
    const timeout = this.options.timeout;
    let socket: TLSSocket | null = null;
    let cleanupTimer: NodeJS.Timeout | undefined;

    try {
      const { ip: resolvedIp, family } = await this.validateAndConnectHttps(hostname);
      const targetPort = parsedUrl.port ? parseInt(parsedUrl.port, 10) : 443;

      socket = tls.connect({
        host: resolvedIp,
        port: targetPort,
        servername: hostname,
        rejectUnauthorized: true,
        lookup: (_host: string, _options: dns.LookupOptions, callback: (err: Error | null, address: string, family: number) => void) => {
          callback(null, resolvedIp, family);
        }
      }) as TLSSocket;

      cleanupTimer = setTimeout(() => {
        socket?.destroy();
        if (!res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'text/plain' });
          res.end('HTTPS connection timeout');
        }
      }, timeout);

      await new Promise<void>((resolve, reject) => {
        socket!.once('secureConnect', () => {
          clearTimeout(cleanupTimer);
          cleanupTimer = undefined;
          resolve();
        });
        socket!.once('error', (err: Error) => {
          clearTimeout(cleanupTimer);
          cleanupTimer = undefined;
          reject(err);
        });
      });

      const headers: Record<string, string> = {
        'User-Agent': 'AI-Growth-OS-DNS-Proxy/1.0',
        'Connection': 'close'
      };

      for (const [key, value] of Object.entries(originalReq.headers)) {
        if (value !== undefined && key !== 'host' && key !== 'connection') {
          headers[key] = Array.isArray(value) ? value.join(', ') : value;
        }
      }
      headers['Host'] = parsedUrl.host;

      const request = http.request({
        hostname: resolvedIp,
        port: targetPort,
        method: method,
        path: `${parsedUrl.pathname}${parsedUrl.search}`,
        headers: headers,
        family: family
      }, (response) => {
        res.writeHead(response.statusCode || 502, response.headers as Record<string, string>);
        response.pipe(res);
      });

      request.on('error', (err: Error) => {
        if (!res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'text/plain' });
          res.end(`Connection error: ${err.message}`);
        }
      });

      originalReq.pipe(request);

    } catch (error) {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'text/plain' });
        res.end(`Connection error: ${error instanceof Error ? error.message : String(error)}`);
      }
    } finally {
      if (cleanupTimer) clearTimeout(cleanupTimer);
    }
  }

  private async handleHttpRequest(
    originalReq: http.IncomingMessage,
    res: http.ServerResponse,
    parsedUrl: URL,
    method: string
  ): Promise<void> {
    const timeout = this.options.timeout;

    try {
      const socket = await this.validateAndConnectHttp(parsedUrl, method, originalReq, res, timeout);

      const headers: Record<string, string> = {
        'User-Agent': 'AI-Growth-OS-DNS-Proxy/1.0',
        'Connection': 'close'
      };

      for (const [key, value] of Object.entries(originalReq.headers)) {
        if (value !== undefined && key !== 'host' && key !== 'connection') {
          headers[key] = Array.isArray(value) ? value.join(', ') : value;
        }
      }
      headers['Host'] = parsedUrl.host;

      const headerLines = Object.entries(headers)
        .map(([k, v]) => `${k}: ${v}`)
        .join('\r\n');

      const requestStr = `${method} ${parsedUrl.pathname}${parsedUrl.search} HTTP/1.1\r\n${headerLines}\r\n\r\n`;

      socket.write(requestStr);

      const cleanupTimer = setTimeout(() => {
        socket.destroy();
        if (!res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'text/plain' });
          res.end('HTTP connection timeout');
        }
      }, timeout);

      let responseData = '';
      let responseStarted = false;

      socket.on('data', (chunk: Buffer) => {
        responseData += chunk.toString();

        if (!responseStarted) {
          const statusMatch = responseData.match(/^HTTP\/\d\.\d (\d+)/);
          if (statusMatch) {
            responseStarted = true;
            // Parse status line and headers from response
            const headerEnd = responseData.indexOf('\r\n\r\n');
            if (headerEnd !== -1) {
              const headerSection = responseData.substring(0, headerEnd);
              const lines = headerSection.split('\r\n');
              const statusLine = lines[0];
              const statusCode = parseInt(statusLine.split(' ')[1], 10);
              const headers: Record<string, string> = {};

              for (let i = 1; i < lines.length; i++) {
                const line = lines[i];
                const colonIdx = line.indexOf(':');
                if (colonIdx !== -1) {
                  const key = line.slice(0, colonIdx).trim();
                  const value = line.slice(colonIdx + 1).trim();
                  headers[key] = value;
                }
              }

              // Send response headers to client
              res.writeHead(statusCode, headers);
              // Send any buffered data after headers
              if (responseData.length > headerEnd + 4) {
                res.write(responseData.slice(headerEnd + 4));
              }
            }
          }
        } else {
          res.write(chunk);
        }
      });

      socket.on('end', () => {
        clearTimeout(cleanupTimer);
        res.end();
      });

      socket.on('error', (err: Error) => {
        clearTimeout(cleanupTimer);
        if (!res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'text/plain' });
          res.end(`Connection error: ${err.message}`);
        }
      });

      // Track if we've received the request body end event
      let requestEnded = false;

      // Forward request body if present (for POST/PUT requests)
      // For GET requests, there's no body to forward
      let hasBody = false;
      const bodyChunks: Buffer[] = [];

      originalReq.on('data', (chunk: Buffer) => {
        hasBody = true;
        bodyChunks.push(chunk);
      });

      originalReq.on('end', () => {
        requestEnded = true;
        if (hasBody && bodyChunks.length > 0) {
          const body = Buffer.concat(bodyChunks);
          socket.write(body);
        }
        // Defer socket.end() to next tick to ensure response handlers are set up
        process.nextTick(() => {
          socket.end();
        });
      });

      originalReq.on('error', (err: Error) => {
        console.error(`Proxy request error: ${err.message}`);
        socket.destroy();
      });

    } catch (error) {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'text/plain' });
        res.end(`Connection error: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  async close(): Promise<void> {
    return new Promise((resolve) => {
      if (this.server) {
        for (const socket of this.activeSockets) {
          socket.destroy();
        }
        this.activeSockets.clear();

        this.server.close(() => resolve());
        this.server = null;
      } else {
        resolve();
      }
    });
  }
}

export async function startDnsProxy(options: DnsProxyOptions): Promise<DnsProxyServer> {
  const proxy = new DnsValidatingProxy(options);

  await new Promise<void>((resolve, reject) => {
    proxy.listen(0, '127.0.0.1')
      .then(() => resolve())
      .catch(reject);
  });

  return {
    get server() {
      return (proxy as any).server as http.Server;
    },
    get port() {
      return proxy.getPort();
    },
    close: () => proxy.close()
  };
}