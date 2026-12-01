import type { GenericBlock } from '#lib/core/prototype/types.js';
import { block, blocks, group, tab, tabs, text, tree } from '#lib/fields/index.js';
import type { TabsBuilder } from '#lib/fields/tabs/index.js';
import { describe, expect, it } from 'vitest';
import {
  blockNode,
  findHolder,
  findNode,
  holdsBlocks,
  listSlot,
  slotsOf,
  withoutSlots,
  type Shows,
  type Source
} from './tree.js';

const note = block('note').fields(text('text'));
const items = blocks('items', [note]);
const cards = blocks('cards', [note]);
const deep = blocks('deep', [note]);
const asides = blocks('asides', [note]).label('On the side');

// A grid holds two lists of its own, one in a tab, one in a tab of that tab, one in a group, and
// one in the rows of a tree.
const grid = block('grid')
  .label('Grid')
  .fields(
    text('title'),
    items,
    tabs(
      tab('more').fields(text('caption'), cards, tabs(tab('inner').fields(deep))),
      tab('seo').fields(text('description'))
    ),
    group('extra').fields(blocks('notes', [note])),
    tree('links').fields(text('label'), blocks('badges', [note])),
    asides
  );
const titled = block('titled')
  .fields(text('title'))
  .renderTitle(({ values, position }) => `${position + 1}. ${values.title}`);
const sections = blocks('sections', [note, grid, titled]);

/** Every field shows. */
const all: Shows = () => true;

const blockOf = (type: string, values: object = {}): GenericBlock => ({
  id: `${type}-id`,
  type,
  ...values
});

describe('slotsOf', () => {
  it('answers the blocks fields of the holder, in config order', () => {
    const slots = slotsOf(grid.get.fields, 'sections.1', all);

    expect(slots.map((slot) => slot.path)).toEqual([
      'sections.1.items',
      'sections.1.more.cards',
      'sections.1.more.inner.deep',
      'sections.1.asides'
    ]);
    expect(slots[0]).toEqual({
      kind: 'list',
      path: 'sections.1.items',
      name: 'items',
      label: 'Items',
      builder: items
    });
    expect(slots[3].label).toBe('On the side');
  });

  it('passes through a tab, which adds its name to the path and to the slot name', () => {
    const slots = slotsOf(grid.get.fields, 'sections.1', all);

    expect(slots[1]).toEqual({
      kind: 'list',
      path: 'sections.1.more.cards',
      name: 'more.cards',
      label: 'Cards',
      builder: cards
    });
    expect(slots[2].name).toBe('more.inner.deep');
  });

  it('enters neither a group nor a tree', () => {
    const paths = slotsOf(grid.get.fields, 'sections.1', all).map((slot) => slot.path);

    expect(paths).not.toContain('sections.1.extra.notes');
    expect(paths.filter((path) => path.includes('links'))).toEqual([]);
  });

  it('leaves out a field the form does not show, asked by its builder and its path', () => {
    const asked: [string, string][] = [];
    const shows: Shows = (field, path) => {
      asked.push([field.name, path]);
      return path !== 'sections.1.more.cards';
    };

    const names = slotsOf(grid.get.fields, 'sections.1', shows).map((slot) => slot.name);

    expect(names).toEqual(['items', 'more.inner.deep', 'asides']);
    expect(asked).toEqual([
      ['items', 'sections.1.items'],
      ['cards', 'sections.1.more.cards'],
      ['deep', 'sections.1.more.inner.deep'],
      ['asides', 'sections.1.asides']
    ]);
  });

  it('names the slots of a holder at the root without a leading dot', () => {
    expect(slotsOf([text('title'), sections], '', all).map((slot) => slot.path)).toEqual([
      'sections'
    ]);
  });

  it('answers nothing for fields that hold no list', () => {
    expect(slotsOf(note.get.fields, 'sections.0', all)).toEqual([]);
  });
});

describe('listSlot', () => {
  it('names the slot after its field', () => {
    expect(listSlot(sections, 'sections')).toEqual({
      kind: 'list',
      path: 'sections',
      name: 'sections',
      label: 'Sections',
      builder: sections
    });
  });
});

describe('blockNode', () => {
  /** The block at `index` of `sections`, every field shown. */
  const nodeOf = (block: GenericBlock, index = 1, shows: Shows = all) =>
    blockNode({ list: 'sections', index, block, builder: sections, shows });

  it('is the block where it sits, with its fields and the lists it holds', () => {
    const value = blockOf('grid', { title: 'Two columns' });
    const node = blockNode({
      list: 'sections',
      index: 1,
      block: value,
      builder: sections,
      shows: all,
      depth: 2
    });

    expect(node).toMatchObject({
      kind: 'block',
      path: 'sections.1',
      key: 'grid-id',
      title: 'Grid',
      list: 'sections',
      index: 1,
      depth: 2
    });
    expect(node.value).toBe(value);
    expect(node.fields).toBe(grid.get.fields);
    expect(node.config?.name).toBe('grid');
    expect(node.slots.map((slot) => slot.name)).toEqual([
      'items',
      'more.cards',
      'more.inner.deep',
      'asides'
    ]);
  });

  it('holds no list the form does not show', () => {
    const node = nodeOf(blockOf('grid'), 1, (field) => field.name !== 'items');

    expect(node.slots.map((slot) => slot.name)).toEqual([
      'more.cards',
      'more.inner.deep',
      'asides'
    ]);
  });

  it('is titled by renderTitle, else by its label, else by its type capitalized', () => {
    const titleOf = (value: GenericBlock) => nodeOf(value, 2).title;

    expect(titleOf(blockOf('titled', { title: 'Hello' }))).toBe('3. Hello');
    expect(titleOf(blockOf('grid'))).toBe('Grid');
    expect(titleOf(blockOf('note'))).toBe('Note');
  });

  it('has no config, no field and no slot for a type its list lacks', () => {
    const node = nodeOf(blockOf('gone'), 0);

    expect(node.config).toBeUndefined();
    expect(node.fields).toEqual([]);
    expect(node.slots).toEqual([]);
    expect(node.title).toBe('Gone');
  });
});

/** A document of sections, and a tree whose items hold a list. */
const documentFields = [
  text('title'),
  sections,
  tree('links').fields(text('label'), blocks('badges', [note]))
];
const doc = {
  title: 'Home',
  sections: [
    blockOf('note'),
    {
      ...blockOf('grid'),
      items: [blockOf('note')],
      more: { cards: [] },
      extra: { notes: [blockOf('note')] }
    }
  ],
  links: [{ id: 'link-id', label: 'Home', badges: [blockOf('note')] }]
};
const source: Source = { fields: documentFields, doc, shows: all };

describe('findNode', () => {
  it('is the block a path names, with the lists it holds', () => {
    const node = findNode(source, 'sections.1');

    expect(node).toMatchObject({ kind: 'block', path: 'sections.1', list: 'sections', index: 1 });
    expect(node?.value).toBe(doc.sections[1]);
    expect(node?.slots.map((slot) => slot.path)).toContain('sections.1.items');
  });

  it('reads a block in a list of a block', () => {
    expect(findNode(source, 'sections.1.items.0')).toMatchObject({
      path: 'sections.1.items.0',
      list: 'sections.1.items',
      title: 'Note'
    });
  });

  it('is nothing for a list, an index with no block, and a tree item', () => {
    expect(findNode(source, 'sections')).toBeNull();
    expect(findNode(source, 'sections.7')).toBeNull();
    expect(findNode(source, 'links.0')).toBeNull();
  });
});

describe('findHolder', () => {
  it('is the block that has the list as a slot, in its own fields or in a tab', () => {
    expect(findHolder(source, 'sections.1.items')?.path).toBe('sections.1');
    expect(findHolder(source, 'sections.1.more.cards')?.path).toBe('sections.1');
  });

  it('is nothing for a list in a group of a block, which is no slot', () => {
    expect(findHolder(source, 'sections.1.extra.notes')).toBeNull();
  });

  it('is nothing for a list of the document, and for a list in a tree item', () => {
    expect(findHolder(source, 'sections')).toBeNull();
    expect(findHolder(source, 'links.0.badges')).toBeNull();
  });

  it('is nothing for a list the form does not show', () => {
    const hidden: Source = { ...source, shows: (_, path) => path !== 'sections.1.items' };

    expect(findHolder(hidden, 'sections.1.items')).toBeNull();
    expect(findHolder(hidden, 'sections.1.more.cards')?.path).toBe('sections.1');
  });
});

describe('withoutSlots', () => {
  /** Each field by name, a tabs by its tabs and their fields: `{ more: ['caption'] }`. */
  const shape = (fields: ReturnType<typeof withoutSlots>): unknown[] =>
    fields.map((field) =>
      field.type === 'tabs'
        ? Object.fromEntries(
            (field as TabsBuilder).get.tabs.map((tab) => [tab.name, shape(tab.get.fields)])
          )
        : field.name
    );
  const gridSlots = slotsOf(grid.get.fields, 'sections.1', all);
  /** The hidden fields every block ends with. */
  const own = ['type', 'path', 'position'];

  it('leaves out the slots at the top level and in the tabs, a group and a tree kept whole', () => {
    expect(shape(withoutSlots(grid.get.fields, gridSlots))).toEqual([
      'title',
      { more: ['caption'], seo: ['description'] },
      'extra',
      'links',
      ...own
    ]);
  });

  it('leaves out a tab with no field left, and a tabs with no tab left', () => {
    const shelf = block('shelf').fields(
      text('title'),
      tabs(tab('more').fields(cards)),
      tabs(tab('one').fields(items), tab('two').fields(text('caption')))
    );
    const slots = slotsOf(shelf.get.fields, 'sections.0', all);

    expect(shape(withoutSlots(shelf.get.fields, slots))).toEqual([
      'title',
      { two: ['caption'] },
      ...own
    ]);
  });

  it('keeps a list that is no slot: hidden, the inspector hides it as the form does', () => {
    const slots = gridSlots.filter((slot) => slot.name !== 'items');

    expect(shape(withoutSlots(grid.get.fields, slots))).toContain('items');
  });

  it('leaves the config as it is', () => {
    withoutSlots(grid.get.fields, gridSlots);

    expect(shape(grid.get.fields)).toEqual([
      'title',
      'items',
      {
        more: ['caption', 'cards', { inner: ['deep'] }],
        seo: ['description']
      },
      'extra',
      'links',
      'asides',
      ...own
    ]);
  });
});

describe('holdsBlocks', () => {
  const later = block('later').fields(
    text('title'),
    blocks('hidden', [note]).condition(() => false)
  );

  it('is false for a block whose lists are empty or absent', () => {
    expect(holdsBlocks(grid.get.fields, blockOf('grid'))).toBe(false);
    expect(
      holdsBlocks(grid.get.fields, blockOf('grid', { items: [], more: { cards: [] }, asides: [] }))
    ).toBe(false);
    expect(holdsBlocks(note.get.fields, blockOf('note', { text: 'Hello' }))).toBe(false);
  });

  it('is true for a block in a list at the top level, in a tab, or in a tab of a tab', () => {
    expect(holdsBlocks(grid.get.fields, blockOf('grid', { items: [blockOf('note')] }))).toBe(true);
    expect(
      holdsBlocks(grid.get.fields, blockOf('grid', { more: { cards: [blockOf('note')] } }))
    ).toBe(true);
    expect(
      holdsBlocks(
        grid.get.fields,
        blockOf('grid', { more: { inner: { deep: [blockOf('note')] } } })
      )
    ).toBe(true);
  });

  it('is true for a block in a list of a group, or of a tree item', () => {
    expect(
      holdsBlocks(grid.get.fields, blockOf('grid', { extra: { notes: [blockOf('note')] } }))
    ).toBe(true);
    expect(
      holdsBlocks(
        grid.get.fields,
        blockOf('grid', { links: [{ id: 'l', label: 'a', badges: [blockOf('note')] }] })
      )
    ).toBe(true);
  });

  it('is true for a block in a list its condition hides', () => {
    expect(holdsBlocks(later.get.fields, blockOf('later', { hidden: [blockOf('note')] }))).toBe(
      true
    );
  });
});
