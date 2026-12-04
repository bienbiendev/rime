import { RimeError } from '#lib/core/errors/index.js';
import type { BuiltCollection } from '#lib/core/config/types.js';
import { readDocument, runBeforeOperation } from '#lib/core/pipeline/run.server.js';
import type { OperationContext } from '#lib/core/pipeline/types.js';
import type { PrototypeApiContext } from '#lib/core/prototype/define.js';
import type { CollectionSlug, GenericDoc } from '#lib/core/prototype/types.js';
import type { ReadArgs } from '#lib/core/prototype/shared/operations/read-args.js';
import { rowQuery } from '#lib/core/prototype/shared/operations/row-query.js';

export type FindByIdArgs = ReadArgs & { id: string };

type Args = FindByIdArgs & { ctx: PrototypeApiContext<BuiltCollection> };

/**
 * One document by id: beforeOperation, then the row `versionId` names, else the newest with
 * `latest`, else the published one, then the beforeRead hooks. Throws `NOT_FOUND` when no row
 * matches.
 */
export const findById = async <T extends GenericDoc>(args: Args) => {
  const { ctx, id, versionId, locale, depth, select, latest, ownValuesOnly } = args;
  const { config, event, isSystemOperation } = ctx;
  const { rime } = event.locals;

  let context: OperationContext<CollectionSlug> = {
    params: {
      id,
      versionId,
      locale,
      depth,
      latest,
      select,
      ownValuesOnly
    },
    isSystemOperation
  };

  context = await runBeforeOperation<CollectionSlug>({
    config,
    event,
    operation: 'read',
    context
  });

  const documentRaw = await rime.adapter
    .collection(config.slug)
    .find({ id, ...rowQuery(ctx, args) });

  // The adapter reports "nothing matched" and leaves the meaning to the caller, so an HTTP-shaped
  // decision like this one stays out of the database layer.
  if (!documentRaw) throw new RimeError(RimeError.NOT_FOUND);

  const { doc } = await readDocument<CollectionSlug, T>({
    raw: documentRaw,
    config,
    event,
    context,
    locale,
    ownValuesOnly,
    depth,
    select
  });

  return doc;
};
