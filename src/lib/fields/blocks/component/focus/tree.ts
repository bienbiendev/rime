import type { FieldBuilder } from '#lib/core/fields/builders/index.js';
import type { GenericBlock } from '#lib/core/prototype/types.js';
import type { BlocksBuilder, BlocksFieldBlock } from '#lib/fields/blocks/index.js';
import { repeatableTitle } from '#lib/fields/repeatable.js';
import { blockPath, type BlockAt } from '#lib/panel/context/blocks-ops.js';
import { capitalize } from '#lib/util/string.js';
import type { Dic } from '#lib/util/types.js';
import type { IconProps } from '@lucide/svelte';
import type { Component } from 'svelte';

/**
 * The tree focus mode shows, read off the config and the document. A node is a piece on the
 * stage; a slot is what its holder shows, in config order.
 *
 * ```
 * sections            a list: a blocks field
 * sections.1          a node: the grid block there
 * sections.1.items    a slot of the grid: a list it holds
 * ```
 */

type Base = {
  /** `sections.0` */
  path: string;
  /** What a list keys it by: the block's id. */
  key: string;
  title: string;
  icon?: Component<IconProps>;
  /** The block. */
  value: Dic;
  fields: FieldBuilder[];
  /** The lists it holds. */
  slots: ListSlot[];
  /** The layers' indent. */
  depth: number;
};

export type BlockNode = Base & {
  kind: 'block';
  value: GenericBlock;
  list: string;
  index: number;
  config: BlocksFieldBlock | undefined;
};

export type FocusNode = BlockNode;

/** `name` is the path from the holder: `items`. */
type Slot = { path: string; name: string; label: string };

export type ListSlot = Slot & { kind: 'list'; builder: BlocksBuilder };

export type FocusSlot = ListSlot;

const isBlocks = (field: FieldBuilder): field is BlocksBuilder => field.type === 'blocks';

/**
 * A blocks field as a slot.
 *
 * ```ts
 * listSlot(blocks('items', […]), 'sections.1.items')
 * // { kind: 'list', path: 'sections.1.items', name: 'items', label: 'Items', builder }
 * ```
 */
export const listSlot = (builder: BlocksBuilder, path: string): ListSlot => ({
  kind: 'list',
  path,
  name: builder.name,
  label: builder.get.label,
  builder
});

/**
 * The slots of a holder at `path`: the blocks fields among `fields`, in config order.
 *
 * ```ts
 * slotsOf(grid.fields, 'sections.1')
 * // [ { kind: 'list', path: 'sections.1.items', name: 'items', label: 'Items', builder } ]
 * ```
 */
export const slotsOf = (fields: FieldBuilder[], path: string): FocusSlot[] =>
  fields.filter(isBlocks).map((field) => listSlot(field, `${path}.${field.name}`));

/**
 * The block at `at` as a node, with the lists it holds. `builder` is the blocks field of its
 * list; a block of a type the field lacks has no config and no slot.
 *
 * ```ts
 * blockNode({ list: 'sections', index: 1 }, grid, sections)
 * // { kind: 'block', path: 'sections.1', key: grid.id, title: 'Grid', slots: [<items>], … }
 * ```
 */
export function blockNode(
  at: BlockAt,
  block: GenericBlock,
  builder: BlocksBuilder | undefined,
  depth = 0
): BlockNode {
  const config = builder?.get.blocks.find((candidate) => candidate.name === block.type)?.get;
  const path = blockPath(at);
  const fields = config?.fields ?? [];
  return {
    kind: 'block',
    path,
    key: block.id,
    // `renderTitle`, else the block's label, else its type capitalized.
    title: repeatableTitle(
      config?.renderTitle,
      { values: block, position: at.index },
      config?.label || capitalize(block.type)
    ),
    icon: config?.icon,
    value: block,
    fields,
    slots: slotsOf(fields, path),
    depth,
    list: at.list,
    index: at.index,
    config
  };
}
