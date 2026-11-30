import type { VersionsTable } from '#lib/core/adapter.js';
import { normalizeQuery } from '#lib/core/pipeline/query.js';
import type { OperationQuery } from '#lib/core/pipeline/types.js';
import type { PrototypeSlug } from '#lib/core/prototype/types.js';
import type { ConfigContext } from '#lib/core/rime.server.js';
import { omit } from '#lib/util/object.js';
import type { Dic } from '#lib/util/types.js';
import { and, eq, getTableColumns, inArray } from 'drizzle-orm';
import { RimeError } from '../core/errors/index.js';
import { baseTableName, childTableNames, tableName, type TableName } from './naming.server.js';
import * as adapterUtil from './columns.server.js';
import { buildWhereParam } from './where.server.js';

/**
 * Writing a prototype's rows — insert, update, delete, and the bootstrap a singleton needs.
 *
 * The other half of `read.server.ts`; the vocabulary is written down there.
 */

/**
 * Writes a row and, when it has localized columns, its `__$$locales` half.
 *
 * Every content row goes through here. A versioned config's base row is written with
 * `insertTableRecord` directly.
 *
 * Returns the id actually written, which insertTableRecord derives from `row.id` or generates.
 */
const insertRowWithLocales = async (
  { db, tables }: Deps,
  args: {
    table: TableName;
    row: Dic;
    now: Date;
    localized: { data: Dic; isLocalized: boolean; locale?: string };
  }
): Promise<string> => {
  const id = await adapterUtil.insertTableRecord(db, tables, args.table, {
    ...args.row,
    createdAt: args.now,
    updatedAt: args.now
  });

  // A locales row says the locale was written. With nothing to say there is no row, and the
  // first write in that locale makes one — the same for a document and for a singleton's
  // bootstrap. An `id` is not a value.
  const { data, isLocalized, locale } = args.localized;
  const written = Object.entries(data).some(
    ([key, value]) => key !== 'id' && value !== null && value !== undefined
  );
  if (isLocalized && written) {
    await adapterUtil.insertTableRecord(
      db,
      tables,
      tableName({ owner: args.table, branch: 'locales' }),
      {
        ...omit(['id'], data),
        ownerId: id,
        locale: locale!
      }
    );
  }

  return id;
};

type UpdateArgs = {
  slug: string;
  versions?: VersionsTable;
  /** The base row to write. An area resolves its singleton's id before calling. */
  id: string;
  /** What goes on it. */
  data: Dic;
  /** And the content row this write also touches, when the caller named one. */
  content?: { id: string; data: Dic };
  locale?: string;
};

type Deps = {
  db: any;
  tables: Dic;
};

/**
 * Writes the rows the caller's plan names, one path for every case. Whether there is a second row
 * is settled before the call: `core/pipeline/run.server.ts` builds the plan and
 * `versionsWritePlan` refines it.
 *
 * The content row's *table* is still the adapter's to know: registration carries the versions table, and
 * where rows live is storage. Which row, and whether to touch it, is the caller's.
 *
 * Returns `{ id }`, the row it wrote. An `id` in `data` neither moves that row nor changes the
 * answer.
 */
export const updatePrototype = async (
  { db, tables }: Deps,
  { slug, id, data, content, locale, versions }: UpdateArgs
) => {
  const now = new Date();

  await writeRow({ db, tables }, { table: baseTableName(slug), recordId: id, data, locale, now });

  if (content) {
    // `versions!` — a plan names a content row only for a prototype that has one, and registration
    // answered with the versions table for exactly those.
    await writeRow(
      { db, tables },
      {
        table: baseTableName(versions!.slug),
        recordId: content.id,
        data: content.data,
        locale,
        now
      }
    );
  }

  return { id };
};

/** One row and its locales, which is what both halves of an update come down to. */
const writeRow = async (
  { db, tables }: Deps,
  args: { table: TableName; recordId: string; data: Dic; locale?: string; now: Date }
) => {
  const { table, recordId, data, locale, now } = args;
  const localesTable = tableName({ owner: table, branch: 'locales' });

  // The row is addressed by `recordId`: an `id` or `ownerId` in the data would move it.
  const { mainData, localizedData, isLocalized } = adapterUtil.prepareSchemaData(
    omit(['id', 'ownerId'], data),
    { tables, mainTableName: table, localesTableName: localesTable, locale }
  );

  await adapterUtil.updateTableRecord(db, tables, table, {
    recordId,
    data: { ...mainData, updatedAt: now }
  });

  if (isLocalized) {
    await adapterUtil.upsertLocalizedData(db, tables, localesTable, {
      ownerId: recordId,
      data: localizedData,
      locale: locale!
    });
  }
};

/**
 * Sets columns on every row of this prototype's own table that `query` matches.
 *
 * A primitive: a table, a filter, a patch. It writes exactly the columns it is given — no
 * `updatedAt`, no children — because the callers that want a bulk column write want the rows left
 * otherwise alone. Its callers demote a document's other content rows, flag an autosave and
 * write the edit lock, and none may move `updatedAt`: versions are pruned by it, so touching it
 * here would re-order which rows survive.
 *
 * With `locale`, a localized column lands on the `__$$locales` branch instead — resolved by
 * `prepareSchemaData`, the same split every other write goes through, so a caller says "set this
 * field" without knowing which of the two tables it is in.
 *
 * It goes through `buildWhereParam`, so the filter is the same REST-shaped query every other
 * operation takes rather than a second dialect.
 */
export const updateWherePrototype = async (
  { db, tables, configCtx }: DepsWithConfig,
  {
    slug,
    query,
    data,
    locale
  }: { slug: PrototypeSlug; query: OperationQuery; data: Dic; locale?: string }
): Promise<void> => {
  const table = baseTableName(slug);
  const localesTable = tableName({ owner: table, branch: 'locales' });
  const where = buildWhereParam({
    query: normalizeQuery(query),
    slug,
    locale,
    db,
    tables,
    configCtx
  });
  // `false` (an empty and/or) or nothing at all would reach drizzle as "no WHERE": every row
  if (!where) {
    throw new RimeError(RimeError.OPERATION_ERROR, `refusing to update every row of "${slug}"`);
  }

  const { mainData, localizedData, isLocalized } = adapterUtil.prepareSchemaData(data, {
    tables,
    mainTableName: table,
    localesTableName: localesTable,
    locale
  });

  if (Object.keys(mainData).length) {
    await db.update(tables[table]).set(mainData).where(where);
  }

  if (isLocalized && Object.keys(localizedData).length) {
    // The branch is keyed by its owner, so the rows to touch are the ones this filter matched.
    //
    // An update, never an upsert: `upsertLocalizedData` would insert a locales row for a document
    // that has none yet, and a caller runs during reads.
    const owners = await db.select({ id: tables[table].id }).from(tables[table]).where(where);
    const ownerIds = (owners as { id: string }[]).map((owner) => owner.id);

    if (ownerIds.length) {
      const branch = tables[localesTable];
      await db
        .update(branch)
        .set(localizedData)
        .where(and(inArray(branch.ownerId, ownerIds), eq(branch.locale, locale!)));
    }
  }
};

/**
 * Writes a new document: the rows the plan names.
 *
 * The insert half of `updatePrototype`, and it reads the same way: the caller says which rows this
 * write touches, and this executes. Where a versioned config's `$root()` fields go is
 * `versionsWritePlan`'s statement, made before the call.
 *
 * `contentId` names the row the content landed on — the versions row when there is one, the base row
 * otherwise — which is what the caller hangs blocks, tree nodes and relations off.
 */
export const insertPrototype = async (
  { db, tables }: Deps,
  { slug, data, content, locale, versions }: InsertArgs
): Promise<{ id: string; contentId: string }> => {
  const now = new Date();

  if (versions) {
    // The base row has no columns for the content, so a plan naming no content half would write
    // half a document and hang its children off the base row. Loud, rather than silently wrong.
    if (!content) {
      throw new RimeError(
        RimeError.OPERATION_ERROR,
        `insert on "${slug}" names no content row, and its content lives on "${versions.slug}"`
      );
    }

    const docId = await adapterUtil.insertTableRecord(db, tables, baseTableName(slug), {
      createdAt: now,
      updatedAt: now,
      ...data
    });

    const contentTable = baseTableName(versions.slug);

    const { mainData, localizedData, isLocalized } = adapterUtil.prepareSchemaData(content.data, {
      tables,
      mainTableName: contentTable,
      localesTableName: tableName({ owner: contentTable, branch: 'locales' }),
      locale
    });

    const contentId = await insertRowWithLocales(
      { db, tables },
      {
        table: contentTable,
        row: { ...mainData, id: adapterUtil.generatePK(), ownerId: docId },
        now,
        localized: { data: localizedData, isLocalized, locale }
      }
    );

    return { id: docId, contentId };
  }

  const docId = data.id || adapterUtil.generatePK();
  const table = baseTableName(slug);

  const { mainData, localizedData, isLocalized } = adapterUtil.prepareSchemaData(data, {
    tables,
    mainTableName: table,
    localesTableName: tableName({ owner: table, branch: 'locales' }),
    locale
  });

  await insertRowWithLocales(
    { db, tables },
    {
      table,
      row: { id: docId, ...mainData },
      now,
      localized: { data: localizedData, isLocalized, locale }
    }
  );

  // No versions: the content is on the base row, the one children hang off.
  return { id: docId, contentId: docId };
};

/**
 * Deletes the document's base row by id and answers the id. Its blocks, tree rows, junction rows,
 * locales rows, addresses and versions go with it through `ON DELETE CASCADE`, which needs
 * foreign keys on (connect.server.ts). Throws NOT_FOUND when no row has that id.
 */
export const deletePrototype = async (
  { db, tables }: Deps,
  { slug, id }: { slug: string; id: string }
): Promise<string | undefined> => {
  const table = tables[baseTableName(slug)];
  const docs = await db.delete(table).where(eq(table.id, id)).returning();

  if (!docs || !Array.isArray(docs) || !docs.length) throw new RimeError(RimeError.NOT_FOUND);

  return docs[0].id;
};

/**
 * Copies one row of `slug`'s table with everything that hangs off it, each copy under a new id:
 * the row and its locales rows, then each block and tree row with its locales rows, then its
 * relation rows. `data` is written on the copied row, which is stamped as created now.
 *
 * ```ts
 * copyPrototype(deps, { slug: '$pages__versions', id: 'v1', data: { status: 'draft' } });
 * // { id: 'v2', rowIds: { b1: 'b7', r1: 'r4' } }: each row of v2 by the row of v1 it copies
 * ```
 */
export const copyPrototype = async (
  { db, tables }: Deps,
  { slug, id, data = {} }: { slug: string; id: string; data?: Dic }
): Promise<{ id: string; rowIds: Record<string, string> }> => {
  const table = baseTableName(slug);
  const [row] = await db.select().from(tables[table]).where(eq(tables[table].id, id));
  if (!row) throw new RimeError(RimeError.NOT_FOUND, `no row ${id} to copy in ${slug}`);

  const copyId = adapterUtil.generatePK();
  const now = new Date();
  await db.insert(tables[table]).values({
    ...row,
    ...adapterUtil.transformDataToSchema(data, getTableColumns(tables[table])),
    id: copyId,
    createdAt: now,
    updatedAt: now
  });
  await copyOwnedRows({ db, tables }, tableName({ owner: table, branch: 'locales' }), {
    [id]: copyId
  });

  const rowIds: Record<string, string> = {};
  const children = [
    ...childTableNames(table, 'blocks', tables),
    ...childTableNames(table, 'tree', tables),
    tableName({ owner: table, child: { kind: 'rels' } })
  ];
  for (const child of children) {
    const copied = await copyOwnedRows({ db, tables }, child, { [id]: copyId });
    await copyOwnedRows({ db, tables }, tableName({ owner: child, branch: 'locales' }), copied);
    Object.assign(rowIds, copied);
  }

  return { id: copyId, rowIds };
};

/**
 * Copies the rows of `table` owned by a key of `owners`, each under a new id and owned by that
 * key's value. Answers the id of each copy by the id of its original. A table the schema does not
 * have copies nothing.
 */
const copyOwnedRows = async (
  { db, tables }: Deps,
  table: TableName,
  owners: Record<string, string>
): Promise<Record<string, string>> => {
  const copied: Record<string, string> = {};
  if (!(table in tables) || !Object.keys(owners).length) return copied;

  const rows: Dic[] = await db
    .select()
    .from(tables[table])
    .where(inArray(tables[table].ownerId, Object.keys(owners)));

  const copies = rows.map((row) => {
    copied[row.id] = adapterUtil.generatePK();
    return { ...row, id: copied[row.id], ownerId: owners[row.ownerId] };
  });

  // In batches: SQLite caps how many values one statement binds
  for (let start = 0; start < copies.length; start += 100) {
    await db.insert(tables[table]).values(copies.slice(start, start + 100));
  }

  return copied;
};

/**
 * Brings a singleton's row into being if it is not already there. Boot only.
 *
 * Deliberately not an `insert`: it takes no data beyond the initial document, and a second call
 * does nothing. That shape is what lets a singleton have no create at all while its one row still
 * comes from somewhere. It answers the row the document's children hang off when it wrote one,
 * `null` when the row was there.
 */
export const ensurePrototypeExists = async (
  { db, tables }: Deps,
  { slug, initial, locale, versions }: EnsureExistsArgs
): Promise<{ contentId: string } | null> => {
  const table = baseTableName(slug);
  const [existing] = await db.select({ id: tables[table].id }).from(tables[table]);

  if (existing) return null;

  const now = new Date();

  if (versions) {
    const docId = await adapterUtil.insertTableRecord(db, tables, table, {
      createdAt: now,
      updatedAt: now
    });

    const contentTable = baseTableName(versions.slug);

    const { mainData, localizedData, isLocalized } = adapterUtil.prepareSchemaData(initial, {
      tables,
      mainTableName: contentTable,
      localesTableName: tableName({ owner: contentTable, branch: 'locales' }),
      locale
    });

    const contentId = await insertRowWithLocales(
      { db, tables },
      {
        table: contentTable,
        row: { ...mainData, ownerId: docId },
        now,
        localized: { data: localizedData, isLocalized, locale }
      }
    );

    return { contentId };
  }

  const localesTable = tableName({ owner: table, branch: 'locales' });

  const { mainData, localizedData, isLocalized } = adapterUtil.prepareSchemaData(initial, {
    tables,
    mainTableName: table,
    localesTableName: localesTable,
    locale
  });

  const contentId = await insertRowWithLocales(
    { db, tables },
    {
      table,
      row: mainData,
      now,
      localized: { data: localizedData, isLocalized, locale }
    }
  );

  return { contentId };
};

type InsertArgs = {
  versions?: VersionsTable;
  slug: string;
  data: Dic;
  /** No `id`: the row does not exist yet. See `Adapter.insert`. */
  content?: { data: Dic };
  locale?: string;
};

type EnsureExistsArgs = {
  versions?: VersionsTable;
  slug: string;
  /**
   * The document to write, already shaped as a first document: `initialVersion` publishes it when
   * the prototype has drafts. This module writes it and asks nothing about what is in it.
   */
  initial: Dic;
  locale?: string;
};

/**
 * `updateWhere` alone reaches `buildWhereParam`, which is typed against the generated schema
 * rather than against `Dic`. Confining the looseness to the one operation that needs it beats
 * widening `Deps` for everything.
 */
type DepsWithConfig = { db: any; tables: any; configCtx: ConfigContext };
