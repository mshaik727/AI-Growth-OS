import * as cheerio from 'cheerio';

export interface ExtractedContent {
  title: string;
  textContent: string;
  summary?: string;
  links: string[];
  images: string[];
  metadata: {
    description?: string;
    keywords?: string;
    author?: string;
    publishedDate?: string;
    language: string;
    wordCount: number;
  };
}

export class ContentExtractor {
  extract(html: string, url?: string): ExtractedContent {
    const doc = cheerio.load(html);

    const title = doc('title').text() || doc('h1').first().text() || '';
    const description = doc('meta[name="description"]').attr('content') || '';
    const keywords = doc('meta[name="keywords"]').attr('content') || '';
    const author = doc('meta[name="author"]').attr('content') ||
                   doc('meta[property="article:author"]').attr('content') ||
                   doc('meta[name="creator"]').attr('content') || '';
    const publishedDate = doc('meta[property="article:published_time"]').attr('content') ||
                          doc('meta[name="article:published_time"]').attr('content') ||
                          doc('time').first().attr('datetime') || '';

    // Remove unwanted elements from HTML before extracting text
    const htmlCopy = html
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<nav[^>]*>[\s\S]*?<\/nav>/gi, '')
      .replace(/<header[^>]*>[\s\S]*?<\/header>/gi, '')
      .replace(/<footer[^>]*>[\s\S]*?<\/footer>/gi, '')
      .replace(/<iframe[^>]*>[\s\S]*?<\/iframe>/gi, '');

    const cleanDoc = cheerio.load(htmlCopy);
    cleanDoc('script, style, nav, header, footer, iframe, ads, .advertisement, .ad').remove();

    const textContent = cleanDoc.text().replace(/\s+/g, ' ').trim();
    const wordCount = textContent.split(/\s+/).filter((w: string) => w.length > 0).length;

    const links: string[] = [];
    doc('a[href]').each((_, el) => {
      const href = doc(el).attr('href');
      if (href) {
        const absoluteUrl = this.resolveUrl(href, url);
        if (!absoluteUrl.startsWith('data:') && !absoluteUrl.startsWith('#')) {
          links.push(absoluteUrl);
        }
      }
    });

    const images: string[] = [];
    doc('img[src]').each((_, el) => {
      const src = doc(el).attr('src');
      if (src) {
        const absoluteUrl = this.resolveUrl(src, url);
        if (absoluteUrl.startsWith('http')) {
          images.push(absoluteUrl);
        }
      }
    });

    const language = doc('html').attr('lang') || 'en';

    return {
      title: title || 'Untitled',
      textContent,
      summary: this.generateSummary(textContent, title),
      links: [...new Set(links)],
      images: [...new Set(images.filter(img => img.startsWith('http')))],
      metadata: {
        description,
        keywords,
        author,
        publishedDate,
        language,
        wordCount
      }
    };
  }

  private resolveUrl(href: string, baseUrl?: string): string {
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
      const url = new URL(href, baseUrl);
      return url.toString();
    } catch {
      return href;
    }
  }

  private generateSummary(text: string, title: string = ''): string {
    const sentences = text.split(/[.!?]+/).map(s => s.trim()).filter(s => s.length > 0);

    if (sentences.length <= 3) {
      return sentences.slice(0, 3).join('. ') + (sentences.length > 3 ? '.' : '');
    }

    return sentences.slice(0, 3).join('. ') + '.';
  }

  extractKeywords(text: string): string[] {
    const stopWords = new Set([
      'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
      'of', 'with', 'by', 'from', 'as', 'is', 'was', 'are', 'were', 'been',
      'be', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'should',
      'could', 'ought', 'i', 'you', 'he', 'she', 'it', 'we', 'they', 'their',
      'his', 'her', 'its', 'our', 'your', 'my', 'what', 'which', 'who', 'whom'
    ]);

    const words = text.toLowerCase()
      .replace(/[^a-z\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 3 && !stopWords.has(w));

    const wordFreq: Record<string, number> = {};
    for (const word of words) {
      wordFreq[word] = (wordFreq[word] || 0) + 1;
    }

    return Object.entries(wordFreq)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 10)
      .map(([word]) => word);
  }
}