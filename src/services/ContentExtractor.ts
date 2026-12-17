import * as cheerio from 'cheerio';
import type { Element } from 'domhandler';
import { isTag } from 'domhandler';

export interface StructuredDataItem {
  type: string;
  properties: Record<string, unknown>;
  sourceFormat: 'json-ld' | 'microdata';
  extractionErrors?: string[];
}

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
  structuredData: StructuredDataItem[];
}

const MAX_JSON_LD_DEPTH = 20;
const MAX_JSON_LD_NODES = 10_000;
const MAX_MICRODATA_DEPTH = 10;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function mergeStructuredValue(
  existing: unknown,
  incoming: unknown
): { value: unknown; conflicts: boolean } {
  if (JSON.stringify(existing) === JSON.stringify(incoming)) {
    return { value: existing, conflicts: false };
  }

  if (isRecord(existing) && isRecord(incoming)) {
    const merged: Record<string, unknown> = { ...existing };
    let conflicts = false;
    for (const [key, value] of Object.entries(incoming)) {
      if (!(key in merged)) {
        merged[key] = value;
        continue;
      }
      const result = mergeStructuredValue(merged[key], value);
      merged[key] = result.value;
      conflicts ||= result.conflicts;
    }
    return { value: merged, conflicts };
  }

  const values = [
    ...(Array.isArray(existing) ? existing : [existing]),
    ...(Array.isArray(incoming) ? incoming : [incoming]),
  ];
  const unique = values.filter((value, index) =>
    values.findIndex(candidate => JSON.stringify(candidate) === JSON.stringify(value)) === index
  );
  return { value: unique.length === 1 ? unique[0] : unique, conflicts: true };
}

export const CONTENT_EXTRACTOR_VERSION = 'agos-content-extractor/1';

export class ContentExtractor {
  extract(html: string, url?: string): ExtractedContent {
    const doc = cheerio.load(html);
    const title = doc('title').first().text().trim() || doc('h1').first().text().trim() || 'Untitled';
    const description = doc('meta[name="description"]').attr('content') || '';
    const keywords = doc('meta[name="keywords"]').attr('content') || '';
    const author = doc('meta[name="author"]').attr('content') ||
      doc('meta[property="article:author"]').attr('content') ||
      doc('meta[name="creator"]').attr('content') || '';
    const publishedDate = doc('meta[property="article:published_time"]').attr('content') ||
      doc('meta[name="article:published_time"]').attr('content') ||
      doc('time').first().attr('datetime') || '';

    const cleanDoc = cheerio.load(html);
    cleanDoc('script, style, nav, header, footer, iframe, .advertisement, .ad').remove();
    const textContent = cleanDoc('body').text().replace(/\s+/g, ' ').trim();
    const wordCount = textContent ? textContent.split(/\s+/).filter(Boolean).length : 0;

    const links: string[] = [];
    doc('a[href]').each((_, element) => {
      const href = doc(element).attr('href');
      if (!href) return;
      const resolved = this.resolveUrl(href, url);
      if (resolved && !resolved.startsWith('data:') && !resolved.startsWith('#')) links.push(resolved);
    });

    const images: string[] = [];
    doc('img[src]').each((_, element) => {
      const src = doc(element).attr('src');
      if (!src) return;
      const resolved = this.resolveUrl(src, url);
      if (resolved?.startsWith('http://') || resolved?.startsWith('https://')) images.push(resolved);
    });

    return {
      title,
      textContent,
      summary: this.generateSummary(textContent, title),
      links: [...new Set(links)],
      images: [...new Set(images)],
      metadata: {
        description, keywords, author, publishedDate,
        language: doc('html').attr('lang') || 'en',
        wordCount,
      },
      structuredData: this.extractAllStructuredData(doc),
    };
  }

  private extractAllStructuredData($: cheerio.CheerioAPI): StructuredDataItem[] {
    return [...this.extractJsonLd($), ...this.extractMicrodata($)];
  }

  private extractJsonLd($: cheerio.CheerioAPI): StructuredDataItem[] {
    const results: StructuredDataItem[] = [];
    const emittedEntities = new Map<string, StructuredDataItem>();
    $('script[type="application/ld+json"]').each((_, script) => {
      const raw = $(script).html() || '';
      if (!raw.trim()) return;
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw) as unknown;
      } catch (error) {
        results.push({
          type: 'InvalidJSONLD', properties: {}, sourceFormat: 'json-ld',
          extractionErrors: [error instanceof Error ? error.message : 'Invalid JSON-LD'],
        });
        return;
      }

      const visited = new WeakSet<object>();
      let visitedCount = 0;
      const walk = (value: unknown, depth: number): void => {
        if (depth > MAX_JSON_LD_DEPTH || visitedCount >= MAX_JSON_LD_NODES) return;
        if (value === null || typeof value !== 'object') return;
        if (visited.has(value)) return;
        visited.add(value);
        visitedCount += 1;

        if (Array.isArray(value)) {
          for (const entry of value) walk(entry, depth + 1);
          return;
        }

        const entity = value as Record<string, unknown>;
        const rawType = entity['@type'];
        const types = (Array.isArray(rawType) ? rawType : [rawType])
          .filter((type): type is string => typeof type === 'string' && type.length > 0);

        if (types.length > 0) {
          const properties: Record<string, unknown> = {};
          for (const [key, propertyValue] of Object.entries(entity)) {
            if (!key.startsWith('@') && propertyValue !== undefined) properties[key] = propertyValue;
          }
          for (const type of types) {
            const entityId = entity['@id'];
            const dedupeKey = typeof entityId === 'string' ? `${type}|${entityId}` : undefined;
            if (dedupeKey) {
              const existing = emittedEntities.get(dedupeKey);
              if (existing) {
                const merged = mergeStructuredValue(existing.properties, properties);
                existing.properties = merged.value as Record<string, unknown>;
                if (merged.conflicts) {
                  existing.extractionErrors ??= [];
                  existing.extractionErrors.push('Conflicting values found while merging duplicate JSON-LD entity properties');
                }
                continue;
              }
            }

            const item: StructuredDataItem = {
              type,
              properties: { ...properties },
              sourceFormat: 'json-ld',
            };
            results.push(item);
            if (dedupeKey) emittedEntities.set(dedupeKey, item);
          }
        }

        for (const [key, nested] of Object.entries(entity)) {
          if (key !== '@context' && key !== '@type' && key !== '@id') walk(nested, depth + 1);
        }
      };
      walk(parsed, 0);
    });
    return results;
  }

  private extractMicrodata($: cheerio.CheerioAPI): StructuredDataItem[] {
    const results: StructuredDataItem[] = [];

    const parseScope = (scope: Element, depth: number): Record<string, unknown> => {
      const properties: Record<string, unknown> = {};
      if (depth > MAX_MICRODATA_DEPTH) return properties;

      const addValue = (names: string[], value: unknown): void => {
        for (const name of names) {
          if (!name) continue;
          const current = properties[name];
          if (current === undefined) properties[name] = value;
          else if (Array.isArray(current)) current.push(value);
          else properties[name] = [current, value];
        }
      };

      const visit = (parent: Element): void => {
        for (const child of parent.children) {
          if (!isTag(child)) continue;
          const element = child as Element;
          const itemprop = $(element).attr('itemprop');
          const names = itemprop?.trim().split(/\s+/).filter(Boolean) ?? [];

          if ($(element).attr('itemscope') !== undefined) {
            if (names.length > 0) {
              const nestedType = $(element).attr('itemtype') || 'microdata';
              addValue(names, {
                '@type': nestedType.split(/\s+/).filter(Boolean),
                ...parseScope(element, depth + 1),
              });
            }
            continue;
          }

          if (names.length > 0) {
            const value = this.extractMicrodataValue($(element));
            if (value !== undefined) addValue(names, value);
          }
          visit(element);
        }
      };

      visit(scope);
      return properties;
    };

    $('[itemscope]').each((_, element) => {
      const scope = element as Element;
      const itemtype = $(scope).attr('itemtype') || 'microdata';
      const properties = parseScope(scope, 0);
      for (const type of itemtype.split(/\s+/).filter(Boolean)) {
        results.push({ type, properties: { ...properties }, sourceFormat: 'microdata' });
      }
    });
    return results;
  }

  private extractMicrodataValue(element: cheerio.Cheerio<Element>): unknown {
    for (const attribute of ['content', 'datetime', 'href', 'src', 'value']) {
      const value = element.attr(attribute);
      if (value !== undefined) return value;
    }
    return element.text().trim() || undefined;
  }

  private resolveUrl(href: string, baseUrl?: string): string | null {
    try {
      return baseUrl ? new URL(href, baseUrl).toString() : href;
    } catch {
      return null;
    }
  }

  private generateSummary(text: string, title = ''): string {
    if (!text) return title;
    const sentences = text.split(/[.!?]+/).map(sentence => sentence.trim()).filter(Boolean);
    if (sentences.length === 0) return title;
    return sentences.slice(0, 3).join('. ') + (sentences.length > 3 ? '.' : '');
  }

  extractKeywords(text: string): string[] {
    const stopWords = new Set([
      'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
      'of', 'with', 'by', 'from', 'as', 'is', 'was', 'are', 'were', 'been',
      'be', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'should',
      'could', 'ought', 'i', 'you', 'he', 'she', 'it', 'we', 'they', 'their',
      'his', 'her', 'its', 'our', 'your', 'my', 'what', 'which', 'who', 'whom',
    ]);
    const words = text.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/)
      .filter(word => word.length > 3 && !stopWords.has(word));
    const frequency: Record<string, number> = {};
    for (const word of words) frequency[word] = (frequency[word] || 0) + 1;
    return Object.entries(frequency).sort(([, a], [, b]) => b - a).slice(0, 10).map(([word]) => word);
  }
}
