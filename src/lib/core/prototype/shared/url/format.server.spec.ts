import { describe, expect, test, vi } from 'vitest';

vi.mock('$app/env/public', () => ({ SITE_URL: 'https://site.com' }));

const { formatUrl } = await import('./format.server.js');

/** The url stored for a page at `services/web` in `en`, when `$url` answers `answer`. */
const stored = (answer: unknown) =>
  formatUrl({
    config: { slug: 'pages', $url: () => answer } as any,
    doc: { id: 'p1' } as any,
    path: 'services/web',
    locale: 'en'
  });

describe('formatUrl', () => {
  test('gives $url the path as segments, the slug, the locale and the document', () => {
    const $url = vi.fn(() => '/x');
    const doc = { id: 'p1' } as any;
    formatUrl({ config: { slug: 'pages', $url } as any, doc, path: 'services/web', locale: 'en' });
    expect($url).toHaveBeenCalledWith({
      path: ['services', 'web'],
      slug: 'web',
      locale: 'en',
      doc
    });
  });

  test('a path is stored as it is, with its query and its hash', () => {
    expect(stored('/en/services/web')).toBe('/en/services/web');
    expect(stored('/faq?page=2#top')).toBe('/faq?page=2#top');
  });

  test('a url on SITE_URL is stored without its origin', () => {
    expect(stored('https://site.com/en/services/web')).toBe('/en/services/web');
    expect(stored('https://site.com')).toBe('/');
  });

  test('a url on another origin is stored without it too', () => {
    expect(stored('http://old.test:5173/en/services/web')).toBe('/en/services/web');
  });

  test('an answer that is not a string is a config error', () => {
    expect(() => stored(undefined)).toThrow('$url of pages must answer a string');
  });
});
