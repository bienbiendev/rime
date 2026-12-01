# Focus mode on the document

Focus mode shows one document: its pieces on the stage, their tree in the layers, the selected
piece's fields in the inspector. A piece is a block, as today, or a group that has a `render`.
A blocks list is one way in, the document is another.

```ts
// fink, pages: tabs(attributes, layout, booking)
tab('layout').fields(
  group('hero').fields(…).render(HeroRender),   // a piece
  blocks('sections', […]).localized(),          // a list of pieces
  group('footer').fields(…)                     // no render: stays in the form
)
```

```
?focus=                      stage                     layers
                             ┌ HeroRender ┐            Page title
                             │ Title      │              Header
                             │ MixedContent              Sections
                             └ +          ┘                Title
                                                           Texte & Image
```

The form does not change for a field without a render. A group with one is a card that shows its
`preview` and opens focus; it never draws its `render` in the form.

**Measured at `ebd12571`.**

---

## 1. The model

| Word   | Is                                                              | Path                |
| ------ | --------------------------------------------------------------- | ------------------- |
| node   | a block, or a first-level group with a `render`                 | `layout.sections.1`, `layout.hero` |
| list   | a blocks field: nodes that are added, moved and removed         | `layout.sections`   |
| slot   | what a holder shows, in config order                            |                     |
| holder | the document, or a node                                         | `''`, a node's path |

A block moves, duplicates and is removed. A group node does none of these: it behaves as the
narrowed block does today, and what is added goes inside it.

### The walk

```ts
// The slots of a holder: its own fields in order, and the fields of its tabs.
slotsOf(pages.fields, '')
// [ { kind: 'node', path: 'layout.hero',     name: 'layout.hero' },
//   { kind: 'list', path: 'layout.sections', name: 'layout.sections' } ]
```

| Holder       | Its slots                                    |
| ------------ | -------------------------------------------- |
| the document | its blocks lists, and its groups with a render |
| a node       | its blocks lists                             |

A group's render counts at the first level only: under the document, or under one of its tabs.
There is no render inside a render. A block's render draws the block's groups itself: their
values are in `block`, and an inline field takes `{path}.source.author`.

A group without a render is not passed through. It holds fields a stage would not show, so it
stays whole where it is: in the form, or in the inspector of the node that holds it. A group
whose blocks belong on the stage gets a render, and the list is then its slot.

| Config                                                    | In focus                                               |
| --------------------------------------------------------- | ------------------------------------------------------ |
| a group with a render, under the document or a tab        | a slot of the document                                 |
| a blocks list inside a group with a render                | a slot of that group: `children('columns')` draws it   |
| a blocks list in a tab of a block                         | a slot of the block: `children('more.cards')`          |
| a blocks list in a group without a render                 | no slot: "Open the editor" on it opens the list alone  |
| a group with a render anywhere deeper: in a block, in another group | a group without a render: its `render` is not read |
| anything inside a tree item                               | not a node: a field in the inspector, as today (§9)    |
| a field hidden by its condition, or closed to the user    | no slot                                                |

A list a render does not draw is still in the layers.

### What `?focus=` names

```
?focus=                    the document: its slots
?focus=layout.sections     a list, as today
?focus=layout.sections.1   a block and what it holds, as today
?focus=layout.hero         a group node and what it holds
```

`path` is `string | null`: `''` is the document, `null` is closed. Every `if (path)` of
`focus.svelte.ts` and the `{#if focus?.path}` of `Document.svelte` become `!== null`.

---

## 2. The API

```ts
// fields/group/index.ts
/** The component drawn for the group on the stage of focus mode. */
render(component: Component<GroupRenderProps>) {
  this.field.render = component;
  return this;
}

/** `BlockRenderProps`, with `group` where a block has `block`. */
export type GroupRenderProps = {
  /** The group value: `{ title, image }`. `{}` while the document holds none. */
  group: Dic;
  /** `layout.hero` */
  path: string;
  /** The group's field builders, for `RenderFields` and the inline fields. */
  fields: FieldBuilder<Field>[];
  form: DocumentFormContext;
  locale: string | undefined;
  /** The lists the group holds, drawn by name as a block's are. */
  children?: Snippet<[name?: string, options?: { class?: string }]>;
};
```

- `preview()` and `FieldsPreviewProps` do not change.
- `GroupRenderProps` is exported from `rimecms/types`, next to `BlockRenderProps`.
- `BlockRenderProps` does not change. A list in a tab of the block is named with the tab:
  `children('more.cards')`.

The inline fields need nothing: they take `{ path, config, form }`, which a group's render has.

```svelte
<!-- fink, HeroRender.svelte -->
<script lang="ts">
  const { group, path, fields, form }: GroupRenderProps = $props();
</script>

<TextInline as="h1" path="{path}.title" config={textField(fields, 'title')} {form} />
<RelationInline path="{path}.image" config={relationField(fields, 'image')} {form}>…</RelationInline>
```

A group that holds blocks works as a block that holds blocks:

```ts
group('footer').fields(toggle('access'), blocks('columns', [link])).render(FooterRender)
```

```svelte
<!-- FooterRender.svelte: the list, its blocks selectable, its `+` after them -->
{@render children?.('columns', { class: 'footer-columns' })}
```

`columns` is under Footer in the layers, and `access` is in the inspector when Footer is selected.

---

## 3. The tree

A new `focus/tree.ts`, plain functions over the config and the document, with a `tree.spec.ts`.

```ts
type Base = {
  /** `sections.0`, `layout.hero` */
  path: string;
  /** What a list keys it by: the block's id, or the path of a node that never moves. */
  key: string;
  title: string;
  icon?: Component<IconProps>;
  /** The block, or the group's object. */
  value: Dic;
  fields: FieldBuilder[];
  /** The lists it holds. */
  slots: ListSlot[];
  depth: number;
};
export type BlockNode = Base & {
  kind: 'block';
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

export function slotsOf(fields, path, shows: (field, path) => boolean): FocusSlot[];
```

`slotsOf` enters one kind of field: a container with no name of its own, tabs, whose branches
`field.use.nodes()` gives. It enters neither a group nor a tree. The document keeps every slot;
a node keeps the lists.

`FocusNode` replaces `LayerRow`: `row.block` is `node.value`, `row.children` is `node.slots`.

---

## 4. The focus state

`focus.svelte.ts`

| Today                         | Becomes                                                                   |
| ----------------------------- | ------------------------------------------------------------------------- |
| `rowsOf(list)`                | `nodesOf(list)`: a list's blocks as `BlockNode`s                          |
|                               | `nodeAt(path)`: the block, or the first-level group node there, or nothing |
| `rootRows()`                  | `stage()`: the slots on stage: the document's, one list, or one node      |
| `walk`                        | walks slots: a list gives its nodes, a node itself, then each one's lists |
| `narrowed`, `endsOnBlock`     | `narrowed = nodeAt(path)`                                                 |
| `movableAt()`                 | the selected node when it is a block and not the narrowed one             |
| `homeList()`                  | the open list, else the first list among the stage's slots                |
| `isTarget`                    | the document when it has a slot, a list, or a node                        |
| `breadcrumb()`                | a group node on the way adds its label                                    |
| `up()`, opened by the address | a block goes to its list, a group node to the document; a list and the document close |
|                               | `holderOf(list)`: the node that has the list as a slot, or nothing        |

The block operations do not change. They act on `movableAt()`, so a selected group node offers
none; an insert with a group node selected goes to its first list, as with the narrowed block,
and to the first list of the stage when the group holds none. Paste is offered wherever an
insert has somewhere to go. A stage with no list shows no Blocks tab, and "/" does nothing.

The stage scrolls the selected node into view when the selection changes: from a card, the
layers, "go to", the keys.

`getFocusContext(form)` answers the context only for the form that made it. A nested create and
the form of a rich-text fields node get nothing, whatever their place in the component tree. The
field components call it with their form; the overlay's own components call it with none, as
today.

Removing a block asks first when the block holds a block in any of its lists: at the top level,
in a tab, in a group, shown or hidden. An address opens a list or a node only when the form
shows every field on the way to it.
`Blocks.svelte` reads it the same way. "Open the editor" on a list opens the node that has it
as a slot, as today for a block. Any other list opens alone: one of the document, as today, and
one behind a group without a render.

---

## 5. The components

| File                | Holds                                                                              |
| ------------------- | ---------------------------------------------------------------------------------- |
| `Stage.svelte`      | the stage's slots in order: a list is a `Renders`, a group node a `RenderNode`; a label above each list when the stage has several slots |
| `Renders.svelte`    | one list: the sortable container, a `RenderNode` per block, the empty line, the `+` |
| `RenderNode.svelte` | one node, out of `Renders`: the selectable wrapper, the bar above a block, the render in its boundary or `DefaultRender`, and `children`, which draws the node's lists by name as `nested` does today |
| `LayersRow.svelte`  | one node's row and its lists under it, out of `LayersList`; a group node's row has no grip and sits outside the sortable lists |
| `Layers.svelte`     | the root, then the stage's slots: a `LayersList` or a `LayersRow`                  |
| `Inspector.svelte`  | `focus.currentNode`. Its fields without the lists that are its slots, at the top level and inside a tab; a tab left with no field is not drawn. A group among them is a group of the form, which unfolds |
| `DefaultRender.svelte` | takes a node; a group whose render threw falls back to it                       |
| `BlocksFocus.svelte` | the stage is `<Stage />`; the block commands are offered for a block, "go to" for every node |

A group node's wrapper is a `.rz-renders__item` with `data-kind="group"`: same frame, same click.
It is never a direct child of a sortable list, so it does not drag.

The markup of a list and of a narrowed block does not change: `blocks-focus.test.ts` passes
untouched, and that is the check for landing 1.

---

## 6. The group card in the form

`Group.svelte`

```ts
const focus = getFocusContext(form);
const nodePath = $derived(normalizeFieldPath(path));
// A first-level group with a render, in the document's own form.
const focusable = $derived(!!focus?.nodeAt(nodePath));

function edit() {
  focus.open('', nodePath);
  focus.inspect();
}
```

A group without a render does not change, with or without a `preview`: it folds on its preview
and unfolds on its fields.

A first-level group with a render never unfolds. A click on it opens the document's stage, the
group selected, its fields in the panel.

Anywhere else a render is not read, and the group folds and unfolds: inside a block, inside
another group, in a tree item, in live edit, in a nested create.

A render placed too deep says so in the console. The warning comes from the config, not from
what is mounted: `setFocusContext` walks the document's fields once, through tabs, groups, block
types and tree items, and warns once per path for as long as the page lives.

```ts
// block('quote').fields(group('source').fields(…).render(SourceRender)), in blocks('plain', …)
// → group at plain.quote.source: render() is not used. Focus mode draws a group placed in the
//   document or in a tab.
```

A first-level group does not warn, whatever its condition. Live edit and a nested create make no
focus context, and do not warn either.

A focusable card:

- shows `FieldsPreview`: the group's `preview` when it has one, the rows of values otherwise;
- does not read the open state the browser remembers;
- has `Maximize2` where the chevron is, no `aria-expanded`, and `data-focus-open={nodePath}`;
- is marked invalid when the form holds an error under its path, as `LayersList.svelte:26` does
  for a row. Its fields are not in the card to carry the mark.

---

## 7. The document's stage

| Way in                                   | Opens                                    |
| ---------------------------------------- | ---------------------------------------- |
| "Open the editor" in the document header | `?focus=`                                |
| ⌘K, "Open the editor"                    | `?focus=`                                |
| a first-level group card                 | `?focus=`, the group selected            |
| the title crumb, from any focus          | `?focus=`                                |
| "Open the editor" on a blocks field      | the list, as today                       |

- The header button and the command show when the document has a slot.
- The title crumb closes focus today. The `X` beside it still does. The test at
  `blocks-focus.test.ts:411` closes with the `X`.
- The crumbs: *Page title › Footer › Columns*. A group node's crumb narrows to it.
- The root of the layers is the document's title. With nothing selected, the panel is on Layers,
  or on Add when the stage holds a list.
- Blocks drag from one list of the stage to another when the target takes their type: the lists
  are in one sortable group already.
- The header's count of blocks is left out on the document.
- "Add a block or type /" is under each list of the document's stage and adds to that list; an
  empty list has it too. "/" and the palette add to the first list when nothing is selected.

---

## 8. Live edit

`LiveEditPanel.svelte` makes its form without a focus context. `getFocusContext(form)` answers
nothing there, and the card is the one of today. No code, one test.

---

## 9. Later: a tree, a render on any field

Neither is built here. What each needs, so this plan leaves room for it:

**A tree.** An item is a third kind of node, in a second kind of list.

- `tree('links').render(ItemRender)`, with `children()` for its `_children`.
- `form.tree`, document-wide and by path, with the calls focus makes on `form.blocks`: `list`,
  `insert`, `move`, `remove`, `duplicate`, `accepts`. `useTree` (documentForm.svelte.ts:171) goes
  through it, so its `stamp` follows a change made in focus. `accepts` is the `maxDepth` test.
- `slotsOf` enters a tree that has a render, and `nodesOf` reads `_children`.
- Paths already fit: `parseBlockPath('links.0._children.1')` is the list and the index.
- A tree has one type: the picker is skipped, as for a list of one type.

**A group's render inside a block or a group.** Today's warning becomes behaviour.

- `rowsOf` keeps a group with a render among a node's children, and `children('source')` draws
  it with `RenderNode`.
- The layers get its row under its parent: no grip, outside the sortable list.
- In the inspector it is a closed box that selects it.
- From the form, it opens focus on its block: `focus.open('sections.0', 'sections.0.source')`.

**Any field.** `render()` moves up to `FormFieldBuilder`, a fourth kind `field` with no slot:
`{ value, path, config, form, locale }`. `slotsOf` already stops at a field with a render.

---

## 10. Landings

Each one ships alone, the suite green.

1. **The tree, nothing new on screen.** `tree.ts` and its spec, `focus.svelte.ts` on nodes, the
   component split of §5, `getFocusContext(form)`. Answers 105-09 in two parts: a list in a tab
   of a block shows on the stage; a list in a group of a block opens alone from its "Open the
   editor", where today the stage is empty. The issue's "Expected" is rewritten to say so, then
   its file moves to `notes/issues/archive/`.
2. **The document's stage.** `''` as a target, §7.
3. **Group nodes.** §2, the document's group slots in `slotsOf`, `nodeAt` for a group, §6.
4. **Names.** No behaviour changes.

   | Today                                      | Becomes                               |
   | ------------------------------------------ | ------------------------------------- |
   | `fields/blocks/component/focus/`           | `panel/components/sections/focus/`    |
   | `BlocksFocus.svelte`                       | `Focus.svelte`                        |
   | `setBlocksFocusContext`, `rime.blocks-focus` | `setFocusContext`, `rime.focus`     |
   | `PageState.blocksFocus`, `blocksFocusDepth` | `focus`, `focusDepth`                |
   | `.rz-blocks-focus`, `.rz-blocks-focus__*`  | `.rz-focus`, `.rz-focus__*`           |
   | the sortable group `rz-blocks-layers`      | `rz-focus-layers`                     |

   The classes are in `BlocksFocus.svelte` only, and in 58 selectors of four test files
   (`blocks-focus`, `commands`, `read-only`, `relation-upload`). `rz-renders`, `rz-layers`,
   `rz-inspector`, `rz-palette` and `rz-default-render` name no block and stay. `rz-block-tile`
   is the tile of a block type and stays.

---

## 11. Tests

`tests/fields/lib/+rime/pages.ts`: a first-level group with a render, an inline text and a blocks
list; a `render` on the quote's `source`, inside a block; the config of 105-09.

| Landing | Test                                                                                         |
| ------- | -------------------------------------------------------------------------------------------- |
| 1       | `tree.spec.ts`: tabs passed through; a plain group and a tree not entered; a hidden field out |
| 1       | a list in a tab of a block shows on the stage and in the layers, and takes a new block       |
| 1       | "Open the editor" on a list in a plain group of a block opens that list alone                |
| 2       | the header button opens `?focus=`; two lists show under their labels; a block drags across   |
| 2       | the title crumb opens the document's stage from a list; a reload on `?focus=` reopens it     |
| 3       | the card shows the preview rows, never the render; a click opens the stage, the group selected |
| 3       | typing in the inspector changes the render; typing in the render's inline text changes the field |
| 3       | a group node has no bar, and Backspace does not remove it                                    |
| 3       | a group with a render and a list: its render places the list, `+` adds a block, its other fields are in the inspector |
| 3       | a group with a render inside a block unfolds in the inspector, and is no row of the layers (`blocks-focus.test.ts:690` passes as it is) |
| 3       | `?focus=layout.hero` narrows to the group; Escape goes to the document's stage               |
| 3       | a render on a group inside a block or inside a group warns in the console; a first-level one hidden by its condition does not |
| 3       | a required field left empty marks the card invalid after a save                              |
| 3       | in live edit the same group unfolds inline, and no focus overlay shows                       |
| 3       | `render.test-d.ts` for `GroupRenderProps`                                                    |

---

## 12. Changesets and docs

One file each:

```md
Fixed: a blocks list inside a tab of a block shows in focus mode, and "Open the editor"
on a list inside a group of a block opens that list, not an empty stage.                (patch)
Fixed: in a document created from a relation field, a blocks field no longer shows
"Open the editor", which opened the focus mode of the document under it.                (patch)
Fixed: an address whose `?focus=` names a block that is not there opens the document.   (patch)
Fixed: focus mode opens on a blocks list inside a tree item.                            (patch)
Fixed: removing a block in focus mode asks first whenever it holds blocks.              (patch)
Fixed: an address whose `?focus=` names a list the form does not show opens the
document.                                                                               (patch)
Added: focus mode opens on the whole document, from "Open the editor" in its header.    (minor)
Changed: in focus mode, the document's title in the breadcrumb opens the document's
stage; the X closes focus.                                                              (minor)
Added: `group().render()` makes the group a piece of focus mode, with its fields in the
inspector; in the form the group is a card that opens it.                               (minor)
Changed: the classes of the focus overlay are `.rz-focus` and `.rz-focus__*`, in place
of `.rz-blocks-focus` and `.rz-blocks-focus__*`. A project style that names them
follows.                                                                                (minor)
```

Docs (`@rimecms/apps/docs`): the focus mode page, from blocks to the document; `group().render()`
and `GroupRenderProps`, and that a render counts at the first level only.

---

## State on 2026-12-01

The four landings and their review fixes are on `develop`, 15 commits, up to `46897d04`.
`bun run check` is clean on the fields, multilang and basic fixtures, and `bunx vitest run src`
passes.

The last commit lets Escape and the back button step between two levels of focus mode while the
form has changes: SvelteKit 3 runs a real navigation for a step back onto a pushed entry, and the
leave guard held it.

The owner ran the e2e suite on the branch. `check:circular-deps` reports six cycles, none through
a focus file: of the files they name, the focus work changed a comment in `fields/blocks/index.ts`
and one type export in `fields/types.ts`, and no import.

The docs are updated, uncommitted, in `@rimecms/apps/docs`: `docs/05-fields/01-blocks.md` (focus
mode on the document) and `docs/05-fields/08-group.md` (`preview`, `render`).

---

## Left out

- The document's other fields in focus mode: the title, the tabs without a piece. They stay in
  the form.
- 105-11, the group's open-state key.

## To check while building

- `stage()` and `nodeAt` are derived once per change, not read again by every row.
