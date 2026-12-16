import { CrawlerService } from './src/services/CrawlerService.js';

(async () => {
  const crawler = new CrawlerService();
  await crawler.initialize();
  const result = await crawler.crawl('file:///D:/AI%20Growth%20OS%20project/test-crawl.html');
  console.log('SUCCESS:' + result.success + ':TITLE:' + result.title + ':CT:' + result.content.length + ':ERROR:' + (result.error || 'none'));
  await crawler.close();
})();