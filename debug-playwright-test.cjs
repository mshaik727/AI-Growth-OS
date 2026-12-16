// Debug script for Playwright crawler test
const { CrawlerService } = require('./dist/services/CrawlerService.js');
const fs = require('fs');
const path = require('path');
const http = require('http');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = http.createServer();
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address) { reject(new Error('Server address is null')); return; }
      const port = typeof address === 'object' ? address.port : 0;
      server.close(() => resolve(port));
    });
    server.on('error', (err) => reject(err));
  });
}

async function main() {
  // Create real crawler instance with allowLocalHost for test server
  const realCrawler = new CrawlerService({ timeout: 15000, allowLocalHost: true });

  // Read test HTML content
  const testHtmlPath = path.join(process.cwd(), 'test-crawl.html');
  const testHtml = fs.readFileSync(testHtmlPath, 'utf-8');

  console.log('Test HTML content:');
  console.log(testHtml.substring(0, 200));

  // Start a local HTTP server bound to 127.0.0.1 only for security
  const serverPort = await getFreePort();
  const serverAddress = '127.0.0.1:' + serverPort;

  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(testHtml);
  });

  await new Promise((resolve, reject) => {
    server.once('listening', () => resolve());
    server.once('error', (err) => reject(err));
    server.listen(serverPort, '127.0.0.1');
  });

  try {
    console.log('Starting crawler, allowLocalHost:', realCrawler['config'].allowLocalHost);
    await realCrawler.initialize();
    console.log('Browser initialized');
    const result = await realCrawler.crawl('http://' + serverAddress, { timeout: 15000 });
    console.log('Crawl result:');
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error('Error:', error);
  } finally {
    await realCrawler.close();
    await new Promise(resolve => server.close(() => resolve()));
  }
}

main().catch(e => { console.error('Fatal:', e); process.exit(1); });