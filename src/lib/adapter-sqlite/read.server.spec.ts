import { createClient, type Client } from '@libsql/client';
import { defineRelations } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/libsql';
import { customType, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import { richText as richTextField, text as textField } from '#lib/fields/index.js';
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

/**
 * Joined rows of 70 text columns, more than one `json_object` holds.
 *
 * ```
 * wide   its versions rows
 * loc    its locales rows
 * deep   the locales rows of its versions rows
 * blk    its blocks
 * ```
 */
describe('a joined table of 70 text columns', () => {
  const names = Array.from({ length: 70 }, (_, index) => `t${index + 1}`);
  const textColumns = () => Object.fromEntries(names.map((name) => [name, text(name)]));
  const columnsSql = names.map((name) => `\`${name}\` text`).join(', ');
  /** `values('a2-')` -> `{ t1: 'a2-t1', …, t70: 'a2-t70' }` */
  const values = (prefix: string) => Object.fromEntries(names.map((name) => [name, prefix + name]));

  const id = () => text('id').primaryKey();
  const ownerId = () => text('owner_id');
  const localesRow = () => ({
    id: id(),
    locale: text('locale'),
    ownerId: ownerId(),
    ...textColumns()
  });

  const wideTables = {
    wide: sqliteTable('wide', { id: id(), ...stamps }),
    wide__versions: sqliteTable('wide__versions', {
      id: id(),
      ownerId: ownerId(),
      status: text('status'),
      ...textColumns(),
      ...stamps
    }),
    loc: sqliteTable('loc', { id: id(), ...stamps }),
    loc__$$locales: sqliteTable('loc__$$locales', localesRow()),
    deep: sqliteTable('deep', { id: id(), ...stamps }),
    deep__versions: sqliteTable('deep__versions', { id: id(), ownerId: ownerId(), ...stamps }),
    deep__versions__$$locales: sqliteTable('deep__versions__$$locales', localesRow()),
    blk: sqliteTable('blk', { id: id(), title: text('title'), ...stamps }),
    blk__$blocks_big: sqliteTable('blk__$blocks_big', {
      id: id(),
      type: text('type'),
      path: text('path'),
      position: integer('position'),
      ownerId: ownerId(),
      ...textColumns()
    })
  };

  const wideRelations = defineRelations(wideTables, (r) => ({
    wide: {
      wide__versions: r.many.wide__versions({ from: r.wide.id, to: r.wide__versions.ownerId })
    },
    loc: {
      loc__$$locales: r.many.loc__$$locales({ from: r.loc.id, to: r.loc__$$locales.ownerId })
    },
    deep: {
      deep__versions: r.many.deep__versions({ from: r.deep.id, to: r.deep__versions.ownerId })
    },
    deep__versions: {
      deep__versions__$$locales: r.many.deep__versions__$$locales({
        from: r.deep__versions.id,
        to: r.deep__versions__$$locales.ownerId
      })
    },
    blk: {
      blk__$blocks_big: r.many.blk__$blocks_big({ from: r.blk.id, to: r.blk__$blocks_big.ownerId })
    }
  }));

  const WIDE_MIGRATION = [
    'CREATE TABLE `wide` (`id` text PRIMARY KEY, `created_at` integer, `updated_at` integer)',
    `CREATE TABLE \`wide__versions\` (\`id\` text PRIMARY KEY, \`owner_id\` text, \`status\` text, ${columnsSql}, \`created_at\` integer, \`updated_at\` integer)`,
    'CREATE TABLE `loc` (`id` text PRIMARY KEY, `created_at` integer, `updated_at` integer)',
    `CREATE TABLE \`loc__$$locales\` (\`id\` text PRIMARY KEY, \`locale\` text, \`owner_id\` text, ${columnsSql})`,
    'CREATE TABLE `deep` (`id` text PRIMARY KEY, `created_at` integer, `updated_at` integer)',
    'CREATE TABLE `deep__versions` (`id` text PRIMARY KEY, `owner_id` text, `created_at` integer, `updated_at` integer)',
    `CREATE TABLE \`deep__versions__$$locales\` (\`id\` text PRIMARY KEY, \`locale\` text, \`owner_id\` text, ${columnsSql})`,
    'CREATE TABLE `blk` (`id` text PRIMARY KEY, `title` text, `created_at` integer, `updated_at` integer)',
    `CREATE TABLE \`blk__$blocks_big\` (\`id\` text PRIMARY KEY, \`type\` text, \`path\` text, \`position\` integer, \`owner_id\` text, ${columnsSql})`
  ];

  const localizedFields = names.map((name) => textField(name).localized());
  const configs: Record<string, object> = {
    wide: {
      slug: 'wide',
      type: 'collection',
      fields: [textField('status'), ...names.map((name) => textField(name))],
      _versions: { slug: '$wide__versions' }
    },
    loc: { slug: 'loc', type: 'collection', fields: localizedFields },
    deep: {
      slug: 'deep',
      type: 'collection',
      fields: localizedFields,
      _versions: { slug: '$deep__versions' }
    },
    blk: { slug: 'blk', type: 'collection', fields: [textField('title')] }
  };

  const wide = {
    slug: 'wide',
    versions: { slug: '$wide__versions' } as never,
    config: configs.wide as never
  };
  const loc = { slug: 'loc', locale: 'fr', config: configs.loc as never };
  const deep = {
    slug: 'deep',
    locale: 'en',
    versions: { slug: '$deep__versions' } as never,
    config: configs.deep as never
  };
  const blk = { slug: 'blk', config: configs.blk as never };

  let plain: { db: any; tables: any; configCtx: never };
  /** The same database, on a config in French (default) and English. */
  let localized: typeof plain;

  beforeAll(async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'rime-read-wide-')), 'test.sqlite');
    const client = createClient({ url: `file:${file}` });
    for (const statement of WIDE_MIGRATION) await client.execute(statement);
    const db = drizzle({ client, relations: wideRelations });
    const getBySlug = (slug: string) => configs[slug];

    plain = {
      db,
      tables: wideTables,
      configCtx: {
        raw: {},
        getBySlug,
        getLocalesCodes: () => [],
        getDefaultLocale: () => undefined
      } as never
    };
    localized = {
      db,
      tables: wideTables,
      configCtx: {
        raw: { localization: { locales: [{ code: 'fr' }, { code: 'en' }], default: 'fr' } },
        getBySlug,
        getLocalesCodes: () => ['fr', 'en'],
        getDefaultLocale: () => 'fr'
      } as never
    };

    await db.insert(wideTables.wide).values([
      { id: 'a', createdAt: new Date(1), updatedAt: new Date(2) },
      { id: 'b', createdAt: new Date(3), updatedAt: new Date(3) }
    ]);
    await db.insert(wideTables.wide__versions).values([
      { id: 'a1', ownerId: 'a', status: 'published', ...values('a1-'), updatedAt: new Date(1) },
      { id: 'a2', ownerId: 'a', status: 'draft', ...values('a2-'), updatedAt: new Date(2) },
      { id: 'b1', ownerId: 'b', status: 'published', ...values('b1-'), updatedAt: new Date(3) }
    ]);
    await db.insert(wideTables.loc).values([{ id: 'x' }]);
    await db
      .insert(wideTables.loc__$$locales)
      .values([{ id: 'x-fr', ownerId: 'x', locale: 'fr', ...values('fr-') }]);
    await db.insert(wideTables.deep).values([{ id: 'y' }]);
    await db
      .insert(wideTables.deep__versions)
      .values([{ id: 'y1', ownerId: 'y', updatedAt: new Date(1) }]);
    await db.insert(wideTables.deep__versions__$$locales).values([
      { id: 'y1-fr', ownerId: 'y1', locale: 'fr', ...values('fr-') },
      { id: 'y1-en', ownerId: 'y1', locale: 'en', ...values('en-') }
    ]);
    await db.insert(wideTables.blk).values([
      { id: 'p', title: 'P' },
      { id: 'q', title: 'Q' }
    ]);
    // Inserted out of position order
    await db.insert(wideTables.blk__$blocks_big).values([
      { id: 'p-1', ownerId: 'p', type: 'big', path: 'sections', position: 1, ...values('p1-') },
      { id: 'q-0', ownerId: 'q', type: 'big', path: 'sections', position: 0, ...values('q0-') },
      { id: 'p-0', ownerId: 'p', type: 'big', path: 'sections', position: 0, ...values('p0-') }
    ]);
  });

  test('a versioned document answers every column of its newest row', async () => {
    expect(await readPrototype(plain, { ...wide, id: 'a' })).toMatchObject({
      id: 'a',
      contentId: 'a2',
      status: 'draft',
      t1: 'a2-t1',
      t70: 'a2-t70'
    });
  });

  test('a versioned list answers every column of each newest row', async () => {
    const docs = await findManyPrototypes(plain, { ...wide, sort: 't1' });
    expect(docs.map((doc) => [doc.id, doc.contentId, doc.t70])).toEqual([
      ['a', 'a2', 'a2-t70'],
      ['b', 'b1', 'b1-t70']
    ]);
  });

  test('a content filter picks the row, a select its columns, a sort the order', async () => {
    const docs = await findManyPrototypes(plain, {
      ...wide,
      content: PUBLISHED as never,
      select: ['t2'],
      sort: '-t1'
    });
    expect(docs).toEqual([
      { id: 'b', contentId: 'b1', t2: 'b1-t2' },
      { id: 'a', contentId: 'a1', t2: 'a1-t2' }
    ]);
  });

  test('a document with no row passing the content filter is not read', async () => {
    const content = { where: { status: { equals: 'archived' } } } as never;
    expect(await readPrototype(plain, { ...wide, id: 'a', content })).toBe(undefined);
    expect(await findManyPrototypes(plain, { ...wide, content })).toEqual([]);
  });

  test('a list in a locale answers the whole locales row', async () => {
    const docs = await findManyPrototypes(localized, loc);
    expect(docs.map((doc) => [doc.id, doc.loc__$$locales])).toEqual([
      ['x', [{ id: 'x-fr', ownerId: 'x', locale: 'fr', ...values('fr-') }]]
    ]);
  });

  test('the locales rows of a versions row are read whole, alone and in a list', async () => {
    const alone = await readPrototype(localized, { ...deep, id: 'y' });
    expect(await findManyPrototypes(localized, deep)).toEqual([alone]);

    const rows: any[] = alone!.deep__versions__$$locales;
    expect(rows.toSorted((a, b) => a.id.localeCompare(b.id))).toEqual([
      { id: 'y1-en', ownerId: 'y1', locale: 'en', ...values('en-') },
      { id: 'y1-fr', ownerId: 'y1', locale: 'fr', ...values('fr-') }
    ]);
  });

  test('each document answers its own blocks, in position order', async () => {
    const docs = await findManyPrototypes(plain, { ...blk, sort: 'title' });
    expect(
      docs.map((doc) => [doc.id, doc.blk__$blocks_big.map((row: any) => [row.id, row.t70])])
    ).toEqual([
      [
        'p',
        [
          ['p-0', 'p0-t70'],
          ['p-1', 'p1-t70']
        ]
      ],
      ['q', [['q-0', 'q0-t70']]]
    ]);
    expect(await readPrototype(plain, { ...blk, id: 'p' })).toEqual(docs[0]);
  });
});

/**
 * A JSON column holding the strings of a `text` field.
 *
 * ```
 * notes   the column on the document's row
 * memos   the column on its versions rows
 * ```
 */
describe('a JSON column holding what a text field left', () => {
  // A copy of the `json` type of the generated schema: templates.spec.ts holds its snapshot
  const json = customType<{ data: any; driverData: string }>({
    dataType: () => 'text',
    toDriver: (value) => JSON.stringify(value),
    fromDriver: (value) => {
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    }
  });

  const jsonTables = {
    notes: sqliteTable('notes', { id: text('id').primaryKey(), intro: json('intro'), ...stamps }),
    memos: sqliteTable('memos', { id: text('id').primaryKey(), ...stamps }),
    memos__versions: sqliteTable('memos__versions', {
      id: text('id').primaryKey(),
      ownerId: text('owner_id'),
      intro: json('intro'),
      ...stamps
    })
  };

  const jsonRelations = defineRelations(jsonTables, (r) => ({
    memos: {
      memos__versions: r.many.memos__versions({ from: r.memos.id, to: r.memos__versions.ownerId })
    }
  }));

  const JSON_MIGRATION = [
    'CREATE TABLE `notes` (`id` text PRIMARY KEY, `intro` text, `created_at` integer, `updated_at` integer)',
    'CREATE TABLE `memos` (`id` text PRIMARY KEY, `created_at` integer, `updated_at` integer)',
    'CREATE TABLE `memos__versions` (`id` text PRIMARY KEY, `owner_id` text, `intro` text, `created_at` integer, `updated_at` integer)'
  ];

  const document = { type: 'doc', content: [{ type: 'paragraph' }] };
  /** What each row holds in its `intro` column, as SQLite stores it. */
  const STORED: Record<string, string | null> = {
    plain: 'Bonjour',
    empty: '',
    digits: '2024',
    document: JSON.stringify(document),
    none: null
  };
  const READ = { plain: 'Bonjour', empty: '', digits: 2024, document, none: null };

  const fields = [richTextField('intro')];
  const notes = { slug: 'notes', config: { slug: 'notes', fields } as never };
  const memos = {
    slug: 'memos',
    versions: { slug: '$memos__versions' } as never,
    config: { slug: 'memos', fields } as never
  };

  let client: Client;
  let jsonDeps: typeof deps;

  beforeAll(async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'rime-read-json-')), 'test.sqlite');
    client = createClient({ url: `file:${file}` });
    for (const statement of JSON_MIGRATION) await client.execute(statement);
    jsonDeps = {
      db: drizzle({ client, relations: jsonRelations }),
      tables: jsonTables,
      configCtx
    };

    // Written in SQL, so each string is stored as a `text` field stores it
    for (const [id, intro] of Object.entries(STORED)) {
      await client.execute({
        sql: 'INSERT INTO `notes` (`id`, `intro`) VALUES (?, ?)',
        args: [id, intro]
      });
      await client.execute({ sql: 'INSERT INTO `memos` (`id`) VALUES (?)', args: [id] });
      await client.execute({
        sql: 'INSERT INTO `memos__versions` (`id`, `owner_id`, `intro`, `updated_at`) VALUES (?, ?, ?, 1)',
        args: [`${id}-1`, id, intro]
      });
    }
  });

  const introsById = (docs: any[]) => Object.fromEntries(docs.map((doc) => [doc.id, doc.intro]));

  test("reads on the document's row, alone and in a list", async () => {
    expect(introsById(await findManyPrototypes(jsonDeps, notes))).toEqual(READ);
    expect((await readPrototype(jsonDeps, { ...notes, id: 'plain' }))!.intro).toBe('Bonjour');
  });

  test('reads on a joined versions row, alone and in a list', async () => {
    expect(introsById(await findManyPrototypes(jsonDeps, memos))).toEqual(READ);
    expect((await readPrototype(jsonDeps, { ...memos, id: 'empty' }))!.intro).toBe('');
  });

  test('a document written through the column is stored as its JSON', async () => {
    await jsonDeps.db.insert(jsonTables.notes).values({ id: 'written', intro: document });
    const { rows } = await client.execute("SELECT intro FROM notes WHERE id = 'written'");
    expect(rows[0].intro).toBe(JSON.stringify(document));
  });
});
