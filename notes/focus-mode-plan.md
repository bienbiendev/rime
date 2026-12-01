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
| node   | a block, or a group with a `render`                             | `layout.sections.1`, `layout.hero` |
| list   | a blocks field: nodes that are added, moved and removed         | `layout.sections`   |
| slot   | what a holder shows, in config order: a list or a group node    |                     |
| holder | the document, or a node                                         | `''`, a node's path |

A block moves, duplicates and is removed. A group node does none of these: it behaves as the
narrowed block does today, and what is added goes inside it.

### The walk

One rule, for the document and for every node:

```ts
// The slots of a holder: its fields in order, tabs and groups without a render passed through.
// The walk stops at a blocks field (a list) and at a group with a render (a node).
slotsOf(pages.fields, '')
// [ { kind: 'node', path: 'layout.hero',     name: 'layout.hero' },
//   { kind: 'list', path: 'layout.sections', name: 'layout.sections' } ]
```

So the stage draws the first pieces met on each branch, and no deeper. What a piece holds is its
own: its render places it.

| Config                                                    | In focus                                               |
| --------------------------------------------------------- | ------------------------------------------------------ |
| a group with a render, under the document or a tab        | a slot of the document                                 |
| a blocks list in a group without a render                 | a slot of the document, named `footer.columns`         |
| a group with a render inside a block, or inside another   | a slot of that node: `children('source')` draws it     |
| a blocks list inside a group with a render                | a slot of that node: `children('items')` draws it      |
| a blocks list in a group or a tab of a block              | a slot of the block, `children('extra.cards')` (closes 105-09) |
| anything inside a tree item                               | not a node: a field in the inspector, as today (§9)    |
| a field hidden by its condition, or closed to the user    | no slot                                                |

A slot a render does not draw is still in the layers, and its fields in the inspector.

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
  /** `layout.hero`, or `sections.1.source` inside a block. */
  path: string;
  /** The group's field builders, for `RenderFields` and the inline fields. */
  fields: FieldBuilder<Field>[];
  form: DocumentFormContext;
  locale: string | undefined;
  /** The slots the group holds, drawn by name as a block's are. */
  children?: Snippet<[name?: string, options?: { class?: string }]>;
};
```

- `preview()` and `FieldsPreviewProps` do not change.
- `GroupRenderProps` is exported from `rimecms/types`, next to `BlockRenderProps`.
- `children(name)` of a block's render now takes a slot name, a list or a group node. A name
  that is a field of the block reads as today.

The inline fields need nothing: they take `{ path, config, form }`, which a group's render has.

```svelte
<!-- fink, HeroRender.svelte -->
<script lang="ts">
  const { group, path, fields, form }: GroupRenderProps = $props();
</script>

<TextInline as="h1" path="{path}.title" config={textField(fields, 'title')} {form} />
<RelationInline path="{path}.image" config={relationField(fields, 'image')} {form}>…</RelationInline>
```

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
  slots: FocusSlot[];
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

/** `name` is the path from the holder: `items`, `extra.cards`. */
export type FocusSlot = { path: string; name: string; label: string } & (
  | { kind: 'list'; builder: BlocksBuilder }
  | { kind: 'node'; builder: GroupFieldBuilder }
);

export function slotsOf(fields, path, shows: (field, path) => boolean): FocusSlot[];
```

`slotsOf` reads the branches from `field.use.nodes()`, so tabs and groups need no case of their
own. A branch with a `storage` is rows of its own, a tree: the walk does not enter it.

`FocusNode` replaces `LayerRow`: `row.block` is `node.value`, `row.children` is `node.slots`.

---

## 4. The focus state

`focus.svelte.ts`

| Today                         | Becomes                                                                   |
| ----------------------------- | ------------------------------------------------------------------------- |
| `rowsOf(list)`                | `nodesOf(list)`: a list's blocks as `BlockNode`s                          |
|                               | `nodeAt(path)`: the block or the group node there, or nothing             |
| `rootRows()`                  | `stage()`: the slots on stage: the document's, one list, or one node      |
| `walk`                        | walks slots: a list gives its nodes, a node itself, then each one's slots |
| `narrowed`, `endsOnBlock`     | `narrowed = nodeAt(path)`                                                 |
| `movableAt()`                 | the selected node when it is a block and not the narrowed one             |
| `homeList()`                  | the open list, else the first list among the stage's slots                |
| `isTarget`                    | the document when it has a slot, a list, or a node                        |
| `breadcrumb()`                | a group node on the way adds its label                                    |
| `up()`, opened by the address | a narrowed node goes to its holder; a list and the document close         |
| `open(target, selected)`      | on a node too, `selected` wins over the node itself                       |
|                               | `holderOf(path)`: the nearest block above, else `''`                      |

The block operations do not change. They act on `movableAt()`, so a selected group node offers
none; an insert with a group node selected goes to its first list, as with the narrowed block.

`getFocusContext(form)` answers the context only for the form that made it. A nested create and
the form of a rich-text fields node get nothing, whatever their place in the component tree.
`Blocks.svelte` reads it the same way, and takes its `focusTarget` from `holderOf`.

---

## 5. The components

| File                | Holds                                                                              |
| ------------------- | ---------------------------------------------------------------------------------- |
| `Slots.svelte`      | a holder's slots in order: a list is a `Renders`, a node a `RenderNode`; a label above each list when there are several |
| `Renders.svelte`    | one list: the sortable container, a `RenderNode` per block, the empty line, the `+` |
| `RenderNode.svelte` | one node, out of `Renders`: the selectable wrapper, the bar above a block, the render in its boundary or `DefaultRender`, and `children`, which is `Slots` filtered by name |
| `LayersSlots.svelte`, `LayersRow.svelte` | the same split of `LayersList`; a group node's row has no grip and sits outside the sortable lists |
| `Inspector.svelte`  | `focus.currentNode`. Its fields, the blocks fields left out as today; a group node among them stays a card (§6) |
| `DefaultRender.svelte` | takes a node; a group whose render threw falls back to it                       |
| `BlocksFocus.svelte` | the stage is `<Slots slots={focus.stage()} />`; the block commands are offered for a block, "go to" for every node |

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
const focusable = $derived(!!config.get.render && !!focus?.nodeAt(nodePath));

function edit() {
  if (focus.path === null) focus.open(focus.holderOf(nodePath), nodePath);
  else focus.select(nodePath);
  focus.inspect();
}
```

| Card                      | Click                                                            |
| ------------------------- | ---------------------------------------------------------------- |
| in the form, `layout.hero` | the document's stage, the hero selected, its fields in the panel |
| in the form, in a block   | focus narrowed to that block, the group selected                 |
| in the inspector          | the group selected: its fields replace the block's               |
| in live edit, a nested create, a tree item | not focusable: folds and unfolds as today        |

A focusable card:

- shows `FieldsPreview`: the group's `preview` when it has one, the rows of values otherwise;
- never unfolds: the open state the browser remembers is not read;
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
- The crumbs: *Page title › Sections › Quote › Source*. A group node's crumb narrows to it.
- The root of the layers is the document's title. With nothing selected, the panel is on Layers,
  or on Add when the stage holds a list.
- Blocks drag from one list of the stage to another when the target takes their type: the lists
  are in one sortable group already.
- The header's count of blocks is left out on the document.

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

**Any field.** `render()` moves up to `FormFieldBuilder`, a fourth kind `field` with no slot:
`{ value, path, config, form, locale }`. `slotsOf` already stops at a field with a render.

---

## 10. Landings

Each one ships alone, the suite green.

1. **The tree, nothing new on screen.** `tree.ts` and its spec, `focus.svelte.ts` on nodes, the
   component split of §5, `getFocusContext(form)`. Closes 105-09: one test, then its file moves
   to `notes/issues/archive/`.
2. **The document's stage.** `''` as a target, §7.
3. **Group nodes.** §2, the `node` slot in `slotsOf`, `nodeAt` for a group, §6.
4. **Names.** `fields/blocks/component/focus/` moves to `panel/components/sections/focus/`;
   `BlocksFocus` is `Focus`, `setBlocksFocusContext` is `setFocusContext`, `PageState.blocksFocus`
   is `focus`. The `rz-blocks-focus`, `rz-renders` and `rz-layers` classes stay: project styles
   name them. No behaviour changes.

---

## 11. Tests

`tests/fields/lib/+rime/pages.ts`: a first-level group with a render and an inline text, a
`render` on the quote's `source`, and the config of 105-09.

| Landing | Test                                                                                         |
| ------- | -------------------------------------------------------------------------------------------- |
| 1       | `tree.spec.ts`: tabs and plain groups passed through, a tree not entered, a hidden field out |
| 1       | a list in a group of a block shows on the stage and in the layers, and takes a new block     |
| 2       | the header button opens `?focus=`; two lists show under their labels; a block drags across   |
| 2       | the title crumb opens the document's stage from a list; a reload on `?focus=` reopens it     |
| 3       | the card shows the preview rows, never the render; a click opens the stage, the group selected |
| 3       | typing in the inspector changes the render; typing in the render's inline text changes the field |
| 3       | a group node has no bar, and Backspace does not remove it                                    |
| 3       | in a block: the card in the inspector selects the group; the layers show it under the block  |
| 3       | `?focus=layout.hero` narrows to the group; Escape goes to the document's stage               |
| 3       | a required field left empty marks the card invalid after a save                              |
| 3       | in live edit the same group unfolds inline, and no `.rz-blocks-focus` shows                  |
| 3       | `render.test-d.ts` for `GroupRenderProps`                                                    |

---

## 12. Changesets and docs

One file each:

```md
Fixed: a blocks list inside a group or a tab of a block shows in focus mode.            (patch)
Added: focus mode opens on the whole document, from "Open the editor" in its header.    (minor)
Changed: in focus mode, the document's title in the breadcrumb opens the document's
stage; the X closes focus.                                                              (minor)
Added: `group().render()` makes the group a piece of focus mode, with its fields in the
inspector; in the form the group is a card that opens it.                               (minor)
```

Docs (`@rimecms/apps/docs`): the focus mode page, from blocks to the document; `group().render()`
and `GroupRenderProps`; `children(name)` with a slot name.

---

## Left out

- The document's other fields in focus mode: the title, the tabs without a piece. They stay in
  the form.
- A way to keep a blocks list off the document's stage.
- 105-11, the group's open-state key.

## To check while building

- The stage scrolls the selected node into view when focus opens with one.
- `stage()` and `nodeAt` are derived once per change, not read again by every row.
