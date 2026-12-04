import { pathToDatabaseColumn, ROW_ADDRESS } from './columns.server.js';
import type { GenericTable } from './types.server.js';
import type { NodeStorage } from '#lib/core/fields/builders/field-builder.js';
import type { FormFieldBuilder } from '#lib/core/fields/builders/form-field-builder.js';
import { getFieldAtPath, resolvedReferencesOf } from '#lib/core/fields/util.js';
import { getColumns, sql, type SQL } from 'drizzle-orm';
import { isRelationField } from '#lib/fields/relation/index.js';
import type { BuiltArea, BuiltCollection } from '#lib/types.js';
import type { Dic } from '#lib/util/types.js';
import {
  baseTableName,
  childTableNames,
  joinName,
  tableName,
  type TableName
} from './naming.server.js';

/** What a joined target is projected to, beside its `id`: whatever of these its table has. */
const JOINED_COLUMNS = ['name', 'email', 'title', 'filename'];

/**
 * The `with` joining each resolved reference's target onto this table's rows.
 *
 * `table` is the base or the content table. A versioned config keeps its `$root()` references
 * on the first and the rest on the second, so each table is asked only for its own. With a
 * `select`, only the selected ones.
 */
export const resolvedReferenceJoins = (args: {
  table: TableName;
  tables: Dic;
  config: BuiltCollection | BuiltArea;
  select?: string[];
  /** The references to join at all, by path; every one when absent. */
  resolve?: string[];
}): Dic => {
  const { table, tables, config, select, resolve } = args;
  const isBase = table === baseTableName(config.slug);
  const withParam: Dic = {};

  for (const reference of resolvedReferencesOf(config.fields)) {
    if (config._versions && reference.root !== isBase) continue;
    if (select?.length && !select.includes(reference.path)) continue;
    if (resolve && !resolve.includes(reference.path)) continue;

    const target = tables[baseTableName(reference.to)];
    if (!target) continue;

    const targetColumns = Object.keys(getColumns(target));
    const columns = ['id', ...JOINED_COLUMNS.filter((column) => targetColumns.includes(column))];
    withParam[joinName(reference.column)] = {
      columns: Object.fromEntries(columns.map((column) => [column, true]))
    };
  }

  return withParam;
};

/** What a read of a page's address asks for: `url`, `_urlPath` and `_slug`, or all of the page. */
const ADDRESS_PATHS = ['url', '_urlPath', '_slug'];

/**
 * The document's row in its paths table, in the locale read, when its config has `$url`. A
 * document has a row in every locale, so there is no fallback to resolve.
 *
 * ```ts
 * pathsJoin({ base: 'pages', tables, locale: 'en' })
 * // { 'pages__$paths': { where: { locale: 'en' }, columns: { slug: true, path: true, url: true } } }
 * ```
 */
export const pathsJoin = (args: {
  base: TableName;
  tables: Dic;
  locale?: string;
  select?: string[];
}): Dic => {
  const { base, tables, locale, select } = args;
  const paths = tableName({ owner: base, child: { kind: 'paths' } });
  if (!(paths in tables)) return {};
  if (select?.length && !select.some((path) => ADDRESS_PATHS.includes(path))) return {};
  return {
    [paths]: { where: { locale: locale ?? '' }, columns: { slug: true, path: true, url: true } }
  };
};

/**
 * The `SELECT` of the locales in which the branch rows of `owners` hold a value, or nothing when
 * the branch has no value column. `''` and `NULL` are not values: a read falls back on them.
 */
const writtenLocales = (branch: GenericTable, owners: SQL): SQL[] => {
  const values = Object.entries(getColumns(branch))
    .filter(([key]) => !ROW_ADDRESS.includes(key))
    .map(([, column]) => sql`coalesce(${column}, '') <> ''`);
  if (!values.length) return [];
  return [
    sql`SELECT ${branch.locale} FROM ${branch}
      WHERE ${branch.ownerId} IN (${owners}) AND (${sql.join(values, sql` OR `)})`
  ];
};

/**
 * The `extras` of a read of `table` that answer `_translations`: the locales its row is written
 * in, comma-separated in no set order, in one subquery. The default locale alone when it has
 * nothing localized written. `undefined` without localization, and under a `select` that does not
 * name it.
 *
 * ```ts
 * translationsExtras({ table: 'posts', tables, defaultLocale: 'fr' })
 * // { _translations: (owner) => sql`coalesce((SELECT group_concat(locale) FROM (…)), 'fr')` }
 * // a post written in fr and en -> 'en,fr'; a post with no localized value -> 'fr'
 * ```
 */
export const translationsExtras = (args: {
  table: TableName;
  tables: Dic;
  /** `configCtx.getDefaultLocale()`: `undefined` without localization. */
  defaultLocale?: string;
  select?: string[];
}) => {
  const { table, tables, defaultLocale, select } = args;
  if (!defaultLocale) return undefined;
  if (select?.length && !select.includes('_translations')) return undefined;

  const branchOf = (name: TableName) => tables[tableName({ owner: name, branch: 'locales' })];
  const children = [
    ...childTableNames(table, 'blocks', tables),
    ...childTableNames(table, 'tree', tables),
    tableName({ owner: table, child: { kind: 'rels' } })
  ].filter((name) => name in tables);

  return {
    _translations: (owner: GenericTable) => {
      const parts: SQL[] = branchOf(table) ? writtenLocales(branchOf(table), sql`${owner.id}`) : [];
      for (const name of children) {
        const child = tables[name];
        // A localized list or relation: each row is in one locale
        if ('locale' in getColumns(child)) {
          parts.push(sql`SELECT ${child.locale} FROM ${child}
            WHERE ${child.ownerId} = ${owner.id} AND ${child.locale} IS NOT NULL`);
        }
        // The localized fields of a row, in the row's own locales branch
        if (branchOf(name)) {
          const rows = sql`SELECT ${child.id} FROM ${child} WHERE ${child.ownerId} = ${owner.id}`;
          parts.push(...writtenLocales(branchOf(name), rows));
        }
      }
      // Nothing localized, or nothing written in it: the default locale alone
      if (!parts.length) return sql`${defaultLocale}`;
      const written = sql`SELECT group_concat(locale) FROM (${sql.join(parts, sql` UNION `)})`;
      return sql`coalesce((${written}), ${defaultLocale})`;
    }
  };
};

/**
 * The drizzle `with` of a read of `table`: which child tables, branches, junction rows, resolved
 * references and addresses load with each row. Without `select`, all of them. With it, only where
 * the selected paths are stored: a relation by its `path`, a blocks or tree field by the rows
 * below it. `undefined` when a `select` joins nothing.
 */
export const buildWithParam = (args: {
  table: TableName;
  select?: string[];
  /** See `resolvedReferenceJoins`. */
  resolve?: string[];
  locale?: string;
  /** The locales a read draws on, first to last — `localeOrder`. The requested one alone if absent. */
  fallback?: string[];
  tables: any;
  config: BuiltCollection | BuiltArea;
}) => {
  const { table, select = [], resolve, locale, fallback, tables, config: documentConfig } = args;
  // A child row — a block, a tree node — belongs to one locale. Its locales branch, and the
  // document's, are read for every locale in the order and merged in `transform`.
  const branchWhere = branchFilter(locale, fallback);
  const read = { tables, locale, branchWhere };
  // On the base table only: a versioned read joins it above the content row.
  const paths =
    table === baseTableName(documentConfig.slug)
      ? pathsJoin({ base: table, tables, locale, select })
      : {};
  if (!select.length) {
    return {
      ...buildFullWithParam({ table, locale, fallback, tables }),
      ...resolvedReferenceJoins({ table, tables, config: documentConfig, resolve }),
      ...paths
    };
  }

  const withParam: Dic = {
    ...resolvedReferenceJoins({
      table,
      tables,
      config: documentConfig,
      select,
      resolve
    }),
    ...paths
  };

  const directRelationPaths: string[] = [];
  /** The selected paths stored as child tables, by the tables' kind. */
  const childPaths: Record<NodeStorage['kind'], string[]> = { blocks: [], tree: [] };
  const allChildPaths = () => [...childPaths.blocks, ...childPaths.tree];

  /** The kinds of child table a field's branches are stored in — none for a column. */
  const storageKinds = (field: FormFieldBuilder) => [
    ...new Set(field.use.nodes().flatMap((node) => (node.storage ? [node.storage.kind] : [])))
  ];

  for (const path of select) {
    const sqlPath = pathToDatabaseColumn(path);

    const fieldConfig = getFieldAtPath(path, documentConfig.fields);

    // Each branch is where the field's rows are stored: the junction table, a child table, or a
    // column of the row itself.
    if (isRelationField(fieldConfig)) {
      directRelationPaths.push(path);
    } else if (fieldConfig && storageKinds(fieldConfig).length) {
      for (const kind of storageKinds(fieldConfig)) {
        childPaths[kind].push(path);
        for (const child of childTableNames(table, kind, tables)) {
          withParam[child] ??= childJoin(child, read);
        }
      }
    } else if (fieldConfig) {
      if (fieldConfig.get.localized && locale) {
        const localesTableName = tableName({ owner: table, branch: 'locales' });
        if (localesTableName in tables) {
          // `locale` too: the merge picks each column by the locale its row is for.
          if (withParam[localesTableName]) {
            withParam[localesTableName].columns = {
              ...withParam[localesTableName].columns,
              [sqlPath]: true
            };
          } else {
            withParam[localesTableName] = {
              where: branchWhere,
              columns: { locale: true, [sqlPath]: true }
            };
          }
        }
      }
    }
  }

  // 1. The junction rows below each selected container and at each selected relation path.
  //    A container's rows sit under its path; a direct relation is the path itself.
  const rels = tableName({ owner: table, child: { kind: 'rels' } });
  const relationPaths = [
    ...(rels in tables ? allChildPaths().map(below) : []),
    ...directRelationPaths.map((path) => ({ path }))
  ];
  if (relationPaths.length) {
    withParam[rels] = { where: { OR: relationPaths }, orderBy: { path: 'asc', position: 'asc' } };
  }

  // 2. The trees inside the selected blocks, by the rows below them.
  if (childPaths.blocks.length) {
    for (const child of childTableNames(table, 'tree', tables)) {
      withParam[child] ??= childJoin(child, read, { OR: childPaths.blocks.map(below) });
    }
  }

  // 3. The blocks inside the selected trees, by the rows below them.
  if (childPaths.tree.length) {
    for (const child of childTableNames(table, 'blocks', tables)) {
      withParam[child] ??= childJoin(child, read, { OR: childPaths.tree.map(below) });
    }
  }

  if (Object.keys(withParam).length === 0) {
    return undefined;
  }

  return withParam;
};

/**
 * Rows stored below a container: `layout` -> `layout.0.image`, not `layoutCover` nor
 * `layoutXcover`. A range, not `LIKE`, where `_` would match any character: `/` is the character
 * after `.`.
 */
const below = (path: string) => ({ path: { gte: `${path}.`, lt: `${path}/` } });

/** The filter on a locales branch: every locale in the fallback order, else the one requested. */
const branchFilter = (locale?: string, fallback?: string[]): Dic =>
  fallback && fallback.length > 1 ? { locale: { in: fallback } } : { locale };

/** The read a child table joins in: the generated tables, the locale, and its branch filter. */
type ChildRead = { tables: Dic; locale?: string; branchWhere: Dic };

/**
 * How a child table joins its owner in a read: its rows by `position`, with its locales branch.
 * `where` picks the rows; without it, those of `locale` when the table has a `locale` column.
 *
 * ```ts
 * childJoin('pages__$blocks_hero', { tables, locale: 'en', branchWhere: { locale: 'en' } })
 * // { orderBy: { position: 'asc' }, where: { locale: 'en' },
 * //   with: { 'pages__$blocks_hero__$$locales': { where: { locale: 'en' } } } }
 * ```
 */
const childJoin = (child: TableName, read: ChildRead, where?: Dic): Dic => {
  const { tables, locale, branchWhere } = read;
  const branch = tableName({ owner: child, branch: 'locales' });
  const rows = where ?? (locale && 'locale' in getColumns(tables[child]) ? { locale } : undefined);

  const join: Dic = { orderBy: { position: 'asc' } };
  if (rows) join.where = rows;
  if (locale && branch in tables) join.with = { [branch]: { where: branchWhere } };
  return join;
};

/**
 * The `with` of a read without `select`: every child table of `table` and its locales branch, the
 * table's own branch, and its junction rows. A child row is kept to `locale` when its table has a
 * `locale` column.
 */
const buildFullWithParam = ({
  table,
  locale,
  fallback,
  tables
}: {
  table: TableName;
  locale?: string;
  fallback?: string[];
  tables: Dic;
}): Dic => {
  const read = { tables, locale, branchWhere: branchFilter(locale, fallback) };
  const children = [
    ...childTableNames(table, 'blocks', tables),
    ...childTableNames(table, 'tree', tables)
  ];
  const withParam: Dic = Object.fromEntries(
    children.map((child) => [child, childJoin(child, read)])
  );

  const branch = tableName({ owner: table, branch: 'locales' });
  if (locale && branch in tables) {
    withParam[branch] = { where: read.branchWhere };
  }

  const rels = tableName({ owner: table, child: { kind: 'rels' } });
  if (rels in tables) {
    withParam[rels] = { orderBy: { path: 'asc', position: 'asc' } };
  }

  return withParam;
};
