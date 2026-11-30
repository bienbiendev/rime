import { splitRootData } from '#lib/core/fields/util.js';
import type { WritePlan } from '#lib/core/adapter.js';
import type { OperationContext } from '#lib/core/pipeline/types.js';
import type { BuiltArea, BuiltCollection } from '#lib/core/config/types.js';

/**
 * A versioned document's write lands on two rows: its identity on the base row, its content on a
 * version row.
 *
 * Stated once, above the adapter, in the feature that owns the distinction:
 *
 * ```
 * not versioned        the plan untouched — the base row holds everything
 * an update            split, and name the version row: a new version's is the copy
 *                      `handleNewVersion` made
 * a create             split, and name no row: none exists yet
 * ```
 *
 * `splitRootData` is what makes a versioned config keep its `$root()` fields on the base row, and
 * it is this feature's rule to apply, not the adapter's.
 *
 * `context.contentOwnerId` is where this document's blocks, tree nodes and relations hang, and
 * the version row an update's plan names.
 */
export const versionsWritePlan = (
  plan: WritePlan,
  args: {
    config: BuiltArea | BuiltCollection;
    context: OperationContext;
    operation: 'create' | 'update';
  }
): WritePlan => {
  // Not versioned: the whole document is on its own row and there is nothing to split.
  if (!args.config.versions) return plan;

  // The `$root()` fields stay on the base row; a versions table has no column for them.
  const { base, content } = splitRootData(plan.data, args.config);

  // No row to name: this document has no version yet, and the adapter makes the first one.
  if (args.operation === 'create') return { data: base, content: { data: content } };

  return { data: base, content: { id: args.context.contentOwnerId!, data: content } };
};
