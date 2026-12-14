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

/** DNS-validated HTTP request using raw http/https modules with connection-time enforcement */
async function dnsValidatedHttp<T>(
  url: string,
  options: {
    allowLocalHost: boolean;
    timeout: number;
    userAgent: string;
    method?: 'GET' | 'HEAD';
    pinnedIpMap: Map<string, string>;
  }
): Promise<{ status: number; headers: Record<string, string>; body: string; finalUrl: string }> {
  return new Promise((resolve, reject) => {
    let urlObj: URL;
    try {
      urlObj = new URL(url);
    } catch {
      reject(new Error('Invalid URL'));
      return;
    }

    const hostname = urlObj.hostname;
    const port = urlObj.port || (urlObj.protocol === 'https:' ? 443 : 80);
    const isHttps = urlObj.protocol === 'https:';

    // Perform DNS resolution at connection time
    resolveAllAddresses(hostname)
      .then((addresses) => {
        if (addresses.length === 0) {
          reject(new Error('DNS resolution returned no addresses'));
          return;
        }

        // Check for private IPs
        for (const addr of addresses) {
          if (isPrivateIp(addr)) {
            if (!options.allowLocalHost) {
              reject(new Error('DNS-rebinding protection: private IP detected'));
              return;
            }
          }
        }

        // Check pinned IP for DNS rebinding detection
        const pinnedIp = options.pinnedIpMap.get(hostname);
        if (pinnedIp && !addresses.includes(pinnedIp)) {
          reject(new Error('DNS-rebinding protection: resolved IP changed from pinned value'));
          return;
        }

        // Pin the first address
        options.pinnedIpMap.set(hostname, addresses[0]);

        // Create socket and connect
        const portNumber = typeof port === 'string' ? parseInt(port, 10) : port;

        // Use the pinned IP address directly for connection
        const connectHost = addresses[0];

        const socket = isHttps
          ? (require('tls') as typeof import('tls')).connect({
              host: connectHost,
              port: portNumber as any,
              servername: hostname,  // Send original hostname for SNI
              rejectUnauthorized: true
            })
          : (http as any).connect(portNumber, { host: connectHost });

        let responseData = '';
        let responseStarted = false;

        socket.on('error', (err: Error) => {
          reject(err);
        });

        const cleanupAndReject = (err: Error) => {
          socket.destroy();
          reject(err);
        };

        const timeout = setTimeout(() => cleanupAndReject(new Error('Request timeout')), options.timeout);

        socket.once('timeout', () => cleanupAndReject(new Error('Socket timeout')));

        socket.on('secureConnect', () => {
          sendRequest();
        });

        socket.on('connect', () => {
          if (!isHttps) {
            sendRequest();
          }
        });

        function sendRequest() {
          const requestHeaders: Record<string, string> = {
            Host: hostname,
            'User-Agent': options.userAgent,
            Accept: 'text/html,application/xhtml+xml'
          };

          if (!options.method || options.method === 'GET') {
            requestHeaders['Connection'] = 'close';
          }

          const headerLines = Object.entries(requestHeaders)
            .map(([k, v]) => `${k}: ${v}`)
            .join('\r\n');

          const requestStr = `${options.method || 'GET'} ${urlObj.pathname}${urlObj.search} HTTP/1.1\r\n${headerLines}\r\n\r\n`;

          socket.write(requestStr);
        }

        socket.on('data', (chunk: Buffer) => {
          responseData += chunk.toString();

          if (!responseStarted) {
            // Try to parse status line
            const statusMatch = responseData.match(/^HTTP\/\d\.\d (\d+)/);
            if (statusMatch) {
              responseStarted = true;
            }
          }
        });

        socket.on('end', () => {
          clearTimeout(timeout);
          parseResponse();
        });

        socket.on('close', () => {
          clearTimeout(timeout);
        });

        function parseResponse() {
          try {
            const headerEnd = responseData.indexOf('\r\n\r\n');
            if (headerEnd === -1) {
              reject(new Error('Invalid HTTP response: no header/body separator'));
              return;
            }

            const headerSection = responseData.substring(0, headerEnd);
            const body = responseData.substring(headerEnd + 4);

            const statusLine = headerSection.split('\r\n')[0];
            const statusMatch = statusLine.match(/^HTTP\/\d\.\d (\d+)/);
            const status = statusMatch ? parseInt(statusMatch[1], 10) : 0;

            const headers: Record<string, string> = {};
            headerSection.split('\r\n').slice(1).forEach(line => {
              const colonIdx = line.indexOf(': ');
              if (colonIdx > 0) {
                const key = line.substring(0, colonIdx).toLowerCase();
                const value = line.substring(colonIdx + 2);
                headers[key] = value;
              }
            });

            resolve({
              status,
              headers,
              body,
              finalUrl: url
            });
          } catch (e) {
            reject(e instanceof Error ? e : new Error(String(e)));
          }
        }
      })
      .catch(reject);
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
      maxResponseSize: config.maxResponseSize || 2 * 1024 * 1024,
      ...config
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
        pinnedIpMap: this.pinnedIpMap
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
    if (!this.browser) {
      await this.initialize();
    }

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

    if (this.browser) {
      return this.crawlWithPlaywright(validatedUrl, options);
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
    const maxResponseSize = options.maxResponseSize || this.config.maxResponseSize || 2 * 1024 * 1024;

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
        pinnedIpMap: this.pinnedIpMap
      });

      if (response.status < 200 || response.status >= 300) {
        throw new Error(`HTTP ${response.status}: ${JSON.stringify(response.headers)}`);
      }

      // Response size limit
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