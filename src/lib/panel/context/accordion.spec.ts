import { describe, expect, test } from 'vitest';
import { chainsOf, edgesCut, placeIn } from './accordion.svelte.js';

const notPlaceholder = (path: string) => !path.startsWith('#');

describe('chainsOf', () => {
  test('a path that is no member ends a run', () => {
    expect(chainsOf(['seo', 'social', '#2', 'links'], notPlaceholder)).toEqual([
      ['seo', 'social'],
      ['links']
    ]);
  });

  test('no member, no run', () => {
    expect(chainsOf(['#0', '#1'], notPlaceholder)).toEqual([]);
  });

  test('a list of members is one run', () => {
    expect(chainsOf(['a', 'b', 'c'], notPlaceholder)).toEqual([['a', 'b', 'c']]);
  });
});

describe('placeIn', () => {
  const chain = ['seo', 'social', 'links'];
  const all = () => true;

  test('first, middle, last', () => {
    expect(placeIn(chain, 'seo', all)).toBe('first');
    expect(placeIn(chain, 'social', all)).toBe('middle');
    expect(placeIn(chain, 'links', all)).toBe('last');
  });

  test('a hidden group is left out', () => {
    const shown = (path: string) => path !== 'social';
    expect(placeIn(chain, 'seo', shown)).toBe('first');
    expect(placeIn(chain, 'links', shown)).toBe('last');
    expect(placeIn(chain, 'social', shown)).toBeNull();
  });

  test('the only one shown is alone', () => {
    expect(placeIn(['seo', 'social'], 'seo', (path) => path !== 'social')).toBeNull();
  });

  test('a path outside the chain has no place', () => {
    expect(placeIn(chain, 'hero', all)).toBeNull();
  });
});

describe('edgesCut', () => {
  const chain = ['seo', 'social', 'links'];
  const openOnly = (open: string) => (path: string) => path === open;

  test('all folded: each card under another cuts its top', () => {
    expect(edgesCut(chain, 'seo', () => false)).toBeNull();
    expect(edgesCut(chain, 'social', () => false)).toBe('top');
    expect(edgesCut(chain, 'links', () => false)).toBe('top');
  });

  test('the card over an open one cuts its bottom, the open one nothing', () => {
    expect(edgesCut(chain, 'seo', openOnly('social'))).toBe('bottom');
    expect(edgesCut(chain, 'social', openOnly('social'))).toBeNull();
    expect(edgesCut(chain, 'links', openOnly('social'))).toBe('top');
  });

  test('a middle card over an open one cuts both', () => {
    expect(edgesCut(chain, 'social', openOnly('links'))).toBe('both');
  });

  test('a card alone, or not shown, cuts nothing', () => {
    expect(edgesCut(['seo'], 'seo', () => false)).toBeNull();
    expect(edgesCut(chain, 'hero', () => false)).toBeNull();
  });
});
