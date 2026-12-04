import { junctionTarget } from './naming.server.js';
import type { DocumentRows } from '#lib/core/adapter.js';
import type { Config } from '#lib/core/config/types.js';
import type { GenericBlock, PrototypeSlug, RawDoc } from '#lib/core/prototype/types.js';
import type { ConfigContext } from '#lib/core/rime.server.js';
import { absolute } from '#lib/core/routes/util.js';
import type { Dic } from '#lib/util/types.js';
import { getTableColumns } from 'drizzle-orm';
import { flatten } from 'flat';
import { logger } from '../core/logger.server.js';
import { extractFieldName } from '../fields/tree/util.js';
import { isObjectLiteral, omit } from '../util/object.js';
import {
  baseTableName,
  tableName as buildTableName,
  childTableNames,
  joinName,
  type TableName
} from './naming.server.js';
import { databaseColumnToPath, transformDatabaseColumnsToPaths } from './columns.server.js';
import { localeOrder, mergeLocaleRows } from './locales.server.js';
import { resolvedReferencesOf } from '#lib/core/fields/util.js';

/**
 * Turns the rows a read returned into the four piles core builds a document from.
 *
 * Everything here needs `tables`: which children hang off this document, which locales branch
 * belongs to which row, which columns a branch has. Everything that does not — the empty fields,
 * the key stripping, the relation assembly, the depth walk — is in
 * `core/pipeline/build-document.server.ts`.
 */
export const createTransformHandle = <const C extends Config>(args: {
  configCtx: ConfigContext<C>;
  tables: any;
}) => {
  const { configCtx, tables } = args;

  /**
   * Merges a child row's locales branch onto it: one branch row per locale in fallback order,
   * each column from the first that holds it. Localized columns no locale has saved come back
   * `null` rather than absent, because the empty fields a read adds do not reach into a block.
   */
  const withLocalesBranch = (row: Dic, branchTable: TableName, order: string[]): Dic => {
    const merged = {
      ...mergeLocaleRows(row[branchTable] as Partial<GenericBlock>[], order),
      ...row
    };
    const localesKeys = Object.keys(getTableColumns(tables[branchTable])).filter(
      (key) => !['id', 'locale', 'ownerId'].includes(key)
    );
    return {
      ...Object.fromEntries(localesKeys.map((k) => [k, null])),
      ...merged
    };
  };

  /**
   * One raw row of a read as the four piles core builds a document from: `base` (the row's own
   * columns as document paths, localized values merged in the fallback order, its address and its
   * `_translations`),
   * `blocks` and `tree` (child rows, their locales merged), and `relations` (junction rows as
   * `relationTo`/`documentId`).
   */
  const rows = async (args: {
    doc: RawDoc;
    slug: PrototypeSlug;
    locale?: string;
    ownValuesOnly?: boolean;
  }): Promise<DocumentRows> => {
    const { slug, locale, ownValuesOnly } = args;
    const order = localeOrder(configCtx, locale, ownValuesOnly) ?? [];

    let doc: Dic = args.doc;

    // The table this document's content is in: the versions table of a versioned config, else
    // its own.
    const tableName = baseTableName(configCtx.getBySlug(slug)._versions?.slug ?? slug);
    const tableNameRelationFields = buildTableName({ owner: tableName, child: { kind: 'rels' } });
    // The addresses hang off the base row, whether or not the content is on a versions table.
    const tableNamePaths = buildTableName({ owner: baseTableName(slug), child: { kind: 'paths' } });
    const tableNameLocales = buildTableName({ owner: tableName, branch: 'locales' });

    /** Add localized fields, each from the first locale in the fallback order that holds it. */
    if (locale && tableNameLocales in tables && doc[tableNameLocales]) {
      doc = { ...mergeLocaleRows(doc[tableNameLocales], order), ...doc };
      delete doc[tableNameLocales];
      delete doc.ownerId;
    }

    /****************************************************/
    // Blocks
    /****************************************************/

    const blocksTables = childTableNames(tableName, 'blocks', tables);
    const blocks: Dic[] = blocksTables
      .flatMap((blockTable) => doc[blockTable] || [])
      .map((block: Dic) => {
        const branchTable = buildTableName({
          owner: tableName,
          child: { kind: 'blocks', name: block.type },
          branch: 'locales'
        });

        if (locale && branchTable in tables) block = withLocalesBranch(block, branchTable, order);

        return omit([branchTable], transformDatabaseColumnsToPaths(block));
      });

    /****************************************************/
    // Tree
    /****************************************************/

    const treeTables = childTableNames(tableName, 'tree', tables);
    const tree: Dic[] = treeTables
      .flatMap((treeTable) => doc[treeTable] || [])
      .sort((a: Dic, b: Dic) => a.path.localeCompare(b.path))
      .flatMap((node: Dic) => {
        try {
          const [fieldName] = extractFieldName(node.path);
          const branchTable = buildTableName({
            owner: tableName,
            child: { kind: 'tree', name: fieldName },
            branch: 'locales'
          });

          if (locale && branchTable in tables) node = withLocalesBranch(node, branchTable, order);

          return [omit([branchTable], transformDatabaseColumnsToPaths(node))];
        } catch (error) {
          // A node that cannot be read is left out, not the whole read
          logger.error(`tree node ${node.id} at ${node.path} left out of the read`, error);
          return [];
        }
      });

    /****************************************************/
    // Relations
    /****************************************************/

    const relations: Dic[] = ((doc[tableNameRelationFields] as Dic[]) || []).map((relation) =>
      resolveRelationTarget({ ...relation })
    );

    /****************************************************/
    // The document's own columns
    /****************************************************/

    // A resolved reference came back twice: the id in its column, and the referenced document
    // under `<column>__$doc`. The document carries the referenced one on the column's path;
    // nobody is null. Left alone when the read did not ask for it.
    for (const { column } of resolvedReferencesOf(configCtx.getBySlug(slug).fields)) {
      const key = joinName(column);
      if (!(key in doc)) continue;
      doc[column] = doc[key] ?? null;
      delete doc[key];
    }

    // The child tables came back on the same row; they are their own piles now. Left on, they
    // flatten into `pages__$blocks_hero.0.id` keys that survive every step to be stripped by name
    // at the very end.
    // One pass over the row: a child table's key is dropped, a column becomes its path, and a
    // JSON value — an object or an array — is flattened under it, nothing else is walked.
    const childTables = new Set<string>([
      ...blocksTables,
      ...treeTables,
      tableNameRelationFields,
      tableNamePaths
    ]);
    const base: Dic = {};
    for (const [key, value] of Object.entries(doc)) {
      if (childTables.has(key)) continue;
      if (isObjectLiteral(value) || Array.isArray(value)) {
        const path = databaseColumnToPath(key);
        for (const [flatKey, flatValue] of Object.entries(flatten<Dic, Dic>({ [key]: value }))) {
          // The column becomes its path; the keys inside the JSON value stay as written
          base[path + flatKey.slice(key.length)] = flatValue;
        }
      } else {
        base[databaseColumnToPath(key)] = value;
      }
    }

    // The document's address in the locale read: `url`, and for a page `_urlPath` and `_slug`.
    // Not `_path`, which an upload collection already names. The url is stored without its
    // origin: '/en/about' -> 'https://site.com/en/about'
    if (tableNamePaths in doc) {
      const [address] = (doc[tableNamePaths] as Dic[] | undefined) ?? [];
      base.url = address?.url ? absolute(address.url) : null;
      if (configCtx.getBySlug(slug).type === 'collection') {
        base._urlPath = address?.path ?? null;
        base._slug = address?.slug ?? null;
      }
    }

    // The locales the document has a locales row in, in the config's order: 'en,fr' -> ['fr', 'en'].
    // The default locale alone when it has none.
    if ('_translations' in base) {
      const written: string[] = base._translations?.split(',') ?? [];
      const listed = configCtx.getLocalesCodes().filter((code) => written.includes(code));
      base._translations = listed.length ? listed : [configCtx.getDefaultLocale()];
    }

    return { base, blocks, tree, relations };
  };

  return { rows };
};

/**
 * Names what a junction row points at.
 *
 * The junction has one nullable foreign key column per target collection — `pagesId`, `mediasId`
 * — and exactly one is set. That shape is the adapter's; `relationTo` and `documentId` are what
 * core reads. Null columns go with it, including the other targets'.
 */
export const resolveRelationTarget = (relation: Dic): Dic => {
  const targetKey = Object.keys(relation).find(
    (key) => junctionTarget(key) && relation[key] !== null
  );

  // No target column set: an orphan. Left as it came so core can name it in the warning.
  if (!targetKey || !relation[targetKey]) return relation;

  for (const key of Object.keys(relation)) {
    const target = junctionTarget(key);
    if (relation[key] === null) {
      delete relation[key];
    } else if (target) {
      relation.relationTo = target;
      relation.documentId = relation[key];
      delete relation[key];
    }
  }

  return relation;
};
