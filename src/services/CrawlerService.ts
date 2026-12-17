import * as cheerio from 'cheerio';
import * as http from 'http';
import * as https from 'https';
import { URL } from 'url';
import { isPrivateIp, resolveAllAddresses } from './DnsProxy';

export interface CrawlResult {
  url: string;
  title: string;
  content: string;
  textContent: string;
  metadata: {
    description?: string;
    headings: string[];
    linksFound: number;
    imagesFound: number;
    crawlTime: number;
    error?: string;
  };
  success: boolean;
  error?: string;
}

export interface CrawlerConfig {
  maxPages: number;
  maxDepth: number;
  timeout: number;
  waitForSelector?: string;
  userAgent: string;
  useFetchFallback: boolean;
  allowLocalHost: boolean;
  maxResponseSize?: number;
}

export interface CrawlConfig {
  maxPages?: number;
  maxDepth?: number;
  timeout?: number;
  waitForSelector?: string;
  userAgent?: string;
  batchSize?: number;
  delay?: number;
  allowLocalHost?: boolean;
  maxResponseSize?: number;
}

/**
 * Performs DNS validation and returns validated addresses.
 * Checks for private IPs and validates against pinned IP for DNS rebinding protection.
 */
async function validateDnsResolution(
  hostname: string,
  allowLocalHost: boolean,
  pinnedIpMap: Map<string, string>,
  originalUrl?: string
): Promise<string[] | null> {
  // Handle special hostnames that don't resolve via DNS but refer to localhost
  const specialLocalhostHostnames = ['localhost', 'localhost.localdomain', 'ip6-localhost', 'ip6-loopback'];

  if (specialLocalhostHostnames.includes(hostname)) {
    if (!allowLocalHost) {
      return null;
    }
    pinnedIpMap.set(hostname, '127.0.0.1');
    return ['127.0.0.1'];
  }

  const addresses = await resolveAllAddresses(hostname);

  if (addresses.length === 0) {
    // If DNS resolution fails and we have allowLocalHost mode,
    // return null - we can't proceed without valid DNS resolution
    return null;
  }

  // Check for private IPs
  for (const addr of addresses) {
    if (isPrivateIp(addr)) {
      if (!allowLocalHost) {
        return null;
      }
    }
  }

  // Check pinned IP for DNS rebinding detection
  const pinnedIp = pinnedIpMap.get(hostname);
  if (pinnedIp && !addresses.includes(pinnedIp)) {
    // DNS rebinding attack detected - IP changed from previously pinned value
    return null;
  }

  // Pin the first address for subsequent validations
  if (!pinnedIpMap.has(hostname)) {
    pinnedIpMap.set(hostname, addresses[0]);
  }

  return addresses;
}

/** DNS-validated HTTP request that enforces a byte limit while streaming. */
async function dnsValidatedHttp<T>(
  url: string,
  options: {
    allowLocalHost: boolean;
    timeout: number;
    userAgent: string;
    method?: 'GET' | 'HEAD';
    pinnedIpMap: Map<string, string>;
    maxResponseSize: number;
  }
): Promise<{ status: number; headers: Record<string, string>; body: string; finalUrl: string }> {
  const urlObj = new URL(url);
  if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS URLs are supported');
  }
  if (urlObj.username || urlObj.password) throw new Error('URLs containing embedded credentials are not allowed');
  if (!options.allowLocalHost && urlObj.port && !['80', '443'].includes(urlObj.port)) {
    throw new Error('Only standard HTTP and HTTPS ports are allowed');
  }

  const hostname = urlObj.hostname.replace(/^\\[|\\]$/g, '');
  const addresses = await resolveAllAddresses(hostname);
  if (addresses.length === 0) throw new Error('DNS resolution returned no addresses');

  for (const address of addresses) {
    if (isPrivateIp(address) && !options.allowLocalHost) {
      throw new Error('DNS-rebinding protection: private IP detected');
    }
  }

  const pinnedIp = options.pinnedIpMap.get(hostname);
  if (pinnedIp && !addresses.includes(pinnedIp)) {
    throw new Error('DNS-rebinding protection: resolved IP changed from pinned value');
  }

  const connectIp = pinnedIp || addresses[0];
  options.pinnedIpMap.set(hostname, connectIp);
  const family = connectIp.includes(':') ? 6 : 4;
  const transport = urlObj.protocol === 'https:' ? https : http;
  const maxBytes = Math.max(1, Math.floor(options.maxResponseSize));

  return new Promise((resolve, reject) => {
    let settled = false;
    let deadline: NodeJS.Timeout | undefined;
    const finishError = (error: Error, request?: http.ClientRequest) => {
      if (settled) return;
      settled = true;
      if (deadline) clearTimeout(deadline);
      request?.destroy();
      reject(error);
    };

    const request = transport.request(urlObj, {
      method: options.method || 'GET',
      headers: {
        Host: urlObj.host,
        'User-Agent': options.userAgent,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Encoding': 'identity',
        Connection: 'close'
      },
      // Connect to the already-validated, pinned address. TLS still uses the
      // URL hostname for SNI and certificate validation.
      family,
      lookup: ((_host: string, lookupOptions: any, callback: any) => {
        // Support both Node lookup callback overloads. A fixed family is set
        // above, but handle all:true defensively for newer Node runtimes.
        if (typeof lookupOptions === 'function') callback = lookupOptions;
        if (lookupOptions && typeof lookupOptions === 'object' && lookupOptions.all === true) {
          callback(null, [{ address: connectIp, family }]);
        } else {
          callback(null, connectIp, family);
        }
      }) as any,
      timeout: options.timeout,
      agent: false
    }, response => {
      const headers: Record<string, string> = {};
      for (const [key, value] of Object.entries(response.headers)) {
        if (value !== undefined) headers[key.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
      }

      const encoding = (headers['content-encoding'] || 'identity').toLowerCase();
      if (encoding !== 'identity') {
        finishError(new Error('Compressed HTTP responses are not accepted by the bounded crawler'), request);
        return;
      }

      const rawLength = headers['content-length'];
      if (rawLength !== undefined) {
        const declaredLength = Number(rawLength);
        if (!Number.isSafeInteger(declaredLength) || declaredLength < 0) {
          finishError(new Error('Invalid Content-Length header'), request);
          return;
        }
        if (declaredLength > maxBytes) {
          finishError(new Error(`Response exceeds configured ${maxBytes}-byte limit (Content-Length)`), request);
          return;
        }
      }

      const chunks: Buffer[] = [];
      let receivedBytes = 0;

      response.on('data', (chunk: Buffer | string) => {
        if (settled) return;
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        receivedBytes += buffer.byteLength;
        if (receivedBytes > maxBytes) {
          finishError(new Error(`Response exceeds configured ${maxBytes}-byte limit while streaming`), request);
          return;
        }
        chunks.push(buffer);
      });

      response.on('aborted', () => finishError(new Error('HTTP response was aborted before completion'), request));
      response.on('error', (error: Error) => finishError(error, request));
      response.on('end', () => {
        if (settled) return;
        settled = true;
        if (deadline) clearTimeout(deadline);
        resolve({
          status: response.statusCode || 0,
          headers,
          body: Buffer.concat(chunks, receivedBytes).toString('utf8'),
          finalUrl: url
        });
      });
    });

    deadline = setTimeout(() => finishError(new Error('Request exceeded the total time limit'), request), options.timeout);
    request.on('timeout', () => finishError(new Error('Request idle timeout'), request));
    request.on('error', (error: Error) => finishError(error));
    request.end();
  });
}

export class CrawlerService {
  private config: CrawlerConfig;

  // Session-scoped DNS pin map for DNS rebinding protection
  private pinnedIpMap: Map<string, string>;

  constructor(config: Partial<CrawlerConfig> = {}) {
    this.config = {
      maxPages: config.maxPages || 50,
      maxDepth: config.maxDepth || 3,
      timeout: config.timeout || 30000,
      userAgent: config.userAgent || 'AI-Growth-OS/1.0 (Research Crawler)',
      useFetchFallback: config.useFetchFallback ?? false,
      allowLocalHost: config.allowLocalHost ?? false,
      ...config,
      maxResponseSize: Math.max(1024, Math.min(config.maxResponseSize || 2 * 1024 * 1024, 10 * 1024 * 1024))
    };
    this.pinnedIpMap = new Map<string, string>();
  }

  /**
   * Validate the URL and resolve/pin its destination before any network request.
   * Credentials and nonstandard public ports are rejected to prevent credential
   * leakage and turning the crawler into a general-purpose port scanner.
   */
  async validateAndResolveUrl(url: string, baseUrl?: string): Promise<string | null> {
    let absoluteUrl: string;
    try {
      absoluteUrl = baseUrl ? new URL(url, baseUrl).toString() : new URL(url).toString();
    } catch {
      return null;
    }

    let parsed: URL;
    try {
      parsed = new URL(absoluteUrl);
    } catch {
      return null;
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (!this.config.allowLocalHost && parsed.port && !['80', '443'].includes(parsed.port)) return null;

    const addresses = await validateDnsResolution(parsed.hostname, this.config.allowLocalHost, this.pinnedIpMap);
    return addresses === null ? null : absoluteUrl;
  }

  async crawl(url: string, options: CrawlConfig = {}): Promise<CrawlResult> {
    const validatedUrl = await this.validateAndResolveUrl(url);
    if (!validatedUrl) {
      return {
        url,
        title: '',
        content: '',
        textContent: '',
        metadata: {
          error: 'URL validation failed - blocked destination',
          crawlTime: 0,
          headings: [],
          linksFound: 0,
          imagesFound: 0
        },
        success: false,
        error: 'URL validation failed - blocked destination'
      };
    }

    // All untrusted pages use the byte-bounded streaming HTTP(S) transport.
    // Browser rendering is intentionally not available until its network layer
    // can enforce the same response-body cap before buffering.
    return this.crawlWithFetch(validatedUrl, options);
  }

  private resolveUrl(href: string, baseUrl: string): string {
    if (!baseUrl) return href;

    try {
      if (href.startsWith('http://') || href.startsWith('https://')) {
        return href;
      }
      if (href.startsWith('//')) {
        return `https:${href}`;
      }
      if (href.startsWith('/')) {
        const url = new URL(baseUrl);
        return `${url.origin}${href}`;
      }
      return new URL(href, baseUrl).toString();
    } catch {
      return href;
    }
  }

  private async crawlWithFetch(url: string, options: CrawlConfig = {}): Promise<CrawlResult> {
    const startTime = Date.now();
    const requestedTimeout = options.timeout || this.config.timeout || 30000;
    const timeout = Math.max(1000, Math.min(requestedTimeout, 120000));
    const configuredLimit = this.config.maxResponseSize || 2 * 1024 * 1024;
    const requestedLimit = options.maxResponseSize || configuredLimit;
    const maxResponseSize = Math.max(1024, Math.min(configuredLimit, requestedLimit, 10 * 1024 * 1024));

    try {
      // Perform DNS validation at fetch time
      const validatedUrl = await this.validateAndResolveUrl(url);
      if (!validatedUrl) {
        throw new Error('URL validation failed - blocked destination');
      }

      const response = await dnsValidatedHttp(validatedUrl, {
        allowLocalHost: this.config.allowLocalHost,
        timeout,
        userAgent: this.config.userAgent,
        method: 'GET',
        pinnedIpMap: this.pinnedIpMap,
        maxResponseSize
      });

      if (response.status < 200 || response.status >= 300) {
        throw new Error(`HTTP ${response.status}: ${JSON.stringify(response.headers)}`);
      }

      // Defense in depth: transport already enforces the byte cap before buffering.
      const contentLength = response.headers['content-length'] ? parseInt(response.headers['content-length'], 10) : 0;
      if (contentLength > maxResponseSize) {
        return {
          url,
          title: '',
          content: '',
          textContent: '',
          metadata: { error: 'Response exceeds 2MB size limit', crawlTime: Date.now() - startTime, headings: [], linksFound: 0, imagesFound: 0 },
          success: false,
          error: 'Response exceeds 2MB size limit'
        };
      }

      let html = response.body;

      if (html.length > maxResponseSize) {
        return {
          url,
          title: '',
          content: '',
          textContent: '',
          metadata: { error: 'Response content exceeds 2MB size limit', crawlTime: Date.now() - startTime, headings: [], linksFound: 0, imagesFound: 0 },
          success: false,
          error: 'Response content exceeds 2MB size limit'
        };
      }

      // The transport does not follow redirects; finalUrl is the original validated URL.
      const fetchUrl = response.finalUrl;

      const $ = cheerio.load(html);

      $('script, style, nav, header, footer, iframe, ads, .advertisement, .ad').remove();

      const title = $('title').text() || $('h1').first().text() || '';
      const metaDescription = $('meta[name="description"]').attr('content') || '';
      const headings: string[] = [];
      $('h1, h2, h3').each((_, element) => { headings.push($(element).text() || ''); });

      const rawLinks: string[] = [];
      $('a[href]').each((_, element) => {
        const href = $(element).attr('href');
        if (href) {
          const absoluteUrl = this.resolveUrl(href, fetchUrl);
          rawLinks.push(absoluteUrl);
        }
      });

      const rawImages: string[] = [];
      $('img[src]').each((_, element) => {
        const src = $(element).attr('src');
        if (src) {
          const absoluteUrl = this.resolveUrl(src, fetchUrl);
          rawImages.push(absoluteUrl);
        }
      });

      const links: string[] = [];
      for (const absoluteUrl of rawLinks) {
        const validated = await this.validateAndResolveUrl(absoluteUrl);
        if (validated && !absoluteUrl.startsWith('data:') && !absoluteUrl.startsWith('#')) {
          links.push(absoluteUrl);
        }
      }

      const images: string[] = [];
      for (const absoluteUrl of rawImages) {
        const validated = await this.validateAndResolveUrl(absoluteUrl);
        if (validated && absoluteUrl.startsWith('http') && !absoluteUrl.startsWith('data:')) {
          images.push(absoluteUrl);
        }
      }

      const textContent = $.text().replace(/\s+/g, ' ').trim();

      const result: CrawlResult = {
        url: fetchUrl,
        title,
        content: html,
        textContent,
        metadata: {
          description: metaDescription,
          headings,
          linksFound: links.length,
          imagesFound: images.length,
          crawlTime: Date.now() - startTime
        },
        success: true
      };

      return result;

    } catch (error) {
      const err = error instanceof Error ? error.message : String(error);
      return {
        url,
        title: '',
        content: '',
        textContent: '',
        metadata: { error: err, crawlTime: Date.now() - startTime, headings: [], linksFound: 0, imagesFound: 0 },
        success: false,
        error: err
      };
    }
  }

  async crawlMultiple(urls: string[], options: CrawlConfig = {}): Promise<CrawlResult[]> {
    const results: CrawlResult[] = [];
    const configuredMaxPages = this.config.maxPages || 50;
    const maxPages = Math.max(1, Math.min(configuredMaxPages, 100));
    const boundedUrls = urls.slice(0, maxPages);
    const batchSize = Math.max(1, Math.min(Math.floor(options.batchSize || 5), 5));
    const delay = Math.max(0, Math.min(Math.floor(options.delay ?? 1000), 5000));

    for (let i = 0; i < boundedUrls.length; i += batchSize) {
      const batch = boundedUrls.slice(i, i + batchSize);
      const batchResults = await Promise.allSettled(
        batch.map(url => this.crawl(url, options))
      );

      for (const result of batchResults) {
        if (result.status === 'fulfilled') {
          results.push(result.value);
        }
      }

      if (i + batchSize < boundedUrls.length) {
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }

    return results;
  }

  async close(): Promise<void> {
    // The bounded HTTP crawler owns and closes each request before returning.
  }
}