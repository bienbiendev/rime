import { expect, test, vi } from 'vitest';
import { refreshAreaUrls } from './area.server.js';

vi.mock('$app/env/public', () => ({ SITE_URL: 'https://site.com' }));
vi.mock('./area.server.js', () => ({ refreshAreaUrls: vi.fn(async () => []) }));

const { ensureAddresses, withAddress } = await import('./addresses.server.js');

test('withAddress answers the stored url on SITE_URL, with the path and the slug', async () => {
  const row = { ownerId: 'p1', locale: 'en', slug: 'web', path: 'services/web', url: '/en/web' };
  const get = vi.fn(async () => [row]);
  const event = { locals: { rime: { adapter: { paths: { get } } } } } as any;

  const doc = await withAddress({
    event,
    config: { slug: 'pages' } as any,
    doc: { id: 'p1', locale: 'en' } as any
  });

  expect(get).toHaveBeenCalledWith({ slug: 'pages', ownerId: 'p1', locale: 'en' });
  expect(doc).toMatchObject({
    url: 'https://site.com/en/web',
    _urlPath: 'services/web',
    _slug: 'web'
  });
});

test('withAddress answers no url for a page that has no address yet', async () => {
  const event = { locals: { rime: { adapter: { paths: { get: async () => [] } } } } } as any;
  const doc = await withAddress({
    event,
    config: { slug: 'pages' } as any,
    doc: { id: 'p1' } as any
  });
  expect(doc).toMatchObject({ url: null, _urlPath: null, _slug: null });
});

test('the first request gives an area with $url the url it lacks in a locale', async () => {
  const infos = { slug: 'infos', type: 'area', $url: () => '/about' };
  const settings = { slug: 'settings', type: 'area' };
  const missingOwners = vi.fn(async ({ slug, locale }: { slug: string; locale: string }) =>
    slug === 'infos' && locale === 'en' ? ['i1'] : []
  );
  const event = {
    locals: {
      rime: {
        config: {
          raw: { collections: [], areas: [infos, settings] },
          getLocalesCodes: () => ['fr', 'en']
        },
        adapter: { paths: { missingOwners } }
      }
    }
  } as any;

  await ensureAddresses(event);

  expect(refreshAreaUrls).toHaveBeenCalledOnce();
  expect(refreshAreaUrls).toHaveBeenCalledWith({ event, config: infos });
  expect(missingOwners).not.toHaveBeenCalledWith(expect.objectContaining({ slug: 'settings' }));
});
