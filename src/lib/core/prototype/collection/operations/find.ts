import { readableReferences } from '#lib/core/fields/util.js';
import type { BuiltCollection } from '#lib/core/config/types.js';
import { logger } from '#lib/core/logger.server.js';
import { assertReadableQuery } from '#lib/core/pipeline/query.js';
import { readDocuments, runBeforeOperation } from '#lib/core/pipeline/run.server.js';
import type { OperationContext, OperationQuery } from '#lib/core/pipeline/types.js';
import type { PrototypeApiContext } from '#lib/core/prototype/define.js';
import type { CollectionSlug, GenericDoc } from '#lib/core/prototype/types.js';

export type FindArgs = {
  query?: OperationQuery;
  locale?: string | undefined;
  sort?: string;
  depth?: number;
  limit?: number;
  offset?: number;
  select?: string[];
  /** The newest version of each, whatever its status; the published one otherwise. */
  latest?: boolean;
  /** See `ReadArgs`. */
  ownValuesOnly?: boolean;
};

type Args = FindArgs & { ctx: PrototypeApiContext<BuiltCollection> };

/**
 * The documents `query` matches, sorted and paged: beforeOperation once for the list, each
 * document's published row (the newest with `latest`), then the beforeRead hooks per document. A
 * document that fails to build is logged and left out.
 */
export const find = async <T extends GenericDoc>(args: Args): Promise<T[]> => {
  const {
    ctx,
    locale,
    sort,
    limit,
    offset,
    depth,
    query,
    latest,
    select = [],
    ownValuesOnly
  } = args;
  const { config, event, isSystemOperation } = ctx;
  const { rime } = event.locals;

  let context: OperationContext<CollectionSlug> = {
    isSystemOperation,
    params: {
      query,
      sort,
      limit,
      offset,
      locale,
      select,
      latest,
      depth,
      ownValuesOnly
    }
  };

  context = await runBeforeOperation<CollectionSlug>({
    config,
    event,
    operation: 'read',
    context
  });

  if (!isSystemOperation) {
    assertReadableQuery({ config, event, query, sort });
  }

  const documentsRaw = await rime.adapter.collection(config.slug).findMany({
    query,
    sort,
    limit,
    offset,
    locale,
    ownValuesOnly,
    select,
    resolve: isSystemOperation ? undefined : readableReferences(config.fields, event.locals.user),
    // Which content row each document shows, from `versionsReadQuery`. The adapter `and`s it with
    // `query`.
    content: ctx.versionQuery({ latest })
  });

  const results = await readDocuments<CollectionSlug, T>({
    raws: documentsRaw,
    config,
    event,
    context,
    locale,
    ownValuesOnly,
    depth,
    select
  });

  // A row rime cannot turn into a document, or that a beforeRead hook rejects, is skipped: one bad
  // row does not take the whole list down.
  return results.flatMap((result) => {
    if (result.status === 'fulfilled') return [result.value.doc];
    logger.error(result.reason.message, result.reason);
    return [];
  });
};
