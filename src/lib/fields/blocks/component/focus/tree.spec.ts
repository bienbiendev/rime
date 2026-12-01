import type { GenericBlock } from '#lib/core/prototype/types.js';
import { block, blocks, group, text, tree } from '#lib/fields/index.js';
import { describe, expect, it } from 'vitest';
import { blockNode, listSlot, slotsOf } from './tree.js';

const note = block('note').fields(text('text'));
const items = blocks('items', [note]);
const asides = blocks('asides', [note]).label('On the side');

// A grid holds two lists, one group that holds a list, and a tree whose rows hold one.
const grid = block('grid')
  .label('Grid')
  .fields(
    text('title'),
    items,
    group('extra').fields(blocks('cards', [note])),
    tree('links').fields(text('label'), blocks('badges', [note])),
    asides
  );
const titled = block('titled')
  .fields(text('title'))
  .renderTitle(({ values, position }) => `${position + 1}. ${values.title}`);
const sections = blocks('sections', [note, grid, titled]);

const blockOf = (type: string, values: object = {}): GenericBlock => ({
  id: `${type}-id`,
  type,
  ...values
});

describe('slotsOf', () => {
  it('answers the blocks fields of the holder, in config order', () => {
    expect(slotsOf(grid.get.fields, 'sections.1')).toEqual([
      { kind: 'list', path: 'sections.1.items', name: 'items', label: 'Items', builder: items },
      {
        kind: 'list',
        path: 'sections.1.asides',
        name: 'asides',
        label: 'On the side',
        builder: asides
      }
    ]);
  });

  it('enters neither a group nor a tree', () => {
    const names = slotsOf(grid.get.fields, 'sections.1').map((slot) => slot.name);
    expect(names).not.toContain('cards');
    expect(names).not.toContain('extra.cards');
    expect(names).not.toContain('badges');
  });

  it('answers nothing for fields that hold no list', () => {
    expect(slotsOf(note.get.fields, 'sections.0')).toEqual([]);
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
    const node = blockNode({ list: 'sections', index: 1 }, value, sections, 2);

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
    expect(node.slots.map((slot) => slot.path)).toEqual(['sections.1.items', 'sections.1.asides']);
  });

  it('is titled by renderTitle, else by its label, else by its type capitalized', () => {
    const at = { list: 'sections', index: 2 };
    expect(blockNode(at, blockOf('titled', { title: 'Hello' }), sections).title).toBe('3. Hello');
    expect(blockNode(at, blockOf('grid'), sections).title).toBe('Grid');
    expect(blockNode(at, blockOf('note'), sections).title).toBe('Note');
  });

  it('has no config, no field and no slot for a type its list lacks', () => {
    const node = blockNode({ list: 'sections', index: 0 }, blockOf('gone'), sections);

    expect(node.config).toBeUndefined();
    expect(node.fields).toEqual([]);
    expect(node.slots).toEqual([]);
    expect(node.title).toBe('Gone');
  });
});
