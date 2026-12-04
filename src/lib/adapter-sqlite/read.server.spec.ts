import { createClient } from '@libsql/client';
import { defineRelations } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/libsql';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import { text as textField } from '#lib/fields/index.js';
import { countPrototypes, findManyPrototypes, readPrototype } from './read.server.js';
import { createTransformHandle } from './transform.server.js';

vi.mock('$app/env/public', () => ({ SITE_URL: 'https://site.com' }));

// `news`: its content on a versions table, a draft beside the published row.
const stamps = {
  createdAt: integer('created_at', { mode: 'timestamp_ms' }),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
};
const news = sqliteTable('news', { id: text('id').primaryKey(), ...stamps });
const news__versions = sqliteTable('news__versions', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id'),
  status: text('status'),
  title: text('title'),
  ...stamps
});

const tables = { news, news__versions };

const relations = defineRelations(tables, (r) => ({
  news: {
    news__versions: r.many.news__versions({ from: r.news.id, to: r.news__versions.ownerId })
  },
  news__versions: { news: r.one.news({ from: r.news__versions.ownerId, to: r.news.id }) }
}));

const MIGRATION = [
  'CREATE TABLE `news` (`id` text PRIMARY KEY, `created_at` integer, `updated_at` integer)',
  'CREATE TABLE `news__versions` (`id` text PRIMARY KEY, `owner_id` text, `status` text, `title` text, `created_at` integer, `updated_at` integer)'
];

const config = { slug: 'news', fields: [textField('title'), textField('status')] } as never;
const configCtx = {
  raw: {},
  getLocalesCodes: () => [],
  getDefaultLocale: () => undefined
} as never;

let deps: { db: any; tables: any; configCtx: never };

/**
 * ```
 *       oldest row         newest row
 * a     Apple, published   Zebra, draft
 * m     Mango, published
 * d     Dune, draft        Delta, published
 * ```
 */
beforeAll(async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'rime-read-')), 'test.sqlite');
  const client = createClient({ url: `file:${file}` });
  for (const statement of MIGRATION) await client.execute(statement);
  const db = drizzle({ client, relations });
  deps = { db, tables, configCtx };

  await db.insert(news).values([
    { id: 'a', createdAt: new Date(1), updatedAt: new Date(3) },
    { id: 'm', createdAt: new Date(2), updatedAt: new Date(2) },
    { id: 'd', createdAt: new Date(4), updatedAt: new Date(5) }
  ]);
  await db.insert(news__versions).values([
    { id: 'a1', ownerId: 'a', status: 'published', title: 'Apple', updatedAt: new Date(1) },
    { id: 'm1', ownerId: 'm', status: 'published', title: 'Mango', updatedAt: new Date(2) },
    { id: 'a2', ownerId: 'a', status: 'draft', title: 'Zebra', updatedAt: new Date(3) },
    { id: 'd1', ownerId: 'd', status: 'draft', title: 'Dune', updatedAt: new Date(4) },
    { id: 'd2', ownerId: 'd', status: 'published', title: 'Delta', updatedAt: new Date(5) }
  ]);
});

/** The titles of the news sorted by title, each read from the row `content` picks. */
const titlesSorted = async (content?: object) => {
  const docs = await findManyPrototypes(deps, {
    slug: 'news',
    versions: { slug: '$news__versions' } as never,
    sort: 'title',
    content: content as never,
    config
  });
  return docs.map((doc) => doc.title);
};

describe('a versioned list sorted on a content field', () => {
  test('the published read is ordered by the published titles', async () => {
    expect(await titlesSorted({ where: { status: { equals: 'published' } } })).toEqual([
      'Apple',
      'Delta',
      'Mango'
    ]);
  });

  test('the latest read is ordered by the newest titles', async () => {
    expect(await titlesSorted()).toEqual(['Delta', 'Mango', 'Zebra']);
  });

  test('an offset that is not a number is none', async () => {
    const docs = await findManyPrototypes(deps, {
      slug: 'news',
      versions: { slug: '$news__versions' } as never,
      sort: 'title',
      offset: NaN,
      config
    });
    expect(docs.map((doc) => doc.title)).toEqual(['Delta', 'Mango', 'Zebra']);
  });

  test('an offset skips that many documents', async () => {
    const docs = await findManyPrototypes(deps, {
      slug: 'news',
      versions: { slug: '$news__versions' } as never,
      sort: 'title',
      offset: 1,
      config
    });
    expect(docs.map((doc) => doc.title)).toEqual(['Mango', 'Zebra']);
  });
});

const PUBLISHED = { where: { status: { equals: 'published' } } };
const DRAFTS = { where: { status: { equals: 'draft' } } };

/** The titles a filtered list shows, sorted by title, and the count for the same filter. */
const listAndCount = async (query?: object, content?: object) => {
  const args = {
    slug: 'news',
    versions: { slug: '$news__versions' } as never,
    query: query as never,
    content: content as never
  };
  const docs = await findManyPrototypes(deps, { ...args, sort: 'title', config });
  return { titles: docs.map((doc) => doc.title), count: await countPrototypes(deps, args) };
};

describe('a versioned list and its count, filtered on a content field', () => {
  test('count each document once, however many rows it has', async () => {
    expect(await listAndCount()).toEqual({ titles: ['Delta', 'Mango', 'Zebra'], count: 3 });
    expect(await listAndCount(undefined, PUBLISHED)).toEqual({
      titles: ['Apple', 'Delta', 'Mango'],
      count: 3
    });
  });

  test("check the filter on each document's newest row, the one the list shows", async () => {
    // `d` holds a draft row, older than its published one: it is not a draft
    expect(await listAndCount(DRAFTS)).toEqual({ titles: ['Zebra'], count: 1 });
  });

  test('check the filter on the published row of a published read', async () => {
    expect(await listAndCount(DRAFTS, PUBLISHED)).toEqual({ titles: [], count: 0 });
    expect(await listAndCount({ where: { title: { equals: 'Delta' } } }, PUBLISHED)).toEqual({
      titles: ['Delta'],
      count: 1
    });
  });
});

/**
 * `_translations`, on a config in French (default) and English.
 *
 * ```
 * posts      a localized title, and an address in each locale
 * tags       no localized field
 * pages      a localized title, on a versions table
 * ```
 */
describe('_translations', () => {
  const id = () => text('id').primaryKey();
  const ownerId = () => text('owner_id');
  const localesRow = () => ({
    id: id(),
    title: text('title'),
    locale: text('locale'),
    ownerId: ownerId()
  });

  const l10nTables = {
    posts: sqliteTable('posts', { id: id(), ...stamps }),
    posts__$$locales: sqliteTable('posts__$$locales', localesRow()),
    posts__$paths: sqliteTable('posts__$paths', {
      id: id(),
      ownerId: ownerId(),
      locale: text('locale'),
      slug: text('slug'),
      path: text('path'),
      url: text('url')
    }),
    tags: sqliteTable('tags', { id: id(), name: text('name'), ...stamps }),
    pages: sqliteTable('pages', { id: id(), ...stamps }),
    pages__versions: sqliteTable('pages__versions', {
      id: id(),
      ownerId: ownerId(),
      status: text('status'),
      ...stamps
    }),
    pages__versions__$$locales: sqliteTable('pages__versions__$$locales', localesRow())
  };

  const l10nRelations = defineRelations(l10nTables, (r) => ({
    posts: {
      posts__$$locales: r.many.posts__$$locales({
        from: r.posts.id,
        to: r.posts__$$locales.ownerId
      }),
      posts__$paths: r.many.posts__$paths({ from: r.posts.id, to: r.posts__$paths.ownerId })
    },
    pages: {
      pages__versions: r.many.pages__versions({ from: r.pages.id, to: r.pages__versions.ownerId })
    },
    pages__versions: {
      pages__versions__$$locales: r.many.pages__versions__$$locales({
        from: r.pages__versions.id,
        to: r.pages__versions__$$locales.ownerId
      })
    }
  }));

  const L10N_MIGRATION = [
    'CREATE TABLE `posts` (`id` text PRIMARY KEY, `created_at` integer, `updated_at` integer)',
    'CREATE TABLE `posts__$$locales` (`id` text PRIMARY KEY, `title` text, `locale` text, `owner_id` text)',
    'CREATE TABLE `posts__$paths` (`id` text PRIMARY KEY, `owner_id` text, `locale` text, `slug` text, `path` text, `url` text)',
    'CREATE TABLE `tags` (`id` text PRIMARY KEY, `name` text, `created_at` integer, `updated_at` integer)',
    'CREATE TABLE `pages` (`id` text PRIMARY KEY, `created_at` integer, `updated_at` integer)',
    'CREATE TABLE `pages__versions` (`id` text PRIMARY KEY, `owner_id` text, `status` text, `created_at` integer, `updated_at` integer)',
    'CREATE TABLE `pages__versions__$$locales` (`id` text PRIMARY KEY, `title` text, `locale` text, `owner_id` text)'
  ];

  const configs: Record<string, object> = {
    posts: { slug: 'posts', type: 'collection', fields: [] },
    tags: { slug: 'tags', type: 'collection', fields: [] },
    pages: {
      slug: 'pages',
      type: 'collection',
      fields: [],
      _versions: { slug: '$pages__versions' }
    }
  };

  /** A config context in French and English, or without localization. */
  const contextOf = (localized: boolean) =>
    ({
      raw: localized
        ? { localization: { locales: [{ code: 'fr' }, { code: 'en' }], default: 'fr' } }
        : {},
      getBySlug: (slug: string) => configs[slug],
      getLocalesCodes: () => (localized ? ['fr', 'en'] : []),
      getDefaultLocale: () => (localized ? 'fr' : undefined)
    }) as never;

  let db: any;

  beforeAll(async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'rime-read-l10n-')), 'test.sqlite');
    const client = createClient({ url: `file:${file}` });
    for (const statement of L10N_MIGRATION) await client.execute(statement);
    db = drizzle({ client, relations: l10nRelations });

    // Each post is named after the locales it has a row in
    await db
      .insert(l10nTables.posts)
      .values(['fr', 'en', 'fr-en', 'none', 'de'].map((id) => ({ id })));
    await db.insert(l10nTables.posts__$$locales).values([
      { id: 'l1', ownerId: 'fr', locale: 'fr', title: 'Premier billet' },
      { id: 'l2', ownerId: 'en', locale: 'en', title: 'Second post' },
      { id: 'l3', ownerId: 'fr-en', locale: 'en', title: 'Third' },
      { id: 'l4', ownerId: 'fr-en', locale: 'fr', title: 'Troisième' },
      // A locale the config does not list
      { id: 'l5', ownerId: 'de', locale: 'de', title: 'Hallo' }
    ]);
    await db.insert(l10nTables.posts__$paths).values([
      {
        id: 'p1',
        ownerId: 'fr',
        locale: 'fr',
        slug: 'premier',
        path: 'premier',
        url: '/fr/premier'
      },
      {
        id: 'p2',
        ownerId: 'fr',
        locale: 'en',
        slug: 'premier',
        path: 'premier',
        url: '/en/premier'
      }
    ]);
    await db.insert(l10nTables.tags).values([{ id: 't1', name: 'news' }]);
    await db.insert(l10nTables.pages).values([{ id: 'g1', createdAt: new Date(1) }]);
    await db.insert(l10nTables.pages__versions).values([
      { id: 'v1', ownerId: 'g1', status: 'published', updatedAt: new Date(1) },
      { id: 'v2', ownerId: 'g1', status: 'draft', updatedAt: new Date(2) }
    ]);
    await db.insert(l10nTables.pages__versions__$$locales).values([
      { id: 'vl1', ownerId: 'v1', locale: 'fr', title: 'Accueil' },
      { id: 'vl2', ownerId: 'v2', locale: 'fr', title: 'Accueil' },
      { id: 'vl3', ownerId: 'v2', locale: 'en', title: 'Home' }
    ]);
  });

  type Read = {
    slug?: string;
    locale?: string;
    ownValuesOnly?: boolean;
    select?: string[];
    versions?: boolean;
    content?: object;
    localized?: boolean;
  };

  /**
   * The document `id` as a read shows it, read alone and in a list: both go through the
   * transform, and answer the same `_translations`.
   */
  const read = async (id: string, args: Read = {}) => {
    const { slug = 'posts', versions, content, localized = true, ...rest } = args;
    const configCtx = contextOf(localized);
    const deps = { db, tables: l10nTables, configCtx };
    const { rows } = createTransformHandle({ configCtx, tables: l10nTables });
    const query = {
      slug,
      config: configs[slug] as never,
      versions: versions ? ({ slug: `$${slug}__versions` } as never) : undefined,
      content: content as never,
      ...rest
    };

    const alone = await readPrototype(deps, { ...query, id });
    const listed = (await findManyPrototypes(deps, query)).find((doc) => doc.id === id);
    const [one, other] = await Promise.all(
      [alone, listed].map((doc) => rows({ doc: doc as never, slug: slug as never, ...rest }))
    );
    expect(other.base._translations).toEqual(one.base._translations);
    return one.base;
  };

  test('lists the locales the document has a locales row in, whatever the locale read', async () => {
    expect((await read('fr', { locale: 'fr' }))._translations).toEqual(['fr']);
    expect((await read('fr', { locale: 'en' }))._translations).toEqual(['fr']);
    expect((await read('fr', { locale: 'en', ownValuesOnly: true }))._translations).toEqual(['fr']);
    expect((await read('en', { locale: 'fr' }))._translations).toEqual(['en']);
  });

  test('lists them in the config order', async () => {
    expect((await read('fr-en', { locale: 'en' }))._translations).toEqual(['fr', 'en']);
  });

  test('answers the default locale alone when the document has no row in a locale of the config', async () => {
    expect((await read('none', { locale: 'en' }))._translations).toEqual(['fr']);
    expect((await read('de', { locale: 'en' }))._translations).toEqual(['fr']);
    // A config with no localized field
    expect((await read('t1', { slug: 'tags', locale: 'en' }))._translations).toEqual(['fr']);
  });

  test('is left out of a select that does not name it', async () => {
    expect(await read('fr', { locale: 'en', select: ['url'] })).not.toHaveProperty('_translations');
    expect(await read('fr', { locale: 'en', select: ['url', '_translations'] })).toMatchObject({
      url: 'https://site.com/en/premier',
      _translations: ['fr']
    });
  });

  test('is not set without localization, nor on a read that names no locale', async () => {
    expect(await read('fr', { locale: 'en', localized: false })).not.toHaveProperty(
      '_translations'
    );
    expect(await read('fr')).not.toHaveProperty('_translations');
  });

  test('answers for the version read', async () => {
    const published = { where: { status: { equals: 'published' } } };
    const page = { slug: 'pages', versions: true, locale: 'en' };
    expect((await read('g1', { ...page, content: published }))._translations).toEqual(['fr']);
    expect((await read('g1', page))._translations).toEqual(['fr', 'en']);
    expect(
      (await read('g1', { ...page, content: published, select: ['_translations'] }))._translations
    ).toEqual(['fr']);
  });
});
