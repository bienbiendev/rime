import type { BuiltArea, BuiltCollection } from '#lib/core/config/types.js';
import type { OperationQuery } from '#lib/core/pipeline/types.js';
import type { GenericBlock, PrototypeSlug, RawDoc, TreeBlock } from '#lib/core/prototype/types.js';
import type { BeforeOperationRelation, RelationRow } from '#lib/fields/relation/index.js';
import type { Dic, WithOptional, WithRequired } from '#lib/util/types.js';

/**
 * What an adapter does to a project outside a request. `$adapter.hooks` carries them; `rime init`,
 * which runs before a config exists, and `rime clear`, which loads none, import them from `module`.
 */
export type AdapterHooks = {
  /** The module these hooks are imported from: `'rimecms/adapter-sqlite/hooks'`. */
  module: string;
  /** `rime init`: writes the adapter's files, and answers what the starter config and the install need. */
  init(args: { name: string; bun: boolean }): Promise<AdapterInit>;
  /** Dev boot, before codegen: the adapter's files are in place, or it throws saying what to run. */
  boot(): Promise<void>;
  /** `rime clear`: removes the adapter's files, and answers which it removed. */
  clear(): Promise<string[]>;
};

export type AdapterInit = {
  /** The `$adapter` of the starter config `rime init` writes when there is none. */
  config: { import: string; call: string };
  /** Installed with rime's own packages, unless `--skip-install`. */
  dependencies: string[];
  devDependencies: string[];
};

/**
 * What core requires of a database adapter.
 *
 * The rule that decides what may appear below: **every argument and return type is something core
 * can name**. Slugs, documents, blocks, relations, queries, locales. No tables, no columns, no
 * drizzle. A method that cannot be phrased that way is work on the wrong side of the line — a
 * parameter like `parentSlug: TableName`, naming a slug and carrying a table, is the tell.
 *
 * The escape hatch is deliberately **not** here. `rime.adapter.db` is for consumers who need to
 * drop to SQL; core must not use it.
 * See `SqliteAdapter` in adapter-sqlite/index.server.ts for the full concrete surface.
 */
export interface Adapter {
  /**
   * Register a prototype. Boot only — see core/boot.server.ts.
   *
   * The adapter resolves its base, versions, children and branches once here, rather than working
   * them out from a slug on every request, and refuses loudly if the tables are not there.
   */
  registerPrototype(config: BuiltArea | BuiltCollection): void;

  /** The handle for a registered prototype. */
  collection(slug: string): CollectionHandle;

  /** The handle for a registered area. */
  area(slug: string): AreaHandle;

  /**
   * The handle for the table holding a prototype's content — its versions table where it has one,
   * its own otherwise.
   *
   * The table half of `contentOwnerId`: that names the row, this names what the row is in. For a
   * write that sets columns on wherever the content is and does not care which kind of prototype
   * that turned out to be — which is why it answers `BaseHandle` rather than one of the two above.
   *
   * Only the registry can answer it. A versioned area's versions table is registered as a
   * *collection*, so the kind a caller starts from does not survive the hop, and the config says
   * which slug but not which handle.
   */
  contentOwner(slug: string): BaseHandle;

  /**
   * The handle for a table a feature declared — see `TableDeclaration`.
   *
   * Separate from the two above because a declared table is not a prototype: no fields, no
   * pipeline, no access rules, no empty fields to add. Three verbs and a flat filter,
   * because whoever declared it already knows its columns and there is nothing to resolve
   * against a config.
   */
  table(slug: string): TableHandle;

  blocks: BlocksHandle;
  tree: TreeHandle;
  relations: RelationsHandle;
  paths: PathsHandle;
  transform: TransformHandle;
  auth: AuthHandle;
}

/**
 * What every prototype handle carries, whatever kind it is.
 *
 * `slug` and `config` are what it was registered with; `versions` is where this config's content
 * lives when that is not its own row.
 */
export interface BaseHandle {
  readonly slug: string;
  readonly config: BuiltArea | BuiltCollection;
  /** Where this config's content lives, when not on its own row — `config._versions`. */
  readonly versions?: VersionsTable;

  findMany(args?: {
    select?: string[];
    query?: OperationQuery;
    sort?: string;
    limit?: number;
    offset?: number;
    locale?: string;
    /** See `find`. */
    ownValuesOnly?: boolean;
    /**
     * The resolved references to join, by document path. Absent, every one; `select` narrows
     * further. A read hands down the ones its reader may see, so a join is never made for a
     * field the pipeline goes on to drop.
     */
    resolve?: string[];
    /**
     * Per document, which content row — see `find`. Filters the list as well as picking rows:
     * `query` is checked on each document's newest row among those `content` allows, the row it
     * shows.
     */
    content?: OperationQuery;
  }): Promise<RawDoc[]>;

  /**
   * Sets columns on every row this prototype owns that `query` matches.
   *
   * The bulk half of `update`: no pipeline, no children, and it writes exactly the columns given
   * — `updatedAt` included only if the caller passes it. For a filter that names many rows and a
   * patch that names one column, which `update` cannot express without a read and a write per row.
   *
   * With `locale`, a localized column lands on the localized half instead. The caller names a
   * field and a locale; which table that is, is the adapter's business.
   */
  updateWhere(args: { query: OperationQuery; data: Dic; locale?: string }): Promise<void>;
}

/**
 * What the adapter can do to one registered **collection**.
 *
 * Many documents, addressed by id: `find`, `update` and `delete` each take one, and `insert` makes
 * a new one. That is the whole difference from an area, and the type says it — an `AreaHandle` has
 * no `insert` and no `delete` to reach for.
 */
export interface CollectionHandle extends BaseHandle {
  /**
   * One document, merged with the version it should show. `undefined` when nothing matches — the
   * caller decides whether that is a 404.
   */
  find(args: {
    id: string;
    select?: string[];
    locale?: string;
    /**
     * The locale's own rows and nothing else: a field the locale has not written stays empty
     * instead of reading from the other locales, in the order the config gives. What a copy from
     * one row to another reads.
     */
    ownValuesOnly?: boolean;
    /** See `findMany`. */
    resolve?: string[];
    /**
     * Narrows which content row this read means, for a config that has one. The newest when
     * omitted, which is what "the content of this document" means with nothing else said.
     *
     * The caller builds this filter (`versionsReadQuery`); the adapter applies it.
     */
    content?: OperationQuery;
  }): Promise<RawDoc | undefined>;

  /**
   * How many documents `findMany` lists for the same `query`, `content` and `locale`, before any
   * `limit` or `offset`: one per document, however many version rows it has.
   */
  count(args?: {
    query?: OperationQuery;
    content?: OperationQuery;
    locale?: string;
  }): Promise<number>;

  /**
   * Makes a document. The difference from `update` is the one an insert has by definition:
   * `content` carries no `id`, because the row does not exist yet — the adapter makes it and
   * answers with it.
   *
   * A versioned config **requires** `content`. Its base row has no columns for the content, so a
   * plan naming no content half would write half a document and hang its blocks off the wrong row;
   * the adapter refuses instead.
   *
   * Returns the document's id and `contentId` — the row its content landed on, which is what its
   * blocks, tree nodes and relations hang off. The two are the same when the config is not
   * versioned.
   */
  insert(args: {
    data: Dic;
    content?: { data: Dic };
    locale?: string;
  }): Promise<{ id: string; contentId: string }>;

  /**
   * Copies one row as stored, with everything that hangs off it: its locales rows, its block and
   * tree rows with theirs, and its relation rows. Each copy gets a new id, and `data` is written
   * on the copied row. A new version is made this way, from the version it starts from.
   *
   * Answers the copy's id, and the id of each row copied under it by the id of its original.
   */
  copy(args: { id: string; data?: Dic }): Promise<{ id: string; rowIds: Record<string, string> }>;

  /**
   * Writes the rows a write plan names: the document's own row always, and the content row when
   * the caller names one.
   *
   * The caller decides which rows this write touches: `pipeline/run.server.ts` builds the plan and
   * `versionsWritePlan` refines it. The adapter executes the plan.
   */
  update(args: {
    id: string;
    data: Dic;
    content?: { id: string; data: Dic };
    locale?: string;
  }): Promise<{ id: string }>;

  /** Removes one document and the rows that hang off it. Answers the removed document's id. */
  delete(args: { id: string }): Promise<string | undefined>;
}

/**
 * What the adapter can do to one registered **area**.
 *
 * Exactly one document, so nothing here takes an id — the handle resolves which row it is. There
 * is no `insert` and no `delete`: not switched off, absent. `ensureExists` is the consequence, and
 * it is boot's: the row has to be there before a request can read it.
 */
export interface AreaHandle extends BaseHandle {
  /** The document, merged with the version it should show. See `CollectionHandle.find`. */
  find(args?: {
    select?: string[];
    locale?: string;
    /** See `CollectionHandle.find`. */
    ownValuesOnly?: boolean;
    /** See `CollectionHandle.findMany`. */
    resolve?: string[];
    content?: OperationQuery;
  }): Promise<RawDoc | undefined>;

  /** Writes the rows a write plan names. See `CollectionHandle.update`. */
  update(args: {
    data: Dic;
    content?: { id: string; data: Dic };
    locale?: string;
  }): Promise<{ id: string }>;

  /**
   * Boot only. Writes the row if absent, and answers the row its children hang off — the version
   * row when there is one. `null`, and nothing written, when the row was there.
   */
  ensureExists(args: { initial: Dic; locale?: string }): Promise<{ contentId: string } | null>;
}

/**
 * What the adapter does to one document's block rows. Each verb answers `true` once written and
 * throws on a failure.
 *
 * `parentSlug` is the slug that owns the children: the prototype's versions slug
 * (`config._versions.slug`) when it has one, its own slug otherwise. `pipeline/run.server.ts`
 * resolves it.
 */
export interface BlocksHandle {
  create(args: {
    parentSlug: PrototypeSlug;
    block: WithOptional<GenericBlock, 'id'>;
    ownerId: string;
    locale?: string;
  }): Promise<boolean>;
  update(args: {
    parentSlug: PrototypeSlug;
    block: GenericBlock;
    locale?: string;
  }): Promise<boolean>;
  delete(args: { parentSlug: PrototypeSlug; block: GenericBlock }): Promise<boolean>;
}

/**
 * What the adapter does to one document's tree rows, each addressed by its `path`. See
 * `BlocksHandle`.
 */
export interface TreeHandle {
  create(args: {
    parentSlug: PrototypeSlug;
    block: WithOptional<WithRequired<TreeBlock, 'path'>, 'id'>;
    ownerId: string;
    locale?: string;
  }): Promise<boolean>;
  update(args: {
    parentSlug: PrototypeSlug;
    block: WithRequired<TreeBlock, 'path'>;
    locale?: string;
  }): Promise<boolean>;
  delete(args: {
    parentSlug: PrototypeSlug;
    block: WithRequired<TreeBlock, 'path'>;
  }): Promise<boolean>;
}

/**
 * What the adapter does to one document's relation rows. Each write answers `true` once written
 * and throws on a failure. See `BlocksHandle` for `parentSlug`.
 */
export interface RelationsHandle {
  create(args: {
    parentSlug: PrototypeSlug;
    ownerId: string;
    relations: BeforeOperationRelation[];
  }): Promise<boolean>;
  update(args: { parentSlug: PrototypeSlug; relations: RelationRow[] }): Promise<boolean>;
  delete(args: { parentSlug: PrototypeSlug; relations: RelationRow[] }): Promise<boolean>;
  deleteFromPaths(args: {
    parentSlug: PrototypeSlug;
    ownerId: string;
    paths: string[];
    locale?: string;
  }): Promise<boolean>;
  getAll(args: {
    parentSlug: PrototypeSlug;
    ownerId: string;
    locale?: string;
  }): Promise<RelationRow[]>;
  /** The ids, among these, that name no document of `relationTo`. */
  missing(args: { relationTo: PrototypeSlug; ids: string[] }): Promise<string[]>;
}

/**
 * A page's address in one locale, as a config with `$url` stores it. An area's row holds its slug,
 * with no parent.
 *
 * ```
 * { ownerId: 'web', locale: 'en', slug: 'web', path: 'services/web', url: '/en/services/web' }
 * { ownerId: 'i1', locale: 'en', slug: 'infos', path: 'infos', url: '/en/about' }
 * ```
 *
 * `locale` is `''` when the config has no localization. `path` is the slugs from the top page down
 * to this one; the adapter keeps it in step when a slug changes or a page moves. `url` has no
 * origin: a document's `url` is `absolute(url)`.
 */
export type PathRow = {
  ownerId: string;
  locale: string;
  slug: string;
  path: string;
  url: string | null;
};

/**
 * The addresses of a collection's pages, and of an area. Every verb names one page; the pages
 * under it follow.
 */
export interface PathsHandle {
  /** One row per locale for a new page, under its parent's row in each locale. */
  insert(args: {
    slug: PrototypeSlug;
    ownerId: string;
    parentId: string | null;
    rows: { locale: string; slug: string }[];
  }): Promise<PathRow[]>;
  /** The page's rows, in every locale unless one is given. */
  get(args: { slug: PrototypeSlug; ownerId: string; locale?: string }): Promise<PathRow[]>;
  /** A new slug in one locale. Answers the row with its new path. */
  setSlug(args: {
    slug: PrototypeSlug;
    ownerId: string;
    locale: string;
    value: string;
  }): Promise<PathRow | undefined>;
  /**
   * Under another parent, or at the top, with the slug it takes there in each of its locales:
   * `{ en: 'team', fr: 'equipe' }`. Answers the page's rows.
   */
  moveUnder(args: {
    slug: PrototypeSlug;
    ownerId: string;
    parentId: string | null;
    slugs: Record<string, string>;
  }): Promise<PathRow[]>;
  /** The pages directly under this one, in any locale. */
  children(args: { slug: PrototypeSlug; ownerId: string }): Promise<string[]>;
  /** The row at `path` and, with `withDescendants`, every row below it, in one locale. */
  under(args: {
    slug: PrototypeSlug;
    locale: string;
    path: string;
    withDescendants?: boolean;
  }): Promise<PathRow[]>;
  /** The slugs the children of `parentId` hold in `locale`, or of the top pages when it is null. */
  siblingSlugs(args: {
    slug: PrototypeSlug;
    locale: string;
    parentId: string | null;
  }): Promise<string[]>;
  /** The documents of the collection with no row in `locale` yet. */
  missingOwners(args: { slug: PrototypeSlug; locale: string }): Promise<string[]>;
  /** New urls, in one transaction. */
  setUrls(args: {
    slug: PrototypeSlug;
    rows: { ownerId: string; locale: string; url: string }[];
  }): Promise<void>;
}

export interface TransformHandle {
  /**
   * The rows one document is stored across, unflattened and grouped by what they are.
   *
   * Three things, and each of them needs a table: resolving which tables hang off this document,
   * merging each locales branch, and turning column names back into document paths.
   *
   * `buildDocument` in `core/pipeline/build-document.server.ts` takes it from here — adding the
   * empty fields, keeping the bookkeeping the caller asked for, and assembling relations into
   * document properties are core's, and none of them needs a table.
   */
  rows(args: {
    doc: RawDoc;
    slug: PrototypeSlug;
    locale?: string;
    /** See `CollectionHandle.find`. */
    ownValuesOnly?: boolean;
  }): Promise<DocumentRows>;
}

/**
 * One document's storage rows, in core's vocabulary. No table names leave the adapter.
 */
export type DocumentRows = {
  /**
   * The document's own columns: flat, keyed by document path, with the locales branch merged in
   * and every child table's key removed. On a localized config read in a locale, also
   * `_translations`: the locales the document has been saved in, in config order.
   *
   * Flat because the column-to-path rule (`__` separates path segments) is the adapter's, and
   * applying it needs the flattened keys. Core unflattens once, at the end.
   */
  base: Dic;
  /** Block rows, keyed by document path, each carrying its own `path`, `position` and `type`. */
  blocks: Dic[];
  /** Tree rows, same shape, ordered by `path`. */
  tree: Dic[];
  /**
   * Junction rows, each with `relationTo` and `documentId` resolved off whichever foreign key
   * column was set. A row with neither is an orphan; core warns and drops it.
   */
  relations: Dic[];
};

/**
 * Read and write one table a feature declared.
 *
 * `where` is a flat map of column to value, ANDed. Not `OperationQuery`: that resolves paths
 * against a prototype's fields, handles localized columns and relation properties, and a declared
 * table has none of those. A feature that declared a table knows its columns, so there is nothing
 * to resolve.
 *
 * `update` and `delete` **refuse an empty `where`**. A filter that matches everything is never
 * what a caller meant, and drizzle's `and()` of nothing is `undefined`, which is a statement with
 * no `WHERE` clause at all.
 */
export interface TableHandle {
  /** Rows matching every condition, all columns unless `select` names some. */
  find(args?: { where?: Dic; select?: string[]; limit?: number }): Promise<Dic[]>;
  update(args: { where: Dic; data: Dic }): Promise<void>;
  delete(args: { where: Dic }): Promise<void>;
}

/**
 * Better-auth's own database adapter, and nothing else.
 *
 * Reads of a collection's rows are `collection(slug).findMany`; reads and writes of Better-auth's
 * own tables are `table(slug)`, since those are declared tables.
 *
 * **Better-auth's admin API cannot stand in for the latter.** `listUsers`, `setRole` and
 * `removeUser` all sit behind `adminMiddleware`, and the reads and writes of
 * `core/auth/better-auth-tables.server.ts` run where no admin session exists: `hasAuthUser` gates
 * the init route, which only runs when there is no user at all; `setAuthUserRole` promotes the
 * first signup; and `deleteAuthUser` rolls back a failed one, which `removeUser` refuses outright
 * with `YOU_CANNOT_REMOVE_YOURSELF`. After an auth document is deleted, `deleteAuthUser` and
 * `deleteAuthApiKey` remove its twin whoever the caller is.
 */
export interface AuthHandle {
  /** The Better-auth database adapter. Opaque to core, which only hands it to Better-auth. */
  betterAuthAdapter: unknown;
}

export type WritePlan = {
  /** What goes on the prototype's own row. */
  data: Dic;
  /**
   * The content row this write also touches, when it is not the base row.
   *
   * `id` is absent on an **insert**, where there is no row yet: the adapter creates it and answers
   * with its id. Present on an update, which names the row it means.
   */
  content?: { id?: string; data: Dic };
};

/**
 * A versions table, as the feature that owns it describes it.
 *
 * Only `slug`: it is what the schema needs.
 */
export type VersionsTable = {
  /**
   * The versions table's own slug — `$pages__versions`. In slug space, never a table name: what a slug
   * is called in the database is the adapter's business, and it maps.
   */
  slug: string;
};

/**
 * What a column holds. `timestamp` and `timestampMs` are two storage formats, epoch seconds and
 * epoch milliseconds; better-auth's own tables use both.
 */
export type ColumnType =
  'text' | 'integer' | 'real' | 'boolean' | 'timestamp' | 'timestampMs' | 'json';

export type ColumnDeclaration = {
  /** The document-side name. The adapter derives the stored column name from it. */
  name: string;
  type: ColumnType;
  primary?: boolean;
  notNull?: boolean;
  unique?: boolean;
  /** Written into the schema as the column's `DEFAULT`, so only a literal. */
  defaultValue?: string | number | boolean;
  /**
   * A foreign key onto a declared table, named by its slug (`$authUsers`).
   *
   * `column` defaults to `id` and `onDelete` to `cascade`.
   * A declaration may point at its own `table`: a directory's parent is a directory, which is the
   * one shape a prototype's own fields never produce.
   */
  references?: { table: string; column?: string; onDelete?: 'cascade' | 'set null' };
};

/**
 * A table that belongs to a feature rather than to a prototype, in core's terms: better-auth's
 * four, the api-key store. A prototype's table comes from its fields; this covers the rest.
 *
 * No drizzle here, and no SQL: a declaration says what the storage *is*, and the adapter decides
 * how to spell it. That is the line `Adapter` draws too, so a second adapter can satisfy it.
 */
export type TableDeclaration = {
  /**
   * The table's slug, `$authUsers`. A leading `$` marks it rime-derived and is optional:
   * `authTwoFactor` names `auth_two_factor` the same way.
   *
   * It is an identifier, not a table name: the adapter maps it to both the name the schema exports
   * it under and the name it has in the database.
   */
  slug: string;
  columns: ColumnDeclaration[];
};
