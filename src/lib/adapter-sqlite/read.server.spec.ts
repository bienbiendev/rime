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
 * posts      title and body localized; `notes`, a localized list; `quotes`, a list shared by
 *            every locale whose `text` is localized; `tags`, a localized relation
 * tags       no localized field
 * pages      a localized title, on a versions table
 * ```
 */
describe('_translations', () => {
  const id = () => text('id').primaryKey();
  const ownerId = () => text('owner_id');
  const row = { path: text('path'), position: integer('position'), type: text('type') };

  const l10nTables = {
    posts: sqliteTable('posts', { id: id(), slug: text('slug'), ...stamps }),
    posts__$$locales: sqliteTable('posts__$$locales', {
      id: id(),
      title: text('title'),
      body: text('body'),
      locale: text('locale'),
      ownerId: ownerId()
    }),
    posts__$blocks_note: sqliteTable('posts__$blocks_note', {
      id: id(),
      ...row,
      locale: text('locale'),
      ownerId: ownerId()
    }),
    posts__$blocks_note__$$locales: sqliteTable('posts__$blocks_note__$$locales', {
      id: id(),
      text: text('text'),
      locale: text('locale'),
      ownerId: ownerId()
    }),
    posts__$blocks_quote: sqliteTable('posts__$blocks_quote', {
      id: id(),
      ...row,
      ownerId: ownerId()
    }),
    posts__$blocks_quote__$$locales: sqliteTable('posts__$blocks_quote__$$locales', {
      id: id(),
      text: text('text'),
      locale: text('locale'),
      ownerId: ownerId()
    }),
    posts__$relations: sqliteTable('posts__$relations', {
      id: id(),
      path: text('path'),
      position: integer('position'),
      ownerId: ownerId(),
      tagsId: text('tags_id'),
      locale: text('locale')
    }),
    tags: sqliteTable('tags', { id: id(), name: text('name'), ...stamps }),
    pages: sqliteTable('pages', { id: id(), ...stamps }),
    pages__versions: sqliteTable('pages__versions', {
      id: id(),
      ownerId: ownerId(),
      status: text('status'),
      ...stamps
    }),
    pages__versions__$$locales: sqliteTable('pages__versions__$$locales', {
      id: id(),
      title: text('title'),
      locale: text('locale'),
      ownerId: ownerId()
    })
  };

  const l10nRelations = defineRelations(l10nTables, (r) => ({
    posts: {
      posts__$$locales: r.many.posts__$$locales({
        from: r.posts.id,
        to: r.posts__$$locales.ownerId
      }),
      posts__$blocks_note: r.many.posts__$blocks_note({
        from: r.posts.id,
        to: r.posts__$blocks_note.ownerId
      }),
      posts__$blocks_quote: r.many.posts__$blocks_quote({
        from: r.posts.id,
        to: r.posts__$blocks_quote.ownerId
      }),
      posts__$relations: r.many.posts__$relations({
        from: r.posts.id,
        to: r.posts__$relations.ownerId
      })
    },
    posts__$blocks_note: {
      posts__$blocks_note__$$locales: r.many.posts__$blocks_note__$$locales({
        from: r.posts__$blocks_note.id,
        to: r.posts__$blocks_note__$$locales.ownerId
      })
    },
    posts__$blocks_quote: {
      posts__$blocks_quote__$$locales: r.many.posts__$blocks_quote__$$locales({
        from: r.posts__$blocks_quote.id,
        to: r.posts__$blocks_quote__$$locales.ownerId
      })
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
    'CREATE TABLE `posts` (`id` text PRIMARY KEY, `slug` text, `created_at` integer, `updated_at` integer)',
    'CREATE TABLE `posts__$$locales` (`id` text PRIMARY KEY, `title` text, `body` text, `locale` text, `owner_id` text)',
    'CREATE TABLE `posts__$blocks_note` (`id` text PRIMARY KEY, `path` text, `position` integer, `type` text, `locale` text, `owner_id` text)',
    'CREATE TABLE `posts__$blocks_note__$$locales` (`id` text PRIMARY KEY, `text` text, `locale` text, `owner_id` text)',
    'CREATE TABLE `posts__$blocks_quote` (`id` text PRIMARY KEY, `path` text, `position` integer, `type` text, `owner_id` text)',
    'CREATE TABLE `posts__$blocks_quote__$$locales` (`id` text PRIMARY KEY, `text` text, `locale` text, `owner_id` text)',
    'CREATE TABLE `posts__$relations` (`id` text PRIMARY KEY, `path` text, `position` integer, `owner_id` text, `tags_id` text, `locale` text)',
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

    await db
      .insert(l10nTables.posts)
      .values(
        [
          'fr',
          'fr-empty-en',
          'fr-en',
          'en',
          'nothing',
          'en-note',
          'fr-en-quote',
          'en-tag',
          'shared-tag'
        ].map((id) => ({ id, slug: id }))
      );
    await db.insert(l10nTables.posts__$$locales).values([
      { id: 'l1', ownerId: 'fr', locale: 'fr', title: 'Premier billet' },
      { id: 'l2', ownerId: 'fr-empty-en', locale: 'fr', title: 'Deux' },
      { id: 'l3', ownerId: 'fr-empty-en', locale: 'en', title: '', body: null },
      { id: 'l4', ownerId: 'fr-en', locale: 'fr', title: 'Trois' },
      { id: 'l5', ownerId: 'fr-en', locale: 'en', title: 'Three' },
      { id: 'l6', ownerId: 'en', locale: 'en', title: 'Four' },
      { id: 'l7', ownerId: 'fr-en-quote', locale: 'fr', title: 'Sept' }
    ]);
    // A localized list: the row is in one locale, its text in its own locales row
    await db
      .insert(l10nTables.posts__$blocks_note)
      .values([
        { id: 'n1', ownerId: 'en-note', locale: 'en', type: 'note', path: 'notes', position: 0 }
      ]);
    await db
      .insert(l10nTables.posts__$blocks_note__$$locales)
      .values([{ id: 'nl1', ownerId: 'n1', locale: 'en', text: 'A note' }]);
    // A list shared by every locale: one row, its text written in English only
    await db
      .insert(l10nTables.posts__$blocks_quote)
      .values([{ id: 'q1', ownerId: 'fr-en-quote', type: 'quote', path: 'quotes', position: 0 }]);
    await db
      .insert(l10nTables.posts__$blocks_quote__$$locales)
      .values([{ id: 'ql1', ownerId: 'q1', locale: 'en', text: 'A quote' }]);
    await db.insert(l10nTables.posts__$relations).values([
      { id: 'r1', ownerId: 'en-tag', path: 'tags', position: 0, tagsId: 't1', locale: 'en' },
      { id: 'r2', ownerId: 'shared-tag', path: 'author', position: 0, tagsId: 't1', locale: null }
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

  test('lists the locales a row holds a value in, whatever the locale read', async () => {
    expect((await read('fr', { locale: 'fr' }))._translations).toEqual(['fr']);
    expect((await read('fr', { locale: 'en' }))._translations).toEqual(['fr']);
    expect((await read('fr', { locale: 'en', ownValuesOnly: true }))._translations).toEqual(['fr']);
    expect((await read('fr'))._translations).toEqual(['fr']);
    expect((await read('en', { locale: 'fr' }))._translations).toEqual(['en']);
  });

  test('lists them in the config order', async () => {
    expect((await read('fr-en', { locale: 'en' }))._translations).toEqual(['fr', 'en']);
  });

  test('does not count a row whose values are empty', async () => {
    expect((await read('fr-empty-en', { locale: 'en' }))._translations).toEqual(['fr']);
  });

  test('answers the default locale alone when nothing localized is written', async () => {
    expect((await read('nothing', { locale: 'en' }))._translations).toEqual(['fr']);
    // A relation shared by every locale is not a translation
    expect((await read('shared-tag', { locale: 'en' }))._translations).toEqual(['fr']);
    // A config with no localized field
    expect((await read('t1', { slug: 'tags', locale: 'en' }))._translations).toEqual(['fr']);
  });

  test('counts the rows of a localized list and of a localized relation', async () => {
    expect((await read('en-note', { locale: 'fr' }))._translations).toEqual(['en']);
    expect((await read('en-tag', { locale: 'fr' }))._translations).toEqual(['en']);
  });

  test('counts the localized values of a row in a list shared by every locale', async () => {
    expect((await read('fr-en-quote', { locale: 'fr' }))._translations).toEqual(['fr', 'en']);
  });

  test('is left out of a select that does not name it', async () => {
    expect(await read('fr', { locale: 'en', select: ['slug'] })).not.toHaveProperty(
      '_translations'
    );
    expect(
      (await read('fr', { locale: 'en', select: ['slug', '_translations'] }))._translations
    ).toEqual(['fr']);
  });

  test('is not set without localization', async () => {
    expect(await read('fr', { localized: false })).not.toHaveProperty('_translations');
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
