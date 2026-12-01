import type { GenericBlock } from '#lib/core/prototype/types.js';
import { block, blocks, group, tab, tabs, text, tree } from '#lib/fields/index.js';
import { describe, expect, it } from 'vitest';
import { blockNode, listSlot, slotsOf, type Shows } from './tree.js';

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
  it('is the block where it sits, with its fields and the lists it holds', () => {
    const value = blockOf('grid', { title: 'Two columns' });
    const node = blockNode({ list: 'sections', index: 1 }, value, sections, all, 2);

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
    const shown: Shows = (field) => field.name !== 'items';
    const node = blockNode({ list: 'sections', index: 1 }, blockOf('grid'), sections, shown);

    expect(node.slots.map((slot) => slot.name)).toEqual([
      'more.cards',
      'more.inner.deep',
      'asides'
    ]);
  });

  it('is titled by renderTitle, else by its label, else by its type capitalized', () => {
    const at = { list: 'sections', index: 2 };
    const titleOf = (value: GenericBlock) => blockNode(at, value, sections, all).title;

    expect(titleOf(blockOf('titled', { title: 'Hello' }))).toBe('3. Hello');
    expect(titleOf(blockOf('grid'))).toBe('Grid');
    expect(titleOf(blockOf('note'))).toBe('Note');
  });

  it('has no config, no field and no slot for a type its list lacks', () => {
    const node = blockNode({ list: 'sections', index: 0 }, blockOf('gone'), sections, all);

    expect(node.config).toBeUndefined();
    expect(node.fields).toEqual([]);
    expect(node.slots).toEqual([]);
    expect(node.title).toBe('Gone');
  });
});
