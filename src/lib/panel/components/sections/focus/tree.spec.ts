import type { GenericBlock } from '#lib/core/prototype/types.js';
import { block, blocks, group, tab, tabs, text, tree } from '#lib/fields/index.js';
import type { TabsBuilder } from '#lib/fields/tabs/index.js';
import type { GroupRenderProps } from '#lib/fields/types.js';
import GroupIcon from '@lucide/svelte/icons/group';
import type { Component } from 'svelte';
import { describe, expect, it } from 'vitest';
import {
  blockNode,
  findHolder,
  findNode,
  groupNode,
  holdsBlocks,
  listSlot,
  listsOf,
  showsWay,
  slotsOf,
  unusedRenders,
  withoutLists,
  type NodeSlot,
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

describe('withoutLists', () => {
  /** Each field by name, a tabs by its tabs and their fields: `{ more: ['caption'] }`. */
  const shape = (fields: ReturnType<typeof withoutLists>): unknown[] =>
    fields.map((field) =>
      field.type === 'tabs'
        ? Object.fromEntries(
            (field as TabsBuilder).get.tabs.map((tab) => [tab.name, shape(tab.get.fields)])
          )
        : field.name
    );
  /** The hidden fields every block ends with. */
  const own = ['type', 'path', 'position'];

  it('leaves out the lists at the top level and in the tabs, a group and a tree kept whole', () => {
    expect(shape(withoutLists(grid.get.fields))).toEqual([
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

    expect(shape(withoutLists(shelf.get.fields))).toEqual(['title', { two: ['caption'] }, ...own]);
  });

  it('leaves out a list its condition hides: it is drawn nowhere', () => {
    const later = block('later').fields(
      text('title'),
      blocks('hidden', [note]).condition(() => false)
    );

    expect(shape(withoutLists(later.get.fields))).toEqual(['title', ...own]);
  });

  it('answers the same fields for the same fields', () => {
    expect(withoutLists(grid.get.fields)).toBe(withoutLists(grid.get.fields));
    const tabsOf = (fields: ReturnType<typeof withoutLists>) =>
      fields.find((field) => field.type === 'tabs');
    expect(tabsOf(withoutLists(grid.get.fields))).toBe(tabsOf(withoutLists(grid.get.fields)));
  });

  it('answers the fields themselves, and a tabs itself, when no list is left out', () => {
    const seo = tabs(tab('seo').fields(text('description')));
    const plain = block('plain').fields(text('title'), seo);

    expect(withoutLists(plain.get.fields)).toBe(plain.get.fields);
    const card = block('card').fields(items, seo);
    expect(withoutLists(card.get.fields)[0]).toBe(seo);
  });

  it('leaves the config as it is', () => {
    withoutLists(grid.get.fields);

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

/** A render nothing draws here: only its presence counts. */
const Render = (() => {}) as unknown as Component<GroupRenderProps>;

// A page: a group with a render in a tab, holding a list and a list in a tab of its own; a list;
// a group without a render; a group with a render hidden by its condition; and a block whose
// group has a render too deep to be used.
const tiles = blocks('tiles', [note]);
const extras = blocks('extras', [note]);
const hero = group('hero')
  .fields(text('title'), tiles, tabs(tab('more').fields(extras)))
  .render(Render);
const quote = block('quote').fields(
  text('text'),
  group('source').fields(text('author')).render(Render)
);
const later = group('later')
  .fields(text('title'))
  .render(Render)
  .condition(() => false);
const pageSections = blocks('sections', [note, quote]);
const pageFields = [
  text('title'),
  tabs(tab('layout').fields(hero, pageSections)),
  group('meta').fields(blocks('gallery', [note])),
  later
];
const pageDoc = {
  title: 'Home',
  layout: {
    hero: { title: 'Hi', tiles: [blockOf('note')] },
    sections: [{ ...blockOf('quote'), source: { author: 'Ann' } }]
  },
  meta: { gallery: [] }
};
/** The form shows every field but `later`, as its condition says. */
const showsAll: Shows = (field) => field.name !== 'later';
const page: Source = { fields: pageFields, doc: pageDoc, shows: showsAll };

describe('the slots of the document', () => {
  it('are its lists and its groups with a render, in config order, through its tabs', () => {
    const slots = slotsOf(pageFields, '', showsAll);

    expect(slots.map((slot) => [slot.kind, slot.path])).toEqual([
      ['node', 'layout.hero'],
      ['list', 'layout.sections']
    ]);
    expect(slots[0]).toEqual({
      kind: 'node',
      path: 'layout.hero',
      name: 'layout.hero',
      label: 'Hero',
      builder: hero
    });
  });

  it('leave a group without a render whole, its lists included', () => {
    const paths = slotsOf(pageFields, '', showsAll).map((slot) => slot.path);

    expect(paths).not.toContain('meta');
    expect(paths).not.toContain('meta.gallery');
  });

  it('leave out a group its condition hides', () => {
    expect(slotsOf(pageFields, '', () => true).map((slot) => slot.path)).toContain('later');
    expect(slotsOf(pageFields, '', showsAll).map((slot) => slot.path)).not.toContain('later');
  });
});

describe('listsOf', () => {
  it('keeps the lists of a holder, never a group: a render below the document is not read', () => {
    expect(listsOf(quote.get.fields, 'layout.sections.0', () => true)).toEqual([]);
    expect(slotsOf(quote.get.fields, 'layout.sections.0', () => true)).toHaveLength(1);
  });
});

describe('groupNode', () => {
  const heroSlot = slotsOf(pageFields, '', showsAll)[0] as NodeSlot;

  it('is the group where the slot puts it, its object, its fields, its lists and its icon', () => {
    const node = groupNode({ slot: heroSlot, doc: pageDoc, shows: showsAll, depth: 1 });

    expect(node).toMatchObject({
      kind: 'group',
      path: 'layout.hero',
      key: 'layout.hero',
      title: 'Hero',
      icon: GroupIcon,
      depth: 1,
      builder: hero
    });
    expect(node.value).toBe(pageDoc.layout.hero);
    expect(node.fields).toBe(hero.get.fields);
    expect(node.slots.map((slot) => [slot.path, slot.name])).toEqual([
      ['layout.hero.tiles', 'tiles'],
      ['layout.hero.more.extras', 'more.extras']
    ]);
  });

  it('holds `{}` while the document has no object for the group', () => {
    expect(groupNode({ slot: heroSlot, doc: {}, shows: showsAll }).value).toEqual({});
  });
});

describe('findNode, on a group', () => {
  it('is the group with a render placed in the document or in a tab', () => {
    expect(findNode(page, 'layout.hero')).toMatchObject({ kind: 'group', path: 'layout.hero' });
  });

  it('reads the place in the config, not the condition', () => {
    expect(findNode(page, 'later')).toMatchObject({ kind: 'group', path: 'later' });
  });

  it('is nothing for a group without a render, one deeper, a list, or the document', () => {
    expect(findNode(page, 'meta')).toBeNull();
    expect(findNode(page, 'layout.sections.0.source')).toBeNull();
    expect(findNode(page, 'layout.sections')).toBeNull();
    expect(findNode(page, '')).toBeNull();
  });
});

describe('findHolder, with groups', () => {
  it('is the group for a list it holds, in its own fields or in a tab', () => {
    expect(findHolder(page, 'layout.hero.tiles')?.path).toBe('layout.hero');
    expect(findHolder(page, 'layout.hero.more.extras')?.path).toBe('layout.hero');
  });

  it('is nothing for a list in a group without a render', () => {
    expect(findHolder(page, 'meta.gallery')).toBeNull();
  });

  it('is the block for a list in a block of the group', () => {
    const grids: Source = {
      fields: [
        group('hero')
          .fields(blocks('tiles', [grid]))
          .render(Render)
      ],
      doc: { hero: { tiles: [{ ...blockOf('grid'), items: [] }] } },
      shows: () => true
    };

    expect(findHolder(grids, 'hero.tiles.0.items')?.path).toBe('hero.tiles.0');
  });
});

describe('blockNode, holding a group with a render', () => {
  it('has no slot for it: the render is too deep', () => {
    const node = blockNode({
      list: 'layout.sections',
      index: 0,
      block: blockOf('quote'),
      builder: pageSections,
      shows: () => true
    });

    expect(node.slots).toEqual([]);
    expect(findHolder(page, 'layout.sections.0.source')).toBeNull();
  });
});

describe('showsWay', () => {
  /** `source` with a `shows` that records what it is asked, and refuses `hidden`. */
  const asking = (base: Source, hidden: string[] = []) => {
    const asked: [string, string][] = [];
    const shows: Shows = (field, path) => {
      asked.push([field.name, path]);
      return !hidden.includes(path);
    };
    return { source: { ...base, shows }, asked };
  };

  it('asks each field on the way, the one at the end included; a block and a tab ask nothing', () => {
    const { source: shown, asked } = asking(source);

    expect(showsWay(shown, 'sections.1.more.cards')).toBe(true);
    expect(asked).toEqual([
      ['sections', 'sections'],
      ['cards', 'sections.1.more.cards']
    ]);
  });

  it('asks a group on the way to a list, and a tree, whose item asks nothing', () => {
    const groupWay = asking(source);
    expect(showsWay(groupWay.source, 'sections.1.extra.notes')).toBe(true);
    expect(groupWay.asked.map(([, path]) => path)).toEqual([
      'sections',
      'sections.1.extra',
      'sections.1.extra.notes'
    ]);

    const treeWay = asking(source);
    expect(showsWay(treeWay.source, 'links.0.badges')).toBe(true);
    expect(treeWay.asked.map(([, path]) => path)).toEqual(['links', 'links.0.badges']);
  });

  it('is false when a field on the way is hidden: the group, the blocks field, or the list', () => {
    expect(showsWay(asking(source, ['sections.1.extra']).source, 'sections.1.extra.notes')).toBe(
      false
    );
    expect(showsWay(asking(source, ['sections']).source, 'sections.1.items')).toBe(false);
    expect(showsWay(asking(source, ['sections.1.items']).source, 'sections.1.items')).toBe(false);
  });

  it('asks a group without a render on the way to its list, and a group node itself', () => {
    expect(showsWay(asking(page, ['meta']).source, 'meta.gallery')).toBe(false);
    expect(showsWay(page, 'later')).toBe(false);

    const hero = asking(page);
    expect(showsWay(hero.source, 'layout.hero.tiles')).toBe(true);
    expect(hero.asked.map(([, path]) => path)).toEqual(['layout.hero', 'layout.hero.tiles']);
  });
});

describe('unusedRenders', () => {
  /** A group with a render, named `name`. */
  const drawn = (name: string) => group(name).fields(text('title')).render(Render);

  it('answers a render in a block, the block type named', () => {
    expect(unusedRenders(pageFields)).toEqual(['layout.sections.quote.source']);
  });

  it('answers a render in a group, with a render or without one', () => {
    const fields = [
      group('banner').fields(drawn('credit')).render(Render),
      group('meta').fields(drawn('card'))
    ];

    expect(unusedRenders(fields)).toEqual(['banner.credit', 'meta.card']);
  });

  it('answers a render in a tree item, which adds nothing to the path', () => {
    expect(unusedRenders([tree('links').fields(text('label'), drawn('badge'))])).toEqual([
      'links.badge'
    ]);
  });

  it('answers a render in a tab of a block', () => {
    const shelf = block('shelf').fields(tabs(tab('more').fields(drawn('aside'))));

    expect(unusedRenders([blocks('plain', [shelf])])).toEqual(['plain.shelf.more.aside']);
  });

  it('answers no group of the first level: in the document or in its tabs, with a condition', () => {
    const fields = [
      drawn('hero'),
      tabs(tab('layout').fields(drawn('banner'), tabs(tab('inner').fields(drawn('footer'))))),
      drawn('later').condition(() => false)
    ];

    expect(unusedRenders(fields)).toEqual([]);
  });

  it('answers nothing for a group without a render', () => {
    const quoted = block('quote').fields(group('source').fields(text('author')));

    expect(unusedRenders([blocks('plain', [quoted])])).toEqual([]);
  });
});
