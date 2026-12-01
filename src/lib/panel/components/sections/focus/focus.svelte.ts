import type { FieldBuilder } from '#lib/core/fields/builders/index.js';
import { initialValues } from '#lib/core/fields/initial.js';
import {
  blockPath,
  parseBlockPath,
  shiftListPath,
  type BlockAt
} from '#lib/panel/context/blocks-ops.js';
import type { DocumentFormContext } from '#lib/panel/context/documentForm.svelte.js';
import { titleOrUntitled } from '#lib/panel/util/title.js';
import { pushState, replaceState } from '$app/navigation';
import { page } from '$app/state';
import { getContext, setContext } from 'svelte';
import { SvelteSet } from 'svelte/reactivity';
import {
  blockNode,
  endsOnIndex,
  findHolder,
  findNode,
  groupNode,
  listSlot,
  showsWay,
  slotsOf,
  unusedRenders,
  type BlockNode,
  type FocusNode,
  type FocusSlot,
  type GroupNode,
  type NodeSlot,
  type Shows,
  type Source
} from './tree.js';

const KEY = 'rime.focus';

/**
 * The query parameter that names what focus is open on: the document, `?focus=`, a list,
 * `?focus=layout.sections`, one block and what it holds, `?focus=layout.sections.1`, or one group
 * and what it holds, `?focus=layout.hero`.
 */
const FOCUS_PARAM = 'focus';

/**
 * Whether two addresses name the same page once `?focus=` is left out: a step between two levels
 * of focus mode.
 *
 * ```ts
 * onlyFocusDiffers('/panel/pages/1?focus=', '/panel/pages/1?focus=sections') // true
 * onlyFocusDiffers('/panel/pages/1?focus=', '/panel/pages/1?versionId=2')    // false
 * ```
 */
export function onlyFocusDiffers(a: URL, b: URL) {
  const withoutFocus = (url: URL) => {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- a copy to compare, not state
    const copy = new URL(url.href);
    copy.searchParams.delete(FOCUS_PARAM);
    return copy.href;
  };
  return withoutFocus(a) === withoutFocus(b);
}

/** What focus is open on, and how many of its own entries the history holds up to this one. */
type PageState = { focus?: string; focusDepth?: number };

export type SidebarTab = 'layers' | 'inspector' | 'add';

/**
 * One step of the way down to the open list: a blocks field, a block, or a group. A click opens
 * `target` with `selected` selected; `node` is the node the step names.
 *
 * ```
 * { label: 'Sections', target: 'sections' }
 * { label: 'Grid',     target: 'sections', selected: 'sections.1', node: 'sections.1' }
 * { label: 'Hero',     target: 'hero', node: 'hero' }
 * ```
 */
type Crumb = { label: string; target: string; selected?: string; node?: string };

/** The configs whose unused renders the console named already, while the page lives. */
const warned = new WeakSet<FieldBuilder[]>();

/**
 * Says in the console which group renders the config of the document type `slug` places too deep
 * to be used, once per config: the same document type opened twice says it once.
 *
 * ```
 * pages: group at plain.quote.source: render() is not used. Focus mode draws a group placed in …
 * ```
 */
function warnUnusedRenders(slug: string, fields: FieldBuilder[]) {
  if (warned.has(fields)) return;
  warned.add(fields);
  for (const path of unusedRenders(fields)) {
    console.warn(
      `${slug}: group at ${path}: render() is not used. Focus mode draws a group placed in the document or in a tab.`
    );
  }
}

/**
 * The focus mode of a document: what it is open on, which nodes are selected, which rows are
 * folded. The document form is the only state it writes to; a page reload with `?focus=` in the
 * address reopens it.
 *
 * ```
 * path ''           the document: its lists and groups on the stage
 * path 'sections'   one list
 * path 'sections.1' the block there, and the lists it holds
 * path 'hero'       the group there, and the lists it holds
 * path null         closed
 * ```
 *
 * The selection is a node, or nothing, which is the root node of the layers.
 *
 * A focus opened from the field rides in `page.state`, one history entry per `open`, so Escape
 * and the back button go up the same levels. One opened by the address has no history entry of
 * its own: the router is not ready for one while the page mounts, and going up rewrites the
 * address instead.
 */
export function setFocusContext(form: DocumentFormContext) {
  const initial = page.url.searchParams.get(FOCUS_PARAM);
  let fromUrl = $state<string | null>(initial);

  const builderOf = (list: string) => form.blocks.builder(list);

  /** A list the form shows is a slot: its condition holds, and the user may read it. */
  const shows: Shows = (field, fieldPath) => form.useField(fieldPath, field).visible;

  /** The config, the document as it is now, and the fields the form shows: what the tree reads. */
  const source = (): Source => ({ fields: form.config.fields, doc: form.values, shows });

  // In the browser, once the document mounts: the renders its config places too deep.
  $effect(() => warnUnusedRenders(form.config.slug, form.config.fields));

  /** One list's blocks as nodes, each with the lists it holds. `depth` is the layers' indent. */
  function nodesOf(list: string, depth = 0): BlockNode[] {
    const builder = builderOf(list);
    return form.blocks
      .list(list)
      .map((block, index) => blockNode({ list, index, block, builder, shows, depth }));
  }

  /**
   * `sections.1` -> the block there as a node, `hero` -> the group with a render placed there in
   * the document or a tab; nothing for any other path.
   */
  const nodeAt = (target: string): FocusNode | null => findNode(source(), target);

  /** The node that has `list` as a slot, or nothing: see `findHolder`. */
  const holderOf = (list: string): FocusNode | null => findHolder(source(), list);

  /** A group the document shows on its stage, as a node. `depth` is the layers' indent. */
  const slotNode = (slot: NodeSlot, depth = 0): GroupNode =>
    groupNode({ slot, doc: form.values, shows, depth });

  /**
   * The document's slots: its blocks lists and its groups with a render the form shows, through
   * its tabs.
   */
  const documentSlots = $derived(slotsOf(form.config.fields, '', shows));

  /**
   * The document when it has a slot, a list, one block of a list, or a group of the document's
   * stage: anything else in the address opens nothing. Nor does a list or a group the form does
   * not show, or one behind a field it does not show: a group hidden by its condition, or that the
   * user may not read.
   */
  function isTarget(target: string) {
    if (target === '') return documentSlots.length > 0;
    const node = nodeAt(target);
    if (node?.kind === 'group') return showsWay(source(), target);
    const list = endsOnIndex(target) ? node?.list : target;
    if (!list || !builderOf(list)) return false;
    return showsWay(source(), list);
  }

  const path = $derived.by(() => {
    const target = (page.state as PageState).focus ?? fromUrl;
    return target !== null && isTarget(target) ? target : null;
  });
  /** Narrowed by the address, the block is selected and its fields show. */
  const narrowedFromUrl = initial !== null && isTarget(initial) && !!nodeAt(initial);
  let selection = $state<string[]>(narrowedFromUrl ? [initial] : []);
  /** The panel's tab: the tree of blocks, the selected block's fields, the types to add. */
  let tab = $state<SidebarTab>(narrowedFromUrl ? 'inspector' : 'layers');
  /** Counts the asks to show a block's fields, so a closed panel knows to open. */
  let inspected = $state(0);
  /** The picker of types to add is open. */
  let picking = $state(false);
  /** The slot in the focus header where the document's bar shows while focus is open. */
  let bar = $state<HTMLElement | null>(null);
  /** The list a `+` opened the picker on. Without one, the picker adds where the next insert goes. */
  let pickList = $state<string | null>(null);
  /** The folded rows, by block id: a fold stays on its block when the block moves. */
  const collapsed = new SvelteSet<string>();
  /** The entries focus pushed, up to the one on screen. */
  const depth = $derived((page.state as PageState).focusDepth ?? 0);

  $effect(() => {
    if (path !== null) return;
    selection = [];
    collapsed.clear();
    // Closed back onto the entry the address opened: the address drops its focus too.
    if (page.url.searchParams.has(FOCUS_PARAM)) replaceState(urlWith(null), {} as App.PageState);
  });

  const locked = $derived(form.isDisabled || form.readOnly);

  /** The node the path names, the block or the group the stage is narrowed to. */
  const narrowed = $derived(path === null ? null : nodeAt(path));

  /** The slots on stage: the document's, the open list, or the lists of the narrowed node. */
  const stage = $derived.by((): FocusSlot[] => {
    if (path === null) return [];
    if (path === '') return documentSlots;
    if (narrowed) return narrowed.slots;
    const builder = builderOf(path);
    return builder ? [listSlot(builder, path)] : [];
  });

  /** The address on screen, with `?focus=` set to `target`, or without it for `null`. */
  const urlWith = (target: string | null) => {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- a copy handed to pushState, not state
    const url = new URL(page.url.href);
    if (target === null) {
      url.searchParams.delete(FOCUS_PARAM);
    } else {
      url.searchParams.set(FOCUS_PARAM, target);
    }
    return url;
  };

  /**
   * Opens focus on the document, `''`, or on a list, `sections`, with `selected` selected. Or
   * narrows it to a node, `sections.1` or `hero`: that node selected, its fields in the panel.
   */
  function open(target: string, selected?: string) {
    if (nodeAt(target)) {
      selection = [target];
      tab = 'inspector';
    } else {
      selection = selected ? [selected] : [];
    }
    const state: PageState = { focus: target, focusDepth: depth + 1 };
    pushState(urlWith(target), state as App.PageState);
  }

  /** Leaves focus mode, back past every entry it pushed, the one the address opened included. */
  function close() {
    fromUrl = null;
    if (depth) {
      history.go(-depth);
    } else {
      replaceState(urlWith(null), {} as App.PageState);
    }
  }

  /**
   * One level up, as the back button goes: the entry before, while focus pushed one. Opened by
   * the address: the list of the narrowed block, the document from a narrowed group, else out of
   * focus mode, the document's stage included.
   *
   * ```
   * the field's "Open the editor", the title crumb, up   -> the list
   * ?focus=sections.1, up                                 -> ?focus=sections
   * ?focus=, up                                           -> closed
   * ```
   */
  function up() {
    if (depth) {
      history.back();
    } else if (narrowed) {
      const target = narrowed.kind === 'block' ? narrowed.list : '';
      fromUrl = target;
      replaceState(urlWith(target), { focus: target } as App.PageState);
    } else {
      close();
    }
  }

  /* --------------------------------------------------------------- nodes */

  /**
   * The nodes the stage starts from: the narrowed node alone, or the stage's slots, a list giving
   * its blocks and a group itself.
   */
  const rootNodes = (): FocusNode[] =>
    narrowed
      ? [narrowed]
      : stage.flatMap((slot): FocusNode[] =>
          slot.kind === 'list' ? nodesOf(slot.path) : [slotNode(slot)]
        );

  /** The nodes from the root down, each followed by the nodes of its lists. */
  function walk(nodes: FocusNode[], skipFolded: boolean, out: FocusNode[] = []): FocusNode[] {
    for (const node of nodes) {
      out.push(node);
      if (skipFolded && collapsed.has(node.key)) continue;
      for (const slot of node.slots) walk(nodesOf(slot.path, node.depth + 1), skipFolded, out);
    }
    return out;
  }

  /** Every node, folded ones included, in layers order. */
  const allNodes = () => walk(rootNodes(), false);

  /** The nodes on screen: what the arrow keys walk. */
  const visibleNodes = () => walk(rootNodes(), true);

  /** Where a block goes with nothing selected: the open list, else the first list on stage. */
  const homeList = (): string | null => stage.find((slot) => slot.kind === 'list')?.path ?? null;

  /**
   * The root node of the layers: the document's title, the blocks field's label, or the node the
   * open list hangs off, with the field's label after it unless the list is that node's one slot.
   *
   * ```
   * ''                     Home              the document
   * plain.0.cells          Columns           its one slot
   * plain.0.extra.labels   Shelf › Labels    in a group of the shelf, no slot
   * ```
   */
  function rootLabel(): string {
    if (path === null) return '';
    if (path === '') return titleOrUntitled(form.title);
    if (narrowed) return narrowed.title;
    const builder = builderOf(path);
    const fieldLabel = builder?.get.label ?? '';
    const crumbs = breadcrumb();
    const parent = crumbs.length > 1 ? crumbs[crumbs.length - 2] : undefined;
    if (!parent?.node) return fieldLabel;
    const slots = nodeAt(parent.node)?.slots ?? [];
    const onlySlot = slots.length === 1 && slots[0].path === path;
    return onlySlot ? parent.label : `${parent.label} › ${fieldLabel}`;
  }

  /**
   * The way down to what focus is open on, blocks fields and nodes only: `sections.1.items` reads
   * *Sections › Grid › Items*, `footer.columns` *Footer › Columns*. Any other segment, a tab or a
   * group without a render, adds nothing. The document has none: its title is the crumb before
   * them all.
   */
  function breadcrumb(): Crumb[] {
    if (path === null || path === '') return [];
    const crumbs: Crumb[] = [];
    let list = '';
    for (const part of path.split('.')) {
      if (/^\d+$/.test(part)) {
        const node = nodeAt(`${list}.${part}`);
        if (node) {
          crumbs.push({ label: node.title, target: list, selected: node.path, node: node.path });
        }
        list = `${list}.${part}`;
        continue;
      }
      list = list ? `${list}.${part}` : part;
      const builder = builderOf(list);
      if (builder) {
        crumbs.push({ label: builder.get.label, target: list });
        continue;
      }
      const node = nodeAt(list);
      if (node) crumbs.push({ label: node.title, target: node.path, node: node.path });
    }
    return crumbs;
  }

  /**
   * The lists the selected block may move to, the one it is in and its own subtree left out: the
   * lists on stage, then those of every node, in layers order.
   */
  function moveTargets(): { list: string; label: string }[] {
    const current = movableAt();
    if (!current) return [];
    const type = current.value.type;
    const targets: { list: string; label: string }[] = [];
    // The narrowed node's lists are its own: the loop below names them after it. A group on the
    // stage is a node too.
    for (const slot of narrowed ? [] : stage) {
      if (slot.kind !== 'list' || slot.path === current.list) continue;
      if (!form.blocks.accepts(slot.path, type)) continue;
      targets.push({ list: slot.path, label: slot.label });
    }
    for (const node of allNodes()) {
      if (node.path === current.path || node.path.startsWith(`${current.path}.`)) continue;
      for (const slot of node.slots) {
        if (slot.path === current.list) continue;
        if (!form.blocks.accepts(slot.path, type)) continue;
        targets.push({ list: slot.path, label: `${node.title} › ${slot.label}` });
      }
    }
    return targets;
  }

  /* ----------------------------------------------------------- selection */

  /** The first selected node, or none. */
  const currentNode = $derived(selection[0] ? nodeAt(selection[0]) : null);

  /**
   * Selects a node. With `extend`, the node joins the selection first, or leaves it when it was
   * in.
   */
  function select(nodePath: string, options: { extend?: boolean } = {}) {
    if (options.extend && selection.length) {
      selection = selection.includes(nodePath)
        ? selection.filter((item) => item !== nodePath)
        : [nodePath, ...selection];
    } else {
      selection = [nodePath];
    }
  }

  /**
   * Up from the first row lands on the root node, down from the root on the first row; down from
   * the last stays. `extend` adds or drops the row as `select` does.
   */
  function selectRelative(delta: number, extend = false) {
    const nodes = visibleNodes();
    if (!nodes.length) return;
    const index = nodes.findIndex((node) => node.path === selection[0]);
    const target = index + delta;
    if (target < 0) return selectRoot();
    const next = nodes[Math.min(nodes.length - 1, target)];
    if (next) select(next.path, { extend });
  }

  const selectRoot = () => {
    selection = [];
  };

  /* ---------------------------------------------------------- operations */

  /** The narrowed node itself: it stays where it is, and what is added goes inside it. */
  const isNarrowed = (nodePath: string) => !!narrowed && nodePath === path;

  /**
   * The block the operations act on: the selected one, unless it is the narrowed block. A group
   * never moves: selected, it offers none.
   */
  function movableAt(): BlockNode | null {
    const current = currentNode;
    return current?.kind === 'block' && !isNarrowed(current.path) ? current : null;
  }

  /**
   * The list the next insert goes to: the selected block's, the first list of a selected group,
   * else the home list, which is the first list of the narrowed node. A group that holds no list
   * adds to the home list. On a stage with no list, nothing is selected that holds one: `null`.
   */
  function insertList(): string | null {
    const current = currentNode;
    if (current?.kind === 'group') return current.slots[0]?.path ?? homeList();
    return movableAt()?.list ?? homeList();
  }

  /** Where the palette inserts: after the selected block, else at the end of the insert's list. */
  function insertionPoint(): BlockAt | null {
    const current = movableAt();
    if (current) return { list: current.list, index: current.index + 1 };
    const list = insertList();
    if (!list) return null;
    return { list, index: form.blocks.list(list).length };
  }

  /**
   * Inserts a block of `type` at `at`, after the selection by default, and selects it. The new
   * id, or `null` when the form is locked or the list does not take the type.
   */
  function insertType(type: string, at = insertionPoint()): string | null {
    if (locked || !at) return null;
    const config = builderOf(at.list)?.get.blocks.find((candidate) => candidate.name === type)?.get;
    if (!config) return null;
    const id = form.blocks.insert(at, { ...initialValues(config.fields), type });
    select(blockPath(at));
    return id;
  }

  /** Where the picker adds: the end of the list a `+` opened it on, else the next insert's place. */
  function pickPoint(): BlockAt | null {
    if (!pickList) return insertionPoint();
    return { list: pickList, index: form.blocks.list(pickList).length };
  }

  /** The types the picker offers. */
  function pickTypes() {
    const at = pickPoint();
    return at ? (builderOf(at.list)?.get.blocks ?? []) : [];
  }

  /**
   * Opens the picker of types to add, on `list` or where the next insert goes. A list that takes
   * one type gets it at once; with no list to add to, nothing opens.
   */
  function pick(list?: string) {
    if (locked) return;
    pickList = list ?? null;
    const types = pickTypes();
    if (!types.length) return;
    if (types.length === 1) {
      insertPicked(types[0].name);
    } else {
      picking = true;
    }
  }

  /** Adds the type picked where the picker was opened. */
  const insertPicked = (type: string) => insertType(type, pickPoint());

  /** Duplicates the selected block right after it, and selects the copy. */
  function duplicateSelection() {
    const current = movableAt();
    if (locked || !current) return;
    form.blocks.duplicate(current.path);
    select(blockPath({ list: current.list, index: current.index + 1 }));
  }

  /**
   * Removes the selected blocks, last in layers order first, so earlier paths hold. The order
   * counts folded rows too: a selected block under a folded row keeps its place. The narrowed
   * block and a group stay.
   */
  function removeSelection() {
    if (locked || !selection.length) return;
    const order = allNodes().map((node) => node.path);
    const targets = selection
      .filter((nodePath) => endsOnIndex(nodePath) && !isNarrowed(nodePath))
      .sort((a, b) => order.indexOf(b) - order.indexOf(a));
    if (!targets.length) return;
    for (const target of targets) form.blocks.remove(target);
    const first = parseBlockPath(targets[targets.length - 1]);
    const remaining = form.blocks.list(first.list);
    if (!remaining.length) {
      selection = [];
      return;
    }
    select(blockPath({ list: first.list, index: Math.min(first.index, remaining.length - 1) }));
  }

  /** Moves the selected block `delta` places within its list; past either end, nothing moves. */
  function moveSelection(delta: number) {
    const current = movableAt();
    if (locked || !current) return;
    const index = current.index + delta;
    if (index < 0 || index >= form.blocks.list(current.list).length) return;
    form.blocks.move(current.path, { list: current.list, index });
    select(blockPath({ list: current.list, index }));
  }

  /** Moves the selected block to the end of `list`, and selects it where it lands. */
  function moveSelectionInto(list: string) {
    const current = movableAt();
    if (locked || !current) return;
    const index = form.blocks.list(list).length;
    form.blocks.move(current.path, { list, index });
    const landed = shiftListPath(list, current);
    select(blockPath({ list: landed, index }));
  }

  /** Copies the first selected block to the clipboard; a group is no block to copy. */
  function copySelection() {
    const current = currentNode;
    if (current?.kind !== 'block') return Promise.resolve();
    return form.blocks.copy(current.path);
  }

  /**
   * Pastes the copied block after the selection. The new id, or `null` when nothing was copied or
   * the list refuses its type.
   */
  async function pasteAfterSelection() {
    const at = insertionPoint();
    if (locked || !at) return null;
    const id = await form.blocks.paste(at);
    if (id) select(blockPath(at));
    return id;
  }

  /* ------------------------------------------------------------ folding */

  const isCollapsed = (node: FocusNode) => collapsed.has(node.key);

  const setCollapsed = (node: FocusNode, value: boolean) => {
    if (value) {
      collapsed.add(node.key);
    } else {
      collapsed.delete(node.key);
    }
  };

  /** Folds every row that holds a list. */
  const collapseAll = () => {
    for (const node of allNodes()) if (node.slots.length) collapsed.add(node.key);
  };

  const store = {
    /** The form this focus is of. */
    form,
    get path() {
      return path;
    },
    get selection() {
      return selection;
    },
    /** The first selected node, or none. */
    get currentNode() {
      return currentNode;
    },
    /** The block the operations act on: the selected one, unless it is the narrowed block. */
    get movable() {
      return movableAt();
    },
    get locked() {
      return locked;
    },
    /**
     * An insert has somewhere to go: the form is open to changes, and the stage has a list, or
     * the selection holds one. The Blocks tab, "/" and the paste are offered then only.
     */
    get canAdd() {
      return !locked && insertList() !== null;
    },
    get tab() {
      return tab;
    },
    set tab(value: SidebarTab) {
      tab = value;
    },
    get inspected() {
      return inspected;
    },
    /** Turns the panel to the selected block's fields, and opens it where it is a sheet. */
    inspect() {
      tab = 'inspector';
      inspected++;
    },
    get picking() {
      return picking;
    },
    set picking(value: boolean) {
      picking = value;
    },
    get bar() {
      return bar;
    },
    set bar(value: HTMLElement | null) {
      bar = value;
    },
    pick,
    pickTypes,
    insertPicked,
    /** The node the stage is narrowed to, when the path names one. */
    get narrowed() {
      return narrowed;
    },
    /** The slots on stage: the document's, the open list, or the lists of the narrowed node. */
    get stage() {
      return stage;
    },
    /** Nothing selected: the root node, and the whole stage. */
    get rootSelected() {
      return selection.length === 0;
    },
    rootLabel,
    selectRoot,
    breadcrumb,
    isSelected: (nodePath: string) => selection.includes(nodePath),
    isNarrowed,
    insertList,
    isCollapsed,
    isTarget,
    open,
    close,
    up,
    nodesOf,
    nodeAt,
    slotNode,
    holderOf,
    homeList,
    allNodes,
    moveTargets,
    select,
    selectRelative,
    insertType,
    duplicateSelection,
    removeSelection,
    moveSelection,
    moveSelectionInto,
    copySelection,
    pasteAfterSelection,
    setCollapsed,
    toggleCollapsed: (node: FocusNode) => setCollapsed(node, !isCollapsed(node)),
    collapseAll,
    expandAll: () => collapsed.clear()
  };

  return setContext(KEY, store);
}

type Focus = ReturnType<typeof setFocusContext>;

/**
 * The focus on screen. Given a form, only that form's focus: nothing for a form that made none,
 * a nested create or the form of a rich-text fields node. The field components pass their form;
 * the overlay's own components, mounted under the focus that made them, pass none.
 */
export const getFocusContext = (form?: DocumentFormContext) => {
  const focus = getContext<Focus | undefined>(KEY);
  return !form || focus?.form === form ? focus : undefined;
};
