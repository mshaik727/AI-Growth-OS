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

  console.log('Crawler streaming byte-limit tests passed');
}

void run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
