import assert from 'node:assert/strict';
import * as http from 'node:http';
import { CrawlerService } from './CrawlerService';

async function withServer(
  handler: (request: http.IncomingMessage, response: http.ServerResponse) => void,
  run: (url: string) => Promise<void>
): Promise<void> {
  const server = http.createServer(handler);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind to a TCP port');
  try {
    await run(`http://127.0.0.1:${address.port}/`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

async function run(): Promise<void> {
  const limit = 1024;

  await withServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html', 'Content-Length': String(limit + 1) });
    response.end('x'.repeat(limit + 1));
  }, async url => {
    const crawler = new CrawlerService({ allowLocalHost: true, maxResponseSize: limit });
    try {
      const result = await crawler.crawl(url);
      assert.equal(result.success, false, 'declared oversized response must be rejected');
      assert.match(result.error || '', /Content-Length|configured 1024-byte limit/i);
      assert.equal(result.content, '');
    } finally {
      await crawler.close();
    }
  });

  await withServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html', 'Transfer-Encoding': 'chunked' });
    response.write('x'.repeat(700));
    response.write('y'.repeat(400));
    response.end();
  }, async url => {
    const crawler = new CrawlerService({ allowLocalHost: true, maxResponseSize: limit });
    try {
      const result = await crawler.crawl(url);
      assert.equal(result.success, false, 'chunked response exceeding the limit must be stopped while streaming');
      assert.match(result.error || '', /exceeds configured 1024-byte limit while streaming/i);
      assert.equal(result.content, '');
    } finally {
      await crawler.close();
    }
  });

  await withServer((_request, response) => {
    const html = '<html><head><title>Bounded page</title></head><body><h1>Safe content</h1></body></html>';
    response.writeHead(200, { 'Content-Type': 'text/html', 'Content-Length': String(Buffer.byteLength(html)) });
    response.end(html);
  }, async url => {
    const crawler = new CrawlerService({ allowLocalHost: true, maxResponseSize: limit });
    try {
      const result = await crawler.crawl(url);
      assert.equal(result.success, true, 'response within the byte limit should still crawl');
      assert.equal(result.title, 'Bounded page');
      assert.match(result.textContent, /Safe content/);
    } finally {
      await crawler.close();
    }
  });

  const policyCrawler = new CrawlerService();
  assert.equal(await policyCrawler.validateAndResolveUrl('http://user:pass@example.com/'), null,
    'embedded credentials must be rejected before DNS or network access');
  assert.equal(await policyCrawler.validateAndResolveUrl('http://example.com:8080/'), null,
    'nonstandard public ports must be rejected before DNS or network access');
  await policyCrawler.close();

  await withServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html', 'Content-Encoding': 'gzip' });
    response.end('not actually compressed');
  }, async url => {
    const crawler = new CrawlerService({ allowLocalHost: true, maxResponseSize: limit });
    try {
      const result = await crawler.crawl(url);
      assert.equal(result.success, false, 'compressed responses must fail closed');
      assert.match(result.error || '', /Compressed HTTP responses are not accepted/);
    } finally {
      await crawler.close();
    }
  });

  let requestCount = 0;
  await withServer((_request, response) => {
    requestCount += 1;
    const html = '<html><head><title>Bounded batch</title></head><body>ok</body></html>';
    response.writeHead(200, { 'Content-Type': 'text/html', 'Content-Length': String(Buffer.byteLength(html)) });
    response.end(html);
  }, async url => {
    const crawler = new CrawlerService({ allowLocalHost: true, maxPages: 2, maxResponseSize: limit });
    try {
      const results = await crawler.crawlMultiple([url, url, url], { batchSize: -5, delay: -10 });
      assert.equal(results.length, 2, 'batch processing must honor the configured page cap');
      assert.equal(requestCount, 2, 'invalid negative batch sizes must not create an infinite loop');
    } finally {
      await crawler.close();
    }
  });



  // Adversarial DNS tests replace the resolver at the module boundary.
  // The crawler must reject unsafe DNS answers before opening a socket.
  async function withDnsResolver(
    resolve4: (hostname: string, call: number) => string[] | Promise<string[]>,
    runWithCallCount: (getCallCount: () => number) => Promise<void>,
    resolve6: (hostname: string) => string[] | Promise<string[]> = async () => []
  ): Promise<void> {
    const dnsPromises = require('dns/promises') as any;
    const originalResolve4 = dnsPromises.resolve4;
    const originalResolve6 = dnsPromises.resolve6;
    let calls = 0;
    dnsPromises.resolve4 = async (hostname: string) => resolve4(hostname, ++calls);
    dnsPromises.resolve6 = async (hostname: string) => resolve6(hostname);
    try {
      await runWithCallCount(() => calls);
    } finally {
      dnsPromises.resolve4 = originalResolve4;
      dnsPromises.resolve6 = originalResolve6;
    }
  }

  await withDnsResolver((_hostname, call) => call <= 2 ? ['8.8.8.8'] : ['127.0.0.1'], async getCallCount => {
    const crawler = new CrawlerService({ allowLocalHost: false });
    try {
      const result = await crawler.crawl('http://rebind.example.test/');
      assert.equal(result.success, false, 'a private address returned after a public pin must be blocked');
      assert.match(result.error || '', /private IP detected/i);
      assert.equal(getCallCount(), 3, 'test must reach the transport-time DNS resolution');
    } finally {
      await crawler.close();
    }
  });

  await withDnsResolver((_hostname, call) => call === 1 ? ['8.8.8.8'] : ['1.1.1.1'], async getCallCount => {
    const crawler = new CrawlerService({ allowLocalHost: false });
    try {
      const result = await crawler.crawl('http://changed-pin.example.test/');
      assert.equal(result.success, false, 'a hostname changing its pinned public IP must be blocked');
      assert.match(result.error || '', /blocked destination/i);
      assert.equal(getCallCount(), 2, 'the changed answer must be rejected during the second validation');
    } finally {
      await crawler.close();
    }
  });

  await withDnsResolver(() => ['8.8.8.8', '127.0.0.1'], async getCallCount => {
    const crawler = new CrawlerService({ allowLocalHost: false });
    try {
      const result = await crawler.crawl('http://mixed-answer.example.test/');
      assert.equal(result.success, false, 'a mixed public/private DNS answer must be rejected in full');
      assert.equal(getCallCount(), 1);
    } finally {
      await crawler.close();
    }
  });

  await withDnsResolver(
    () => ['8.8.8.8'],
    async getCallCount => {
      const crawler = new CrawlerService({ allowLocalHost: false });
      try {
        const result = await crawler.crawl('http://mixed-ipv6-answer.example.test/');
        assert.equal(result.success, false, 'an AAAA private answer alongside a public A answer must be rejected');
        assert.equal(getCallCount(), 1);
      } finally {
        await crawler.close();
      }
    },
    async () => ['::1']
  );

  await withDnsResolver(async () => {
    throw new Error('simulated DNS resolver failure');
  }, async getCallCount => {
    const crawler = new CrawlerService({ allowLocalHost: false });
    try {
      await assert.rejects(
        crawler.crawl('http://dns-failure.example.test/'),
        /simulated DNS resolver failure|No DNS addresses found/i,
        'DNS resolution failure must reject before any HTTP connection is attempted'
      );
      assert.equal(getCallCount(), 1);
    } finally {
      await crawler.close();
    }
  });

  let redirectTargetHits = 0;
  await withServer((request, response) => {
    if (request.url === '/target') {
      redirectTargetHits += 1;
      response.writeHead(200, { 'Content-Type': 'text/html' });
      response.end('<html><title>Target</title></html>');
      return;
    }
    const status = Number(new URL(request.url || '/', 'http://localhost').searchParams.get('status') || 302);
    response.writeHead(status, { Location: 'http://127.0.0.1/target' });
    response.end();
  }, async baseUrl => {
    const crawler = new CrawlerService({ allowLocalHost: true, maxResponseSize: limit });
    try {
      for (const status of [301, 302, 303, 307, 308]) {
        const result = await crawler.crawl(`${baseUrl}?status=${status}`);
        assert.equal(result.success, false, `HTTP ${status} must not be followed`);
        assert.match(result.error || '', new RegExp(`HTTP ${status}`));
      }
      assert.equal(redirectTargetHits, 0, 'the redirect destination must never receive a request');
    } finally {
      await crawler.close();
    }
  });

  console.log('Crawler streaming and adversarial DNS/redirect tests passed');
}

void run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
