import { RimeError } from '#lib/core/errors/index.js';
import { buildConfigMap } from '#lib/core/pipeline/config-map/index.js';
import { Hooks } from '#lib/core/pipeline/define-hook.js';
import type { HookContext } from '#lib/core/pipeline/types.js';
import { readOriginalDocument } from '#lib/core/pipeline/hooks/get-original-document.server.js';
import { moveEditLock } from '#lib/core/prototype/shared/metas/lock.server.js';
import { VERSIONS_STATUS } from '#lib/core/prototype/shared/versions/constant.js';
import { VersionOperations } from '#lib/core/prototype/shared/versions/strategy.js';
import type { CollectionSlug } from '#lib/types.js';
import { isObjectLiteral, omit } from '#lib/util/object.js';
import type { Dic } from '#lib/util/types.js';
import { retireAutoSaves } from '../retire-auto-saves.server.js';

type Args = HookContext<'raw', 'update', 'before'>;

/**
 * Which version row this update writes, on a config with `versions`:
 *
 * ```
 * a version written in place    that row
 * a new version or auto-save     a copy of the row it starts from, made here
 * ```
 *
 * A copy is the row as stored, with its blocks, tree items, relations and every locale, so what
 * the update does not send stays as the version it starts from has it. From the copy on, the
 * update is an update of that row in place: `originalDoc` is the copy, and the rows the update
 * sends by the ids of the version it starts from name their copies. When the update fails, the
 * copy goes. `finishNewVersion` tidies up once it is saved.
 *
 * On a config that auto-saves it also says what the row is. An auto-save keeps its row
 * auto-saved; any other write clears the flag, which is how an auto-save becomes a version.
 *
 * An auto-saved row's `status` is what the row becomes when it is saved: the status of the row it
 * branched from, kept as is afterwards, and never the body's. No read can return the row
 * whatever it says — `versionsReadQuery` filters on `isAutoSave` first — so a row branched from
 * the published version reads `published`, and saving it keeps the document published.
 *
 * It runs before every hook that compares the data with `originalDoc`: the defaults, the
 * validation, the upload.
 */
export const handleNewVersion = Hooks.beforeUpdate(async function handleNewVersion(args) {
  const { versionOperation, originalDoc } = args.context;

  if (!originalDoc)
    throw new RimeError(RimeError.OPERATION_ERROR, 'missing originalDoc @handleNewVersion');
  if (!versionOperation)
    throw new RimeError(RimeError.OPERATION_ERROR, 'missing versionOperation @handleNewVersion');

  const onRow = VersionOperations.isNewVersionCreation(versionOperation)
    ? await copyVersion(args)
    : args;

  return writeInPlace(onRow);
});

/**
 * A new version: the row it starts from is copied, and the update goes on on the copy. The copy
 * is a new row: nobody holds it or revised it yet, a version is a draft until the update says
 * otherwise, and an auto-save keeps the status of the row it starts from.
 */
const copyVersion = async (args: Args): Promise<Args> => {
  const { config, event } = args;
  const { rime } = event.locals;
  const { originalDoc, versionOperation, params } = args.context;
  const isAutoSave = VersionOperations.isAutoSaveCreation(versionOperation!);
  const userId = event.locals.user?.id;

  if (isAutoSave && !userId) {
    throw new RimeError(RimeError.UNAUTHORIZED, 'an auto-save belongs to a user');
  }

  const versions = rime.adapter.collection(config._versions!.slug as CollectionSlug);
  const copy = await versions.copy({
    id: originalDoc!.versionId as string,
    data: {
      currentlyEditedBy: null,
      currentlyEditedAt: null,
      updatedBy: null,
      ...(config.versions?.draft && !isAutoSave ? { status: VERSIONS_STATUS.DRAFT } : {}),
      ...(config.versions?.autoSave ? { isAutoSave } : {})
    }
  });
  args.context.undo?.push(async () => {
    await versions.delete({ id: copy.id });
  });

  // The edit goes on on the copy: the claim its maker holds on the original goes with it
  if (userId) {
    await moveEditLock({
      event,
      config,
      doc: originalDoc!,
      to: { id: originalDoc!.id, versionId: copy.id },
      userId
    });
  }

  const copied = await readOriginalDocument({
    event,
    config,
    params: { ...params, versionId: copy.id }
  });

  return {
    ...args,
    data: withCopiedRowIds(args.data, copy.rowIds),
    context: {
      ...args.context,
      originalDoc: copied,
      originalConfigMap: buildConfigMap(copied, config.fields)
    }
  };
};

/**
 * The update of one version row in place: the row `originalDoc` was read from. On a config that
 * auto-saves, the data says whether the row is an auto-save after it.
 */
const writeInPlace = (args: Args): Args => {
  const { config } = args;
  const { originalDoc, params } = args.context;

  // A promoted auto-save states the status it inherited, so a published one is seen by
  // `demoteOtherVersions` and stays the only published version. The body's own status wins.
  const promoted = !!originalDoc!.isAutoSave && !params.autoSave;
  const inherited = promoted && originalDoc!.status ? { status: originalDoc!.status } : {};
  const data = !config.versions?.autoSave
    ? args.data
    : params.autoSave
      ? { ...omit(['status'], args.data), isAutoSave: true }
      : { ...inherited, ...args.data, isAutoSave: false };

  return {
    ...args,
    data,
    context: { ...args.context, contentOwnerId: originalDoc!.versionId as string }
  };
};

/**
 * `value` with each row id `rowIds` names replaced by the id of its copy: the blocks, tree items
 * and relations an update sends by the ids of the version it starts from name the rows of the copy.
 *
 * ```ts
 * withCopiedRowIds({ sections: [{ id: 'b1', text: 'x' }] }, { b1: 'b7' });
 * // { sections: [{ id: 'b7', text: 'x' }] }
 * ```
 */
export const withCopiedRowIds = <T>(value: T, rowIds: Record<string, string>): T => {
  if (Array.isArray(value)) return value.map((item) => withCopiedRowIds(item, rowIds)) as T;
  if (!isObjectLiteral(value)) return value;

  const output: Dic = {};
  for (const [key, item] of Object.entries(value)) {
    const copied = key === 'id' && typeof item === 'string' && Object.hasOwn(rowIds, item);
    output[key] = copied ? rowIds[item as string] : withCopiedRowIds(item, rowIds);
  }
  return output as T;
};

/**
 * Once a new version is saved: an auto-save retires the caller's other auto-saves of the
 * document, one per user and document. A version prunes the document's versions beyond
 * `maxVersions`, oldest first.
 *
 * After the save, so a save that fails leaves the previous auto-save and the old versions as
 * they were.
 */
export const finishNewVersion = Hooks.afterUpdate(async function finishNewVersion(args) {
  const { config, event, context } = args;
  const { rime } = event.locals;
  const { versionOperation, originalDoc, contentOwnerId } = context;

  if (!versionOperation || !VersionOperations.isNewVersionCreation(versionOperation)) return args;

  if (VersionOperations.isAutoSaveCreation(versionOperation)) {
    await retireAutoSaves({
      event,
      config,
      docId: originalDoc!.id,
      userId: event.locals.user!.id,
      keep: contentOwnerId
    });
    return args;
  }

  const { versions } = config;
  if (!versions?.maxVersions) return args;

  // A published version stays, and an auto-save is not a version — each clause only where the
  // config has the field, since a clause on a missing column matches nothing and the pruning would
  // never happen.
  const candidates: Dic[] = [{ ownerId: { equals: originalDoc!.id } }];
  if (versions.draft) {
    candidates.push({ status: { not_equals: VERSIONS_STATUS.PUBLISHED } });
  }
  if (versions.autoSave) candidates.push({ isAutoSave: { not_equals: true } });

  // Bookkeeping, as rime itself: the editor writing a version need not hold `access.delete`.
  await rime
    .collection(config._versions!.slug as CollectionSlug)
    .system()
    .delete({
      sort: '-updatedAt',
      query: { where: { and: candidates } },
      offset: versions.maxVersions
    });

  return args;
});
