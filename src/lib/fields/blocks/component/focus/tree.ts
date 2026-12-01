import type { FieldBuilder, FormFieldBuilder } from '#lib/core/fields/builders/index.js';
import { getFieldAtPath } from '#lib/core/fields/util.js';
import { walkValues } from '#lib/core/fields/walk.js';
import type { GenericBlock } from '#lib/core/prototype/types.js';
import type { BlocksBuilder, BlocksFieldBlock } from '#lib/fields/blocks/index.js';
import { repeatableTitle } from '#lib/fields/repeatable.js';
import type { TabsBuilder } from '#lib/fields/tabs/index.js';
import { blockPath, parseBlockPath, withBlockTypes } from '#lib/panel/context/blocks-ops.js';
import { getValueAtPath } from '#lib/util/object.js';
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

/** What the tree is read from: the config's fields, the document, and the fields the form shows. */
export type Source = { fields: FieldBuilder[]; doc: Dic; shows: Shows };

const isBlocks = (field: FieldBuilder): field is BlocksBuilder => field.type === 'blocks';
const isTabs = (field: FieldBuilder): field is TabsBuilder => field.type === 'tabs';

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
 * The block at `index` of `list` as a node, with the lists it holds. `builder` is the blocks
 * field of its list; a block of a type the field lacks has no config and no slot. `depth` is the
 * layers' indent.
 *
 * ```ts
 * blockNode({ list: 'sections', index: 1, block: grid, builder: sections, shows })
 * // { kind: 'block', path: 'sections.1', key: grid.id, title: 'Grid', slots: [<items>], … }
 * ```
 */
export function blockNode({
  list,
  index,
  block,
  builder,
  shows,
  depth = 0
}: {
  list: string;
  index: number;
  block: GenericBlock;
  builder: BlocksBuilder | undefined;
  shows: Shows;
  depth?: number;
}): BlockNode {
  const config = builder?.get.blocks.find((candidate) => candidate.name === block.type)?.get;
  const path = blockPath({ list, index });
  const fields = config?.fields ?? [];
  return {
    kind: 'block',
    path,
    key: block.id,
    // `renderTitle`, else the block's label, else its type capitalized.
    title: repeatableTitle(
      config?.renderTitle,
      { values: block, position: index },
      config?.label || capitalize(block.type)
    ),
    icon: config?.icon,
    value: block,
    fields,
    slots: slotsOf(fields, path, shows),
    depth,
    list,
    index,
    config
  };
}

/** The blocks field a list path names, read through the document for the block types. */
function listBuilder(fields: FieldBuilder[], doc: Dic, list: string) {
  const field = getFieldAtPath(withBlockTypes(list, doc, fields), fields);
  return field && isBlocks(field) ? field : undefined;
}

/**
 * The block at `path` as a node, or nothing: a path that does not end on the index of a block in
 * a blocks list.
 *
 * ```ts
 * findNode(source, 'sections.1') // the grid there
 * findNode(source, 'sections')   // null: a list
 * findNode(source, 'links.0')    // null: a tree item
 * ```
 */
export function findNode({ fields, doc, shows }: Source, path: string): BlockNode | null {
  if (!/\.\d+$/.test(path)) return null;
  const { list, index } = parseBlockPath(path);
  const builder = listBuilder(fields, doc, list);
  const block = getValueAtPath<GenericBlock[]>(list, doc)?.[index];
  return builder && block ? blockNode({ list, index, block, builder, shows }) : null;
}

/**
 * The block that has `list` as a slot, or nothing: a list of the document, or one behind a
 * group, a tree item or a condition.
 *
 * ```ts
 * findHolder(source, 'sections.1.items')       // the block at sections.1
 * findHolder(source, 'sections.1.more.cards')  // the same block: `more` is a tab
 * findHolder(source, 'sections.1.extra.cards') // null: `extra` is a group
 * ```
 */
export function findHolder(source: Source, list: string): BlockNode | null {
  const parts = list.split('.');
  // The last index on the way names the block the list sits in.
  const last = parts.findLastIndex((part) => /^\d+$/.test(part));
  if (last === -1) return null;
  const node = findNode(source, parts.slice(0, last + 1).join('.'));
  return node?.slots.some((slot) => slot.path === list) ? node : null;
}

/**
 * A holder's fields without the lists that are its slots, through its tabs: what the inspector
 * draws, the slots being on the stage. A tab left with no field goes, and a tabs left with no
 * tab. A list in a group stays in its group. The config does not change: a tabs is drawn from a
 * copy.
 *
 * ```ts
 * // block('shelf').fields(
 * //   text('title'),
 * //   tabs(tab('more').fields(blocks('cards', […]))),
 * //   group('extra').fields(blocks('labels', […]))
 * // )
 * withoutSlots(shelf.fields, shelfNode.slots) // [ text('title'), group('extra') ]
 * ```
 */
export function withoutSlots(fields: FieldBuilder[], slots: FocusSlot[]): FieldBuilder[] {
  const names = new Set(slots.map((slot) => slot.name));
  /** `prefix` is the way from the holder down to `list`: `''`, or `more` inside that tab. */
  const visit = (list: FieldBuilder[], prefix: string): FieldBuilder[] =>
    list.flatMap((field) => {
      if (isTabs(field)) {
        const tabs = field.get.tabs
          .map((tab) => tab.clone().fields(...visit(tab.get.fields, join(prefix, tab.name))))
          .filter((tab) => tab.get.fields.length > 0);
        if (!tabs.length) return [];
        const copy = field.clone();
        copy.field.tabs = tabs;
        return [copy];
      }
      return isBlocks(field) && names.has(join(prefix, field.name)) ? [] : [field];
    });
  return visit(fields, '');
}

/**
 * Whether a block holds a block in any of its lists, read off its value: at the top level, in a
 * tab, in a group, in a tree item, shown or hidden.
 *
 * ```ts
 * holdsBlocks(shelf.fields, { type: 'shelf', extra: { labels: [note] } }) // true
 * holdsBlocks(shelf.fields, { type: 'shelf', more: { cards: [] } })       // false
 * ```
 */
export function holdsBlocks(fields: FieldBuilder[], value: Dic): boolean {
  for (const visit of walkValues(fields, value)) {
    if (isBlocks(visit.field) && Array.isArray(visit.value) && visit.value.length > 0) return true;
  }
  return false;
}
