import { describe, expect, test, vi } from 'vitest';

vi.mock('$app/env/public', () => ({ SITE_URL: 'https://site.com' }));

const { absolute, relative } = await import('./util.js');

describe('relative', () => {
  test('a url loses its origin, and keeps its path, its query and its hash', () => {
    expect(relative('https://site.com/en/about')).toBe('/en/about');
    expect(relative('http://site.test:5173/faq?page=2#top')).toBe('/faq?page=2#top');
    expect(relative('https://site.com/')).toBe('/');
  });

  test('a path is answered as it is', () => {
    expect(relative('/en/about')).toBe('/en/about');
    expect(relative('/redirect?to=https://other.com/x')).toBe('/redirect?to=https://other.com/x');
  });

  test('absolute gives back the url relative took the origin from', () => {
    expect(absolute(relative('https://site.com/en/about'))).toBe('https://site.com/en/about');
  });
});
