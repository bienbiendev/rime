import { Hooks } from '#lib/core/pipeline/define-hook.js';
import { RimeError } from '#lib/core/errors/index.js';
import type { BuiltArea, BuiltCollection } from '#lib/core/config/types.js';
import type { OperationContext } from '#lib/core/pipeline/types.js';
import type { RequestEvent } from '@sveltejs/kit';

/**
 * Loads the document an update is about to change: the row `versionId` names, else the newest
 * one with `latest`, else the published one — selected exactly as a read selects, by
 * `versionsReadQuery`.
 *
 * Every prototype has one, so this step is core's. A document with no published version answers
 * `not_found` to an update that selects the published one; `latest` is how to write it.
 *
 * Read as rime: the update changes the document as it is, not what the caller may read of it.
 * The caller's right to update was checked by `authorize`.
 */
export const getOriginalDocument = Hooks.beforeUpdate(async function getOriginalDocument(args) {
  const originalDoc = await readOriginalDocument({
    event: args.event,
    config: args.config,
    params: args.context.params
  });

  return { ...args, context: { ...args.context, originalDoc } };
});

/**
 * The document an update starts from, read as rime in the update's locale, from the row its
 * `versionId` or `latest` selects.
 *
 * ```ts
 * readOriginalDocument({ event, config, params: { id: 'p1', versionId: 'v2' } }); // p1, as v2 holds it
 * ```
 */
export const readOriginalDocument = async (args: {
  event: RequestEvent;
  config: BuiltCollection | BuiltArea;
  params: OperationContext['params'];
}) => {
  const { rime } = args.event.locals;
  const { id, locale, versionId, latest } = args.params;

  if (args.config.type === 'area') {
    return rime.area(args.config.slug).system().find({ locale, versionId, latest });
  }

  if (!id) throw new RimeError(RimeError.OPERATION_ERROR, 'missing id @getOriginalDocument');
  return rime.collection(args.config.slug).system().findById({ locale, id, versionId, latest });
};
