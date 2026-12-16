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

  console.log('Crawler streaming byte-limit tests passed');
}

void run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
