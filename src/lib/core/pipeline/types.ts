import type { BuiltArea, BuiltCollection } from '#lib/core/config/types.js';
import type { Docs, DocType, RawDoc } from '#lib/core/prototype/types.js';
import type { RegisterArea, RegisterCollection } from '#lib/index.js';
import type { PrototypeSlug } from '#lib/types.js';
import type { DeepPartial, Dic } from '#lib/util/types.js';
import type { RequestEvent } from '@sveltejs/kit';
import type { ConfigMap } from './config-map/types.js';

/** What an operation does to a document. */
export type Operation = 'read' | 'create' | 'update' | 'delete';
/** Whether a hook runs before or after the operation. */
type Timing = 'before' | 'after';

/**
 * The points a document hook can run at.
 *
 * The pipeline's own vocabulary: `buildPipeline` and the two prototype lists are what read it.
 */
export type HookTiming =
  | 'beforeOperation'
  | 'beforeRead'
  | 'beforeCreate'
  | 'afterCreate'
  | 'beforeUpdate'
  | 'afterUpdate'
  | 'beforeDelete'
  | 'afterDelete';

/**
 * A hook as a written list holds it.
 *
 * Each timing has its own argument shape (see `HookContext` and `define-hook.ts`), which a list
 * covering every timing cannot express. Sound for the reason the erasure elsewhere is: a hook only
 * ever reaches the timing it is placed under.
 */
export type AnyHook = (args: any) => any;

/** The document type of a slug, `RawDoc` for one no app registered. */
type DocTypeForSlugs<S extends DocType = PrototypeSlug> = S extends PrototypeSlug
  ? S extends keyof RegisterCollection
    ? RegisterCollection[S]
    : S extends keyof RegisterArea
      ? RegisterArea[S]
      : RawDoc
  : S extends keyof Docs
    ? Docs[S]
    : RawDoc;

/** The built config of a slug. */
type ConfigForSlug<S extends DocType = PrototypeSlug> = S extends keyof RegisterCollection
  ? BuiltCollection & { slug: S }
  : S extends keyof RegisterArea
    ? BuiltArea & { slug: S }
    : S extends 'auth' | 'upload' | 'directory'
      ? BuiltCollection
      : BuiltArea | BuiltCollection;

/**
 * What a hook of operation `O` at timing `T` receives and returns: the data before a create or
 * update, the document on a read or a delete, and both after a create or update.
 */
export type HookContext<
  S extends DocType = PrototypeSlug,
  O extends Operation = Operation,
  T extends Timing = Timing
> = {
  event: RequestEvent;
  context: OperationContext<S>;
  config: ConfigForSlug<S>;
  operation: O;
} & (T extends 'before' // Before create: data is available, doc is never
  ? O extends 'create'
    ? {
        data: DeepPartial<DocTypeForSlugs<S>>;
        doc?: never;
      }
    : // Before read: doc is available, data is never
      O extends 'read'
      ? {
          doc: DocTypeForSlugs<S>;
          data?: never;
        }
      : // Before update: data is available, doc is never
        O extends 'update'
        ? {
            data: DeepPartial<DocTypeForSlugs<S>>;
            doc?: never;
          }
        : // Before delete: doc is available, data is never
          O extends 'delete'
          ? {
              doc: DocTypeForSlugs<S>;
              data?: never;
            }
          : object
  : // After create: both data and doc are available
    T extends 'after'
    ? O extends 'create'
      ? {
          data: DeepPartial<DocTypeForSlugs<S>>;
          doc: DocTypeForSlugs<S>;
        }
      : // After read: doc is available, data is never
        O extends 'read'
        ? {
            doc: DocTypeForSlugs<S>;
            data?: never;
          }
        : // After update: both data and doc are available
          O extends 'update'
          ? {
              data: DeepPartial<DocTypeForSlugs<S>>;
              doc: DocTypeForSlugs<S>;
            }
          : // After delete: doc is available, data is never
            O extends 'delete'
            ? {
                doc: DocTypeForSlugs<S>;
                data?: never;
              }
            : object
    : object);

/** A document hook: it answers the arguments it was handed, changed or not. */
export type Hook<
  S extends DocType = PrototypeSlug,
  O extends Operation = Operation,
  T extends Timing = Timing
> = (context: HookContext<S, O, T>) => Promise<HookContext<S, O, T>>;

type HookBeforeOperationArgs<S extends DocType = PrototypeSlug, O extends Operation = Operation> = {
  event: RequestEvent;
  context: OperationContext<S>;
  config: S extends PrototypeSlug ? ConfigForSlug<S> : BuiltCollection | BuiltArea;
  operation: O;
};
export type HookBeforeOperation<
  S extends DocType = PrototypeSlug,
  O extends Operation = Operation
> = (args: HookBeforeOperationArgs<S, O>) => Promise<HookBeforeOperationArgs<S, O>>;

export type OperationContext<S extends DocType = 'raw'> = Dic & {
  /** Parameters passed to the original operation method */
  params: {
    id?: string;
    versionId?: string;
    sort?: string;
    locale?: string;
    offset?: number;
    limit?: number;
    depth?: number;
    select?: string[];
    query?: OperationQuery;
    /** The newest version rather than the published one — `PARAMS.LATEST`. */
    latest?: boolean;
    /**
     * The read asks for what the document itself wrote — `ReadArgs.ownValuesOnly`. A beforeRead
     * hook that fills a value the document does not hold leaves the document as it is.
     */
    ownValuesOnly?: boolean;
    /** Make a new version from the selected row rather than write it — `PARAMS.FORK`. */
    fork?: boolean;
    /** The panel typing over a document. Set by the panel form actions only, never by REST. */
    autoSave?: boolean;
  };
  /**
   * The row this document's content lives on, which is what its blocks, tree nodes and relations
   * hang off.
   *
   * The base row for a plain document, and the version row for one that is versioned.
   * `resolveContentOwner` sets the document's row; versions' `handleNewVersion`
   * (prototype/shared/versions/hooks/handle-new-version.server.ts) points it at the version row.
   * `params.versionId` above stays what the caller asked for.
   */
  contentOwnerId?: string;
  /**
   * The write copies one locale's rows onto another row — `copyLocales`. What it writes was
   * validated and hooked where it came from, so validation, field hooks and field access stand
   * down: a required field a locale never filled stays empty on the copy too.
   */
  isLocaleCopy?: boolean;
  /** The original document if on an update operation */
  originalDoc?: DocTypeForSlugs<S>;
  /** The config map of the document as stored, before this save. */
  originalConfigMap?: ConfigMap;
  /** The config map of the data this save sends: every path it writes. */
  configMap?: ConfigMap;
  /**
   * True when rime is the caller rather than a request's user — `rime.collection('x').system()`
   * and `rime.area('x').system()` set it on every operation they run.
   *
   * What stands down for it: `authorize` (no access check), the API read cache (`cached` reads
   * through), `stampCreatedBy`/`stampUpdatedBy` (rime is not a person, so no author is recorded),
   * the per-field write-access check in `validateFields`, and `deletePanelLockMetas` (the lock
   * fields stay on the document). Validation itself still runs.
   *
   * Who sets it: the edit-lock endpoints reading the document they are about to mark, the locale
   * copy (`copyLocales`), and any feature doing bookkeeping the requesting user holds no
   * permission for. It travels on one operation's context only —
   * a call that operation makes through the plain accessor starts without it.
   */
  isSystemOperation?: boolean;
  /**
   * The writes hooks made that a failed operation takes back, each as the step that removes it:
   * a better-auth user, a new version's copy. A create runs them, newest first, when it fails
   * before its row exists, and an update when it fails before its children are written.
   */
  undo?: UndoStep[];
  /**
   * The documents a read builds, for their beforeRead hooks, and what a hook read once for all of
   * them (`forList`). Absent outside a read.
   */
  list?: { docs: RawDoc[]; reads: Map<string, Promise<unknown>> };
};

/** Removes one write a hook made outside rime's tables. */
export type UndoStep = () => Promise<void>;

/** A REST-style query string, or its parsed form. */
export type OperationQuery = string | ParsedOperationQuery;

export type ParsedOperationQuery = {
  where: Dic;
};
