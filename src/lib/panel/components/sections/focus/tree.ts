import type { FieldBuilder, FormFieldBuilder } from '#lib/core/fields/builders/index.js';
import { getFieldAtPath } from '#lib/core/fields/util.js';
import { walkValues } from '#lib/core/fields/walk.js';
import type { GenericBlock } from '#lib/core/prototype/types.js';
import type { BlocksBuilder, BlocksFieldBlock } from '#lib/fields/blocks/index.js';
import type { GroupFieldBuilder } from '#lib/fields/group/index.js';
import { repeatableTitle } from '#lib/fields/repeatable.js';
import type { TabsBuilder } from '#lib/fields/tabs/index.js';
import {
  blockPath,
  blocksFieldAt,
  listAt,
  parseBlockPath,
  withBlockTypes
} from '#lib/panel/context/blocks-ops.js';
import { getValueAtPath } from '#lib/util/object.js';
import { capitalize } from '#lib/util/string.js';
import type { Dic } from '#lib/util/types.js';
import type { IconProps } from '@lucide/svelte';
import GroupIcon from '@lucide/svelte/icons/group';
import type { Component } from 'svelte';

/**
 * The tree focus mode shows, read off the config and the document. A node is a piece on the
 * stage: a block, or a group with a render placed in the document or in a tab. A slot is what its
 * holder shows, in config order: the document shows its lists and those groups, a node its lists.
 *
 * ```
 * sections            a list: a blocks field
 * sections.1          a node: the grid block there
 * sections.1.items    a slot of the grid: a list it holds
 * hero                a node: the group, a slot of the document
 * hero.cards          a slot of the group: a list it holds
 * ```
 */

type Base = {
  /** `sections.0`, `layout.hero` */
  path: string;
  /** What a list keys it by: the block's id, or the path of a group, which never moves. */
  key: string;
  title: string;
  icon?: Component<IconProps>;
  /** The block, or the group's object. */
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

export type GroupNode = Base & { kind: 'group'; builder: GroupFieldBuilder };

export type FocusNode = BlockNode | GroupNode;

/** `name` is the path from the holder: `items`, or `more.items` through a tab. */
type Slot = { path: string; name: string; label: string };

export type ListSlot = Slot & { kind: 'list'; builder: BlocksBuilder };

export type NodeSlot = Slot & { kind: 'node'; builder: GroupFieldBuilder };

export type FocusSlot = ListSlot | NodeSlot;

/** Whether the form shows the field at `path`: its condition holds, and the user may read it. */
export type Shows = (field: FormFieldBuilder, path: string) => boolean;

/** What the tree is read from: the config's fields, the document, and the fields the form shows. */
export type Source = { fields: FieldBuilder[]; doc: Dic; shows: Shows };

const isBlocks = (field: FieldBuilder): field is BlocksBuilder => field.type === 'blocks';
const isTabs = (field: FieldBuilder): field is TabsBuilder => field.type === 'tabs';
const isGroup = (field: FieldBuilder): field is GroupFieldBuilder => field.type === 'group';
const isList = (slot: FocusSlot): slot is ListSlot => slot.kind === 'list';

/** `sections.1` ends on an index, a block's path; `sections` and `layout.hero` do not. */
export const endsOnIndex = (path: string) => /\.\d+$/.test(path);

/** Every field shows: a node's place in the config is read with it. */
const always: Shows = () => true;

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
 * The slots of a holder at `path`, in config order, among `fields` and the fields of its tabs:
 * the blocks fields, and the groups that have a render. A group and a tree are not entered, and a
 * field `shows` refuses is left out. The document keeps every slot; a node keeps its lists only,
 * `listsOf`.
 *
 * ```ts
 * // tabs(tab('layout').fields(
 * //   group('hero').fields(…).render(HeroRender),
 * //   blocks('sections', […]),
 * //   group('footer').fields(blocks('columns', […]))
 * // ))
 * slotsOf(pages.fields, '', shows)
 * // [ { kind: 'node', path: 'layout.hero',     name: 'layout.hero',     label: 'Hero', … },
 * //   { kind: 'list', path: 'layout.sections', name: 'layout.sections', label: 'Sections', … } ]
 * ```
 */
export function slotsOf(fields: FieldBuilder[], path: string, shows: Shows): FocusSlot[] {
  const slots: FocusSlot[] = [];
  /** `prefix` is the way from the holder down to `list`: `''`, or `more` inside that tab. */
  const visit = (list: FieldBuilder[], prefix: string) => {
    for (const field of list) {
      if (isTabs(field)) {
        // Tabs have no name of their own: each tab adds its segment.
        for (const tab of field.get.tabs) visit(tab.get.fields, join(prefix, tab.name));
      } else if (isBlocks(field)) {
        const name = join(prefix, field.name);
        const at = join(path, name);
        if (shows(field, at)) slots.push(listSlot(field, at, name));
      } else if (isGroup(field) && field.get.render) {
        const name = join(prefix, field.name);
        const at = join(path, name);
        if (shows(field, at)) {
          slots.push({ kind: 'node', path: at, name, label: field.get.label, builder: field });
        }
      }
    }
  };
  visit(fields, '');
  return slots;
}

/**
 * The lists among the slots of a holder: what a node shows. A group's render is not read below
 * the document.
 *
 * ```ts
 * // block('hero').fields(blocks('items', […]), group('source').fields(…).render(SourceRender))
 * listsOf(hero.fields, 'sections.1', shows) // [ { kind: 'list', path: 'sections.1.items', … } ]
 * ```
 */
export const listsOf = (fields: FieldBuilder[], path: string, shows: Shows): ListSlot[] =>
  slotsOf(fields, path, shows).filter(isList);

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
    slots: listsOf(fields, path, shows),
    depth,
    list,
    index,
    config
  };
}

/**
 * A group with a render as a node, at the place `slot` gives it: its object in the document, `{}`
 * while there is none, the lists it holds, and the group icon. `depth` is the layers' indent.
 *
 * ```ts
 * groupNode({ slot: heroSlot, doc, shows })
 * // { kind: 'group', path: 'layout.hero', title: 'Hero', value: { title: 'Hi' }, slots: […], … }
 * ```
 */
export function groupNode({
  slot,
  doc,
  shows,
  depth = 0
}: {
  slot: NodeSlot;
  doc: Dic;
  shows: Shows;
  depth?: number;
}): GroupNode {
  const fields = slot.builder.get.fields;
  return {
    kind: 'group',
    path: slot.path,
    key: slot.path,
    title: slot.label,
    icon: GroupIcon,
    value: getValueAtPath<Dic>(slot.path, doc) ?? {},
    fields,
    slots: listsOf(fields, slot.path, shows),
    depth,
    builder: slot.builder
  };
}

/**
 * The node at `path`, or nothing: the block at the index of a blocks list the path ends on, or
 * the group with a render placed there in the document or in a tab. A group is read off its place
 * in the config, whether its condition shows it or not.
 *
 * ```ts
 * findNode(source, 'sections.1')  // the grid there
 * findNode(source, 'layout.hero') // the group hero, in the tab layout
 * findNode(source, 'sections')    // null: a list
 * findNode(source, 'links.0')     // null: a tree item
 * ```
 */
export function findNode({ fields, doc, shows }: Source, path: string): FocusNode | null {
  if (!endsOnIndex(path)) {
    const slot = slotsOf(fields, '', always).find((candidate) => candidate.path === path);
    return slot?.kind === 'node' ? groupNode({ slot, doc, shows }) : null;
  }
  const { list, index } = parseBlockPath(path);
  const builder = blocksFieldAt(list, doc, fields);
  const block = listAt(doc, list)[index];
  return builder && block ? blockNode({ list, index, block, builder, shows }) : null;
}

/**
 * The node that has `list` as a slot, or nothing: a list of the document, or one behind a group
 * without a render, a tree item or a condition. The innermost node on the way decides.
 *
 * ```ts
 * findHolder(source, 'sections.1.items')       // the block at sections.1
 * findHolder(source, 'sections.1.more.cards')  // the same block: `more` is a tab
 * findHolder(source, 'sections.1.extra.cards') // null: `extra` is a group of the block
 * findHolder(source, 'layout.hero.cards')      // the group hero
 * ```
 */
export function findHolder(source: Source, list: string): FocusNode | null {
  const parts = list.split('.');
  for (let end = parts.length - 1; end > 0; end--) {
    const node = findNode(source, parts.slice(0, end).join('.'));
    if (node) return node.slots.some((slot) => slot.path === list) ? node : null;
  }
  return null;
}

/**
 * Whether the form shows every field on the way to `path`, the one at its end included: each
 * group and blocks field it goes through. A tab, a block and a tree item are no field of their
 * own, and ask nothing.
 *
 * ```ts
 * // on a homepage, whose condition hides the banner
 * showsWay(source, 'banner.tiles')       // false: the banner is hidden
 * showsWay(source, 'plain.0.more.cards') // asks `plain`, then `cards` in the tab `more`
 * ```
 */
export function showsWay({ fields, doc, shows }: Source, path: string): boolean {
  const parts = path.split('.');
  const typed = withBlockTypes(path, doc, fields).split('.');
  for (let end = 1; end <= parts.length; end++) {
    const field = getFieldAtPath(typed.slice(0, end).join('.'), fields);
    if (field && !shows(field, parts.slice(0, end).join('.'))) return false;
  }
  return true;
}

/** The answers of `withoutLists`, by the fields array asked about. */
const listless = new WeakMap<FieldBuilder[], FieldBuilder[]>();

/** `[a, b]` and `[a, b]`: the same items in the same order. */
const sameItems = <T>(a: readonly T[], b: readonly T[]) =>
  a.length === b.length && a.every((item, index) => item === b[index]);

/**
 * A holder's fields without any of its blocks lists, at the top level and in its tabs: what the
 * inspector draws. Every list goes, a slot on the stage or a list hidden by its condition, which
 * is drawn nowhere. A tab left with no field goes, and a tabs left with no tab. A list in a group
 * stays in its group.
 *
 * It reads the config only, and the config does not change: a tabs that loses a field is drawn
 * from a copy, one that loses none is itself, and the same `fields` get the same answer, so a
 * field drawn from it keeps its state while the document changes.
 *
 * ```ts
 * // block('shelf').fields(
 * //   text('title'),
 * //   tabs(tab('more').fields(blocks('cards', […]))),
 * //   group('extra').fields(blocks('labels', […]))
 * // )
 * withoutLists(shelf.fields) // [ text('title'), group('extra'), …the hidden type, path, position ]
 * ```
 */
export function withoutLists(fields: FieldBuilder[]): FieldBuilder[] {
  const known = listless.get(fields);
  if (known) return known;
  const kept = fields.flatMap((field): FieldBuilder[] => {
    if (isBlocks(field)) return [];
    if (!isTabs(field)) return [field];
    const tabs = field.get.tabs
      .map((tab) => {
        const tabFields = withoutLists(tab.get.fields);
        return tabFields === tab.get.fields ? tab : tab.clone().fields(...tabFields);
      })
      .filter((tab) => tab.get.fields.length > 0);
    if (!tabs.length) return [];
    if (sameItems(tabs, field.get.tabs)) return [field];
    const copy = field.clone();
    copy.field.tabs = tabs;
    return [copy];
  });
  const answer = sameItems(kept, fields) ? fields : kept;
  listless.set(fields, answer);
  return answer;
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

/** A branch's segment in a config path: `#:quote` -> `quote`, a tree item's `#` -> nothing. */
const configSegment = (segment: string) => segment.replace(/^#:?/, '');

/**
 * The config path of each group whose render is not used: a group placed below the first level,
 * which is the document's fields and the fields of its tabs. The walk takes every branch: tabs,
 * groups, the types of a blocks field, named in the path, and the items of a tree.
 *
 * ```ts
 * // group('banner').fields(group('credit').fields(…).render(Credit)).render(Banner)
 * // blocks('plain', [block('quote').fields(group('source').fields(…).render(Source))])
 * unusedRenders(fields) // ['banner.credit', 'plain.quote.source']
 * ```
 */
export function unusedRenders(fields: FieldBuilder[]): string[] {
  const paths: string[] = [];
  /** `top` while the walk is on the first level: it stays there through tabs only. */
  const visit = (list: FieldBuilder[], path: string, top: boolean) => {
    for (const field of list) {
      const own = join(path, field.name);
      if (!top && isGroup(field) && field.get.render) paths.push(own);
      for (const node of field.use.nodes()) {
        visit(node.fields, join(own, configSegment(node.segment)), top && isTabs(field));
      }
    }
  };
  visit(fields, '', true);
  return paths;
}
