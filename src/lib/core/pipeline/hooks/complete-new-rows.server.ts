import { initialValues } from '#lib/core/fields/initial.js';
import { walkValues } from '#lib/core/fields/walk.js';
import { Hooks } from '#lib/core/pipeline/define-hook.js';
import { isObjectLiteral, setValueAtPath, withDefaultValues } from '#lib/util/object.js';
import type { Dic } from '#lib/util/types.js';
import { isSaved } from '../persist/repeatable.server.js';
import { savedRows } from './validate-fields.server.js';

/**
 * Gives each new row (a block or a tree item the stored document does not hold) the fields it did
 * not send: each field's default, `null` without one. A new row starts whole, as the panel starts
 * it and as `mergeWithInitialDocument` starts a new document, so `validateFields` checks its
 * required fields. A stored row sent in part is left as sent: the fields it leaves out keep their
 * stored values. On a create nothing is stored, so every row is new, whatever id it carries.
 *
 * ```ts
 * // block('call_to_action').fields(text('title').required(), text('label').defaultValue('Go'))
 * // { layout: [{ type: 'call_to_action' }] }
 * //   -> { layout: [{ type: 'call_to_action', title: null, label: 'Go', … }] }: title is missing
 * // { layout: [{ id: 'b1', type: 'call_to_action' }] }, the document holds b1
 * //   -> as sent: b1 keeps its stored title
 * ```
 *
 * The caller's data is not changed: each row is set on a copy.
 */
export const completeNewRows = Hooks.beforeUpsert(async function completeNewRows(args) {
  const { fields } = args.config;
  const { originalDoc } = args.context;
  const stored = new Set([...savedRows(fields, originalDoc ?? {})].map(({ row }) => row.id));

  let data: Dic = args.data;
  for (const { field, path, value } of walkValues(fields, args.data)) {
    for (const node of field.use.nodesFor(value)) {
      // A group or a tab is part of the row it sits in
      if (!node.storage || !isObjectLiteral(node.value)) continue;
      if (isSaved(node.value) && stored.has(node.value.id)) continue;
      const initial = initialValues(node.fields, { event: args.event });
      // `layout.0:call_to_action` is set at `layout.0`: setValueAtPath drops the block type
      data = setValueAtPath(
        `${path}.${node.segment}`,
        data,
        withDefaultValues(node.value, initial)
      );
    }
  }
  return { ...args, data };
});
