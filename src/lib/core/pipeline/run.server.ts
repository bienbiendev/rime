import type { Adapter } from '#lib/core/adapter.js';
import type { BuiltArea, BuiltCollection } from '#lib/core/config/types.js';
import { RimeError } from '#lib/core/errors/index.js';
import type { WritePlan } from '#lib/core/adapter.js';
import { versionsWritePlan } from '#lib/core/prototype/shared/versions/write-plan.js';
import type { DocType, GenericDoc, PrototypeSlug, RawDoc } from '#lib/core/prototype/types.js';
import { logger } from '#lib/core/logger.server.js';
import { trycatch } from '#lib/util/function.js';
import type { Dic } from '#lib/util/types.js';
import type { RequestEvent } from '@sveltejs/kit';
import { buildDocument } from './build-document.server.js';
import { populateRelations } from './populate-relations.server.js';
import { saveBlocks } from './persist/blocks/index.server.js';
import { saveRelations } from './persist/relations/index.server.js';
import { saveTreeBlocks } from './persist/tree/index.server.js';
import { seenBy } from './seen-by.server.js';
import type { Operation, OperationContext, UndoStep } from './types.js';

// The steps every document operation shares, written once.
//
// Collections and areas differ in how a document is addressed (an id vs. a singleton) and in
// which adapter method writes it — not in the shape of the pipeline around that write. These
// helpers hold that shape; the per-prototype operations (`prototype/collection/operations/`,
// `prototype/area/operations/`) supply the two or three pieces that genuinely differ, as callbacks.
//
// Hook order is written in each prototype's `hooks.server.ts`.

type AnyConfig = BuiltCollection | BuiltArea;
type AnyHook = (args: any) => Promise<any>;

/** What a hook answered, refused with the hook's name when it lacks one of `keys`. */
const answerOf = <R>(hook: AnyHook, result: unknown, keys: string[]): R => {
  const missing = keys.filter((key) => !result || typeof result !== 'object' || !(key in result));
  if (missing.length) {
    throw new RimeError(
      RimeError.OPERATION_ERROR,
      `hook ${hook.name || '(an arrow)'} answered without ${missing.join(', ')}: return its arguments`
    );
  }
  return result as R;
};

/**
 * A `WritePlan` that has been through the update path, where a named content row is named.
 *
 * The shared type leaves `content.id` optional for inserts; `runUpdate` checks it once and hands
 * this down, so a `write` callback can pass the plan straight to `adapter.update`.
 */
type UpdateWritePlan = WritePlan & { content?: { id: string; data: Dic } };

/**
 * Runs the beforeOperation chain. These hooks see no document and no data — only the context,
 * which they may replace (authorize, for instance, reads it and throws).
 */
export const runBeforeOperation = async <S extends DocType>(args: {
  config: AnyConfig;
  event: RequestEvent;
  operation: Operation;
  context: OperationContext<S>;
}): Promise<OperationContext<S>> => {
  let context = args.context;

  for (const hook of (args.config.$hooks?.beforeOperation as AnyHook[]) || []) {
    const result = answerOf<{ context: OperationContext<S> }>(
      hook,
      await hook({
        config: args.config,
        operation: args.operation,
        event: args.event,
        context
      }),
      ['context']
    );
    context = result.context;
  }

  return context;
};

/**
 * Runs a data-carrying chain (beforeCreate / beforeUpdate).
 *
 * All three of data, context and config travel through: a hook may rewrite the incoming data,
 * stash something on the context, or hand back an amended config — auth's augmentFieldsPassword
 * appends the password field this way, so the validation step below it sees it.
 *
 * Both timings chain all three, create included — a hook that amends the config on create has to
 * have that config reach the validation below it, or the policy it adds is never enforced.
 */
export const runDataHooks = async <S extends DocType, D, C extends AnyConfig>(args: {
  hooks: unknown;
  data: D;
  config: C;
  event: RequestEvent;
  operation: Operation;
  context: OperationContext<S>;
}): Promise<{ data: D; config: C; context: OperationContext<S> }> => {
  let { data, config, context } = args;

  for (const hook of (args.hooks as AnyHook[]) || []) {
    const result = answerOf<{ data: D; config: C; context: OperationContext<S> }>(
      hook,
      await hook({
        data,
        config,
        operation: args.operation,
        event: args.event,
        context
      }),
      ['data', 'config', 'context']
    );
    context = result.context;
    data = result.data;
    config = result.config;
  }

  return { data, config, context };
};

/**
 * Runs a document-carrying chain (beforeRead / afterCreate / afterUpdate / beforeDelete /
 * afterDelete). `data` is passed through untouched for the after-upsert timings, which receive
 * both.
 */
export const runDocHooks = async <S extends DocType, T>(args: {
  hooks: unknown;
  doc: T;
  data?: unknown;
  config: AnyConfig;
  event: RequestEvent;
  operation: Operation;
  context: OperationContext<S>;
}): Promise<{ doc: T; context: OperationContext<S> }> => {
  let { doc, context } = args;

  for (const hook of (args.hooks as AnyHook[]) || []) {
    const result = answerOf<{ doc: T; context: OperationContext<S> }>(
      hook,
      await hook({
        doc,
        ...(args.data !== undefined ? { data: args.data } : {}),
        config: args.config,
        operation: args.operation,
        event: args.event,
        context
      }),
      ['doc', 'context']
    );
    context = result.context;
    doc = result.doc;
  }

  return { doc, context };
};

/**
 * Asserts the context carries everything the write path needs by the time the before-hooks are
 * done. Each name is a hook that should have populated it, so a missing one points at the
 * pipeline entry that did not run.
 */
export const assertUpsertContext = (
  context: OperationContext<any>,
  where: string,
  required: readonly ('configMap' | 'originalConfigMap' | 'originalDoc' | 'contentOwnerId')[]
) => {
  for (const name of required) {
    const present = context[name];
    if (!present) {
      throw new RimeError(RimeError.OPERATION_ERROR, `missing ${name} @${where}`);
    }
  }
};

/**
 * Runs `write`. When it throws, runs the `undo` steps, newest first, then throws the same error.
 * A step that fails is logged, and the steps after it still run.
 */
export const undoOnError = async <T>(undo: UndoStep[], write: () => Promise<T>): Promise<T> => {
  const [error, result] = await trycatch(write);
  if (!error) return result;
  for (const step of [...undo].reverse()) {
    const [undoError] = await trycatch(step);
    if (undoError) logger.error(undoError);
  }
  throw error;
};

/**
 * Writes a document's blocks, tree blocks and relations, in this order. Relations go last: they
 * delete the relations under the block and tree rows the two diffs removed.
 */
export const persistRelational = async (args: {
  context: OperationContext<any>;
  ownerId: string;
  data: Dic;
  incomingPaths: string[];
  adapter: Adapter;
  config: AnyConfig;
  locale?: string | undefined;
}) => {
  const { context, ownerId, data, incomingPaths, adapter, config, locale } = args;

  /**
   * Whose children these are, in slug space.
   *
   * `ownerId` is the row; this is the table it is in.
   *
   * The cast is the one `findManyPrototypes` takes, and sound for the same reason:
   * `VersionsTable.slug` is a plain `string` because the feature names a slug and only the
   * registry knows which exist — but a versions table *is* a registered prototype, since the
   * feature that declares one also derives its config.
   */
  const ownerSlug = (config._versions?.slug ?? config.slug) as PrototypeSlug;

  const blocksDiff = await saveBlocks({
    context,
    ownerId,
    ownerSlug,
    data,
    incomingPaths,
    adapter
  });
  const treeDiff = await saveTreeBlocks({
    context,
    ownerId,
    ownerSlug,
    data,
    incomingPaths,
    adapter
  });

  await saveRelations({
    ownerId,
    ownerSlug,
    configMap: context.configMap!,
    data,
    incomingPaths,
    adapter,
    locale,
    blocksDiff,
    treeDiff
  });
};

type ReadArgs<S extends DocType> = {
  config: AnyConfig;
  event: RequestEvent;
  context: OperationContext<S>;
  locale?: string | undefined;
  localeFallback?: boolean;
  depth?: number;
  select?: string[];
};

/**
 * The read tail of a list: every raw adapter row turned into rows, what their relations point at
 * read in one pass, then each document built and run through the beforeRead chain.
 *
 * One settled result per raw, in order: a document that fails is the caller's to skip or throw.
 */
export const readDocuments = async <S extends DocType, T extends GenericDoc>(
  args: ReadArgs<S> & { raws: RawDoc[] }
): Promise<PromiseSettledResult<{ doc: T; context: OperationContext<S> }>[]> => {
  const { raws, config, event, locale, localeFallback, depth = 0, select } = args;
  const hasSelect = !!select && Array.isArray(select) && !!select.length;

  const rows = await Promise.allSettled(
    raws.map((raw) =>
      event.locals.rime.adapter.transform.rows({
        doc: raw,
        slug: config.slug,
        locale,
        localeFallback
      })
    )
  );

  const populated =
    depth > 0
      ? await populateRelations(
          rows.flatMap((row) => (row.status === 'fulfilled' ? [row.value] : [])),
          {
            event,
            locale,
            localeFallback,
            depth,
            isSystemOperation: args.context.isSystemOperation
          }
        )
      : undefined;

  const built = await Promise.allSettled(
    rows.map(async (row) => {
      if (row.status === 'rejected') throw row.reason;

      return buildDocument(row.value, {
        config,
        locale,
        depth,
        populated,
        allFields: !hasSelect,
        /**
         * The panel edits blocks and tree nodes in place, so it needs each child row's own
         * bookkeeping — `position`, `path`, `ownerId`, `locale` — kept on it. A panel request is
         * one whose route has the `panel` param.
         */
        withRowMeta: event.params.panel !== undefined
      });
    })
  );

  // Each document's chain sees the whole list, so a hook reads once for it: `forList`
  const docs = built.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
  const context = { ...args.context, list: { docs, reads: new Map() } };

  return Promise.allSettled(
    built.map(async (result) => {
      if (result.status === 'rejected') throw result.reason;

      return runDocHooks<S, T>({
        hooks: config.$hooks?.beforeRead,
        doc: result.value as T,
        config,
        event,
        operation: 'read',
        context
      });
    })
  );
};

/**
 * What `read` answers for the list a document is read in: run by the first hook that asks, and
 * shared with the other documents' hooks under `key`. Outside a list read, `read` runs for the
 * document alone.
 *
 * ```ts
 * const childrenOf = await forList(args, 'nested.children', (docs) => readChildren(docs));
 * ```
 */
export const forList = <T>(
  args: { doc: RawDoc; context: OperationContext<any> },
  key: string,
  read: (docs: RawDoc[]) => Promise<T>
): Promise<T> => {
  const list = args.context.list;
  if (!list) return read([args.doc]);
  if (!list.reads.has(key)) list.reads.set(key, read(list.docs));
  return list.reads.get(key) as Promise<T>;
};

/** The read tail of a single document: `readDocuments` over one raw row, its failure thrown. */
export const readDocument = async <S extends DocType, T extends GenericDoc>(
  args: ReadArgs<S> & { raw: RawDoc }
): Promise<{ doc: T; context: OperationContext<S> }> => {
  const [result] = await readDocuments<S, T>({ ...args, raws: [args.raw] });
  if (result.status === 'rejected') throw result.reason;
  return result.value;
};

/**
 * The update pipeline, prototype-parameterized.
 *
 * Collections and areas run these steps in this order; they differ only in `write` (which adapter
 * method persists the root row) and `reread` (how the saved document is fetched back). Everything
 * between — the hook chains, the context assertions, the relational persistence — is identical, so
 * it is written once.
 */
export const runUpdate = async <
  S extends DocType,
  T extends GenericDoc,
  C extends AnyConfig = AnyConfig
>(args: {
  data: Dic;
  config: C;
  event: RequestEvent;
  context: OperationContext<S>;
  /** Names the caller in the `missing … @<where>` errors: 'updateById', 'update'. */
  where: string;
  /** The locale the relations are written in. */
  locale?: string | undefined;
  /** Persists the write plan. Returns whatever `reread` needs to find the document again. */
  write: (ctx: { plan: UpdateWritePlan; config: C; context: OperationContext<S> }) => Promise<any>;
  /** Fetches the saved document back as rime, for the afterUpdate hooks and the caller. */
  reread: (ctx: { written: any; config: C; context: OperationContext<S> }) => Promise<T>;
}): Promise<T> => {
  const { event, where } = args;
  const undo: UndoStep[] = args.context.undo ?? [];

  // 1. beforeOperation
  const authorized = await runBeforeOperation<S>({
    config: args.config,
    event,
    operation: 'update',
    context: { ...args.context, undo }
  });

  // Up to the children, a failure takes back what the hooks wrote, such as a new version's copy
  const { data, config, context, written } = await undoOnError(undo, async () => {
    // 2. beforeUpdate — may rewrite data, context and config
    const { data, config, context } = await runDataHooks<S, Dic, C>({
      hooks: args.config.$hooks?.beforeUpdate,
      data: args.data,
      config: args.config,
      event,
      operation: 'update',
      context: authorized
    });

    // 3. the before-hooks must have populated all of these
    assertUpsertContext(context, where, [
      'configMap',
      'originalConfigMap',
      'originalDoc',
      'contentOwnerId'
    ]);

    /**
     * 3.5. Which rows this write touches, and with what. Here rather than in a hook, so it runs
     * after every data hook, consumer hooks included. The default puts everything on the one row;
     * `versions` refines it (core/prototype/shared/versions/write-plan.ts).
     */
    const plan = versionsWritePlan({ data }, { config, context, operation: 'update' });

    // `WritePlan.content.id` is optional because an *insert* has no row to name. An update does,
    // so the invariant is asserted here, once, rather than cast away at each of the two write sites.
    if (plan.content && !plan.content.id) {
      throw new RimeError(
        RimeError.OPERATION_ERROR,
        `the update plan for ${config.slug} names a content row with no id`
      );
    }

    // 4. write the rows the plan names
    const written = await args.write({ plan: plan as UpdateWritePlan, config, context });

    // 5. blocks, tree, relations — against the row the content lives on
    await persistRelational({
      context,
      ownerId: context.contentOwnerId!,
      data,
      incomingPaths: Object.keys(context.configMap!),
      adapter: event.locals.rime.adapter,
      config,
      locale: args.locale
    });

    return { data, config, context, written };
  });

  // 6. read the saved document back
  const document = await args.reread({ written, config, context });

  // 7. afterUpdate
  const after = await runDocHooks<S, T>({
    hooks: config.$hooks?.afterUpdate,
    doc: document,
    data,
    config,
    event,
    operation: 'update',
    context
  });

  // 8. Return what afterUpdate handed back, matching afterCreate — an afterUpdate hook that
  // amends the document has to have that document reach the caller, as far as they may read it.
  return context.isSystemOperation ? after.doc : seenBy({ event, config, doc: after.doc });
};
