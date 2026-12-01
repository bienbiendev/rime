import type { FieldBuilder, FormFieldBuilder } from '#lib/core/fields/builders/index.js';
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

/** `name` is the path from the holder: `items`, or `more.items` through a tab. */
type Slot = { path: string; name: string; label: string };

export type ListSlot = Slot & { kind: 'list'; builder: BlocksBuilder };

export type FocusSlot = ListSlot;

/** Whether the form shows the field at `path`: its condition holds, and the user may read it. */
export type Shows = (field: FormFieldBuilder, path: string) => boolean;

const isBlocks = (field: FieldBuilder): field is BlocksBuilder => field.type === 'blocks';

/** `('sections.1', 'items')` -> `sections.1.items`; an empty part adds nothing. */
const join = (...parts: string[]) => parts.filter(Boolean).join('.');

/**
 * A blocks field as a slot. `name` is the field's own unless a tab stands before it.
 *
 * ```ts
 * listSlot(blocks('items', […]), 'sections.1.items')
 * // { kind: 'list', path: 'sections.1.items', name: 'items', label: 'Items', builder }
 * ```
 */
export const listSlot = (
  builder: BlocksBuilder,
  path: string,
  name: string = builder.name
): ListSlot => ({ kind: 'list', path, name, label: builder.get.label, builder });

/**
 * The slots of a holder at `path`: the blocks fields among `fields` and among the fields of its
 * tabs, in config order. A group and a tree are not entered, and a field `shows` refuses is left
 * out.
 *
 * ```ts
 * // block('hero').fields(
 * //   blocks('items', […]),
 * //   tabs(tab('more').fields(blocks('cards', […]))),
 * //   group('extra').fields(blocks('notes', […]))
 * // )
 * slotsOf(hero.fields, 'sections.1', shows)
 * // [ { kind: 'list', path: 'sections.1.items',      name: 'items',      label: 'Items', builder },
 * //   { kind: 'list', path: 'sections.1.more.cards', name: 'more.cards', label: 'Cards', builder } ]
 * ```
 */
export function slotsOf(fields: FieldBuilder[], path: string, shows: Shows): FocusSlot[] {
  const slots: FocusSlot[] = [];
  /** `prefix` is the way from the holder down to `list`: `''`, or `more` inside that tab. */
  const visit = (list: FieldBuilder[], prefix: string) => {
    for (const field of list) {
      if (!field.name) {
        // A container with no name of its own, tabs: each branch adds its segment.
        for (const node of field.use.nodes()) visit(node.fields, join(prefix, node.segment));
      } else if (isBlocks(field)) {
        const name = join(prefix, field.name);
        const at = join(path, name);
        if (shows(field, at)) slots.push(listSlot(field, at, name));
      }
    }
  };
  visit(fields, '');
  return slots;
}

/**
 * The block at `at` as a node, with the lists it holds. `builder` is the blocks field of its
 * list; a block of a type the field lacks has no config and no slot.
 *
 * ```ts
 * blockNode({ list: 'sections', index: 1 }, grid, sections, shows)
 * // { kind: 'block', path: 'sections.1', key: grid.id, title: 'Grid', slots: [<items>], … }
 * ```
 */
export function blockNode(
  at: BlockAt,
  block: GenericBlock,
  builder: BlocksBuilder | undefined,
  shows: Shows,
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
    slots: slotsOf(fields, path, shows),
    depth,
    list: at.list,
    index: at.index,
    config
  };
}
