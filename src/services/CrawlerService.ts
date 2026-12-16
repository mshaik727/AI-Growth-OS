import * as cheerio from 'cheerio';
import { getDatabase } from '../db';
import * as dns from 'dns';
import * as http from 'http';
import * as https from 'https';
import { URL } from 'url';
import { startDnsProxy, DnsProxyServer, isPrivateIp, resolveAllAddresses } from './DnsProxy';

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
      lookup: ((_host: string, _lookupOptions: unknown, callback: (error: NodeJS.ErrnoException | null, address: string, family: number) => void) => {
        callback(null, connectIp, family);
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
  private browser: any;
  private config: CrawlerConfig;

  // Session-scoped DNS pin map for DNS rebinding protection
  private pinnedIpMap: Map<string, string>;

  // DNS-validating proxy for Playwright connection-time DNS enforcement
  private dnsProxy?: DnsProxyServer;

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

  async initialize(): Promise<void> {
    const playwright = require('playwright');
    this.browser = await playwright.chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
  }

  /**
   * Starts the DNS-validating proxy for connection-time DNS enforcement in Playwright.
   * This must be called before crawlWithPlaywright when DNS-rebinding protection is needed.
   */
  async startDnsValidProxy(): Promise<void> {
    if (!this.dnsProxy) {
      this.dnsProxy = await startDnsProxy({
        allowLocalHost: this.config.allowLocalHost,
        timeout: this.config.timeout,
        pinnedIpMap: this.pinnedIpMap,
        maxResponseSize
      });
    }
  }

  /**
   * Gets the proxy address for Playwright configuration
   */
  getProxyAddress(): string | undefined {
    return this.dnsProxy ? `http://127.0.0.1:${this.dnsProxy.port}` : undefined;
  }

  /**
   * Validates URL and performs DNS resolution with pinning for DNS-rebinding protection.
   * Returns null if URL is blocked, or the absolute URL if allowed.
   * This must be called BEFORE any network connection is made.
   */
  async validateAndResolveUrl(url: string, baseUrl?: string): Promise<string | null> {
    let absoluteUrl: string;

    try {
      if (baseUrl) {
        absoluteUrl = new URL(url, baseUrl).toString();
      } else {
        absoluteUrl = new URL(url).toString();
      }
    } catch {
      return null;
    }

    // Only allow HTTP/HTTPS schemes
    if (!absoluteUrl.startsWith('http://') && !absoluteUrl.startsWith('https://')) {
      return null;
    }

    const urlObj = new URL(absoluteUrl);
    const hostname = urlObj.hostname;

    // Validate hostname/IPs with DNS resolution at validation time
    const addresses = await validateDnsResolution(hostname, this.config.allowLocalHost, this.pinnedIpMap);

    if (addresses === null) {
      return null;
    }

    return absoluteUrl;
  }

  /**
   * Validates redirect destination URL and re-validates DNS to prevent rebinding attacks
   */
  private async validateRedirectDestination(responseUrl: string, originalUrl: string): Promise<boolean> {
    if (responseUrl === originalUrl) {
      return true;
    }

    if (!responseUrl.startsWith('http://') && !responseUrl.startsWith('https://')) {
      return false;
    }

    const validated = await this.validateAndResolveUrl(responseUrl);
    return validated !== null;
  }

  async crawl(url: string, options: CrawlConfig = {}): Promise<CrawlResult> {
    // The default research crawler intentionally uses the bounded streaming HTTP
    // transport. Playwright's HTTPS CONNECT tunnel cannot inspect encrypted
    // response bytes before Chromium buffers them, so it is not used for untrusted pages.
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

    return this.crawlWithFetch(validatedUrl, options);
  }

  private async crawlWithPlaywright(url: string, options: CrawlConfig = {}): Promise<CrawlResult> {
    const startTime = Date.now();

    // Start the DNS-validating proxy for connection-time DNS enforcement
    await this.startDnsValidProxy();

    // Configure browser context with proxy for DNS-rebinding protection
    const proxyAddress = this.getProxyAddress();
    const contextOptions: any = {
      userAgent: this.config.userAgent,
      viewport: { width: 1920, height: 1080 },
      proxy: proxyAddress ? { server: proxyAddress } : undefined
    };

    const context = await this.browser.newContext(contextOptions);

    let page: any;
    try {
      page = await context.newPage();
      await page.setDefaultTimeout(options.timeout || this.config.timeout);

      await page.on('popup', (popup: any) => popup.close());

      await page.route('**/*.{js,css,png,jpg,jpeg,gif,svg,ico,woff,woff2,ttf,map}', (route: any) => route.abort());

      await page.route('**', async (route: any) => {
        const requestUrl = route.request().url();

        const validated = await this.validateAndResolveUrl(requestUrl);
        if (!validated) {
          await route.abort();
          return;
        }

        await route.continue();
      });

      await page.goto(url, { waitUntil: 'domcontentloaded' });

      const finalUrl = page.url();
      if (finalUrl !== url) {
        const redirectValidated = await this.validateRedirectDestination(finalUrl, url);
        if (!redirectValidated) {
          return {
            url,
            title: '',
            content: '',
            textContent: '',
            metadata: {
              error: 'Redirect to blocked destination',
              crawlTime: Date.now() - startTime,
              headings: [],
              linksFound: 0,
              imagesFound: 0
            },
            success: false,
            error: 'Redirect to blocked destination'
          };
        }
      }

      if (options.waitForSelector) {
        await page.waitForSelector(options.waitForSelector, { timeout: 5000 }).catch(() => {});
      }

      const pageData = await page.evaluate(() => {
        const title = document.title || '';
        const metaDescription = document.querySelector('meta[name="description"]')?.getAttribute('content') || '';
        const headings: string[] = [];
        document.querySelectorAll('h1, h2, h3').forEach((h: any) => { headings.push(h.innerText || ''); });
        const links: string[] = [];
        document.querySelectorAll('a[href]').forEach((a: any) => {
          const href = a.getAttribute('href');
          if (href && href.startsWith('http')) {
            links.push(href);
          }
        });
        const images: string[] = [];
        document.querySelectorAll('img[src]').forEach((img: any) => {
          images.push(img.getAttribute('src') || '');
        });

        return { title, metaDescription, headings, links, images };
      });

      const content = await page.content();

      const contentSize = content.length;
      if (contentSize > 2 * 1024 * 1024) {
        return {
          url,
          title: '',
          content: '',
          textContent: '',
          metadata: {
            error: 'Response content exceeds 2MB size limit',
            crawlTime: Date.now() - startTime,
            headings: [],
            linksFound: 0,
            imagesFound: 0
          },
          success: false,
          error: 'Response content exceeds 2MB size limit'
        };
      }

      const textContent = await page.evaluate(() => {
        document.querySelectorAll('script, style, nav, header, footer').forEach((el: any) => el.remove());
        return document.body.innerText || '';
      });

      const result: CrawlResult = {
        url,
        title: pageData.title,
        content,
        textContent: textContent.trim(),
        metadata: {
          description: pageData.metaDescription,
          headings: pageData.headings,
          linksFound: pageData.links.length,
          imagesFound: pageData.images.length,
          crawlTime: Date.now() - startTime
        },
        success: true
      };

      await context.close();
      return result;

    } catch (error) {
      const err = error instanceof Error ? error.message : String(error);
      const result: CrawlResult = {
        url,
        title: '',
        content: '',
        textContent: '',
        metadata: { error: err, crawlTime: Date.now() - startTime, headings: [], linksFound: 0, imagesFound: 0 },
        success: false,
        error: err
      };

      if (page) await page.close();
      await context.close();
      return result;
    }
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
    const timeout = options.timeout || this.config.timeout || 30000;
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

      const fetchUrl = response.finalUrl;
      if (!(await this.validateRedirectDestination(fetchUrl, url))) {
        return {
          url,
          title: '',
          content: '',
          textContent: '',
          metadata: { error: 'Redirect to blocked destination', crawlTime: Date.now() - startTime, headings: [], linksFound: 0, imagesFound: 0 },
          success: false,
          error: 'Redirect to blocked destination'
        };
      }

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
    const batchSize = options.batchSize || 5;
    const delay = options.delay || 1000;

    for (let i = 0; i < urls.length; i += batchSize) {
      const batch = urls.slice(i, i + batchSize);
      const batchResults = await Promise.allSettled(
        batch.map(url => this.crawl(url, options))
      );

      for (const result of batchResults) {
        if (result.status === 'fulfilled') {
          results.push(result.value);
        }
      }

      if (i + batchSize < urls.length) {
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }

    return results;
  }

  async close(): Promise<void> {
    if (this.dnsProxy) {
      await this.dnsProxy.close();
      this.dnsProxy = undefined;
    }
    if (this.browser) {
      await this.browser.close();
    }
  }
}