<script lang="ts">
  import { t__ } from '#lib/core/i18n/index.js';
  import { Button } from '#lib/panel/components/ui/button/index.js';
  import { parseBlockPath, shiftListPath } from '#lib/panel/context/blocks-ops.js';
  import type { DocumentFormContext } from '#lib/panel/context/documentForm.svelte.js';
  import { useSortable } from '#lib/panel/util/Sortable.js';
  import Plus from '@lucide/svelte/icons/plus';
  import type Sortable from 'sortablejs';
  import { getBlocksFocusContext } from './focus.svelte.js';
  import RenderNode from './RenderNode.svelte';

  /**
   * `only` narrows the list to the block at that index, focus on one block: it does not move
   * then, its own lists do. `onRemove` asks first when the block holds blocks of its own.
   * `holder` is the block a nested list belongs to; `class` is the class the parent's render gives
   * this list through `children(name, { class })`.
   */
  type Props = {
    form: DocumentFormContext;
    list: string;
    only?: number;
    holder?: string;
    class?: string;
    onRemove: () => void;
  };
  const { form, list, only, holder, class: className, onRemove }: Props = $props();

  const focus = getBlocksFocusContext()!;
  const nodes = $derived(
    only === undefined
      ? focus.nodesOf(list)
      : focus.nodesOf(list).filter((node) => node.index === only)
  );
  /** A list the stage shows whole, not one a block holds: empty, it says so. */
  const onStage = $derived(!holder && only === undefined);

  /**
   * The `+` at the end of a nested list. An empty list always has it; one with blocks while its
   * block, or one of its own blocks, is selected.
   */
  const showAdd = $derived(
    !!holder &&
      !focus.locked &&
      (!nodes.length ||
        focus.selection.some((path) => path === holder || parseBlockPath(path).list === list))
  );

  /** Opens the picker on this list; the block picked goes at its end. */
  function add(event: MouseEvent) {
    event.stopPropagation();
    focus.pick(list);
  }

  /**
   * An editable spot inside a render keeps the mouse, and so does a rich text's own drag handle;
   * the rest of the block drags.
   */
  const EDITABLE =
    'input, textarea, select, button, a[href], [contenteditable], .ProseMirror, .rz-rich-text-drag-handle';

  /**
   * The stage is in the same group as the layers: a block drags from one to the other, a type
   * drags in from the palette, and a nested list is a target like any other. The stage mounts a
   * list anew when focus moves, so `only` is read once.
   */
  // svelte-ignore state_referenced_locally
  const { sortable } = useSortable({
    group: {
      name: 'rz-blocks-layers',
      pull: true,
      put: (to, _from, dragged) =>
        form.blocks.accepts(to.el.dataset.list ?? '', (dragged as HTMLElement).dataset.type ?? '')
    },
    draggable: '.rz-renders__item',
    filter: EDITABLE,
    preventOnFilter: false,
    animation: 150,
    fallbackOnBody: true,
    swapThreshold: 0.65,
    disabled: focus.locked || only !== undefined,
    /** A type dropped from the palette: a new block at the drop index. */
    onAdd: (event: Sortable.SortableEvent) => {
      if (!event.from.classList.contains('rz-palette__list')) return;
      const type = event.item.dataset.type;
      if (type === undefined || event.newIndex === undefined) return;
      focus.insertType(type, { list, index: event.newIndex });
    },
    onEnd: (event: Sortable.SortableEvent) => {
      const fromList = event.from.dataset.list;
      const toList = event.to.dataset.list;
      const { oldIndex, newIndex } = event;
      if (fromList === undefined || toList === undefined) return;
      if (oldIndex === undefined || newIndex === undefined) return;
      form.blocks.move(`${fromList}.${oldIndex}`, { list: toList, index: newIndex });
      const landed =
        fromList === toList ? toList : shiftListPath(toList, { list: fromList, index: oldIndex });
      focus.select(`${landed}.${newIndex}`);
    }
  });

  function sortableList(node: HTMLElement) {
    const instance = sortable(node);
    return { destroy: () => instance.destroy() };
  }
</script>

<!-- One list of blocks: a wrapper per block, a message while a list on stage is empty, the `+`. -->
<div
  class="rz-renders {className ?? ''}"
  data-list={list}
  data-empty={nodes.length ? undefined : ''}
  use:sortableList
>
  {#each nodes as node (node.key)}
    <RenderNode {form} {node} {onRemove} />
  {:else}
    {#if onStage}
      <p class="rz-renders__empty">{t__('fields.no_blocks_yet')}</p>
    {/if}
  {/each}
  {#if showAdd}
    <!-- After the blocks, in the list's own layout: the render styles `.rz-renders__add`. -->
    <Button
      class="rz-renders__add"
      variant="secondary"
      size="icon-sm"
      title={t__('fields.add_block')}
      aria-label={t__('fields.add_block')}
      onclick={add}
    >
      <Plus size={14} />
    </Button>
  {/if}
</div>

<style lang="postcss">
  .rz-renders {
    display: grid;
    gap: var(--rz-size-3);
    min-height: var(--rz-size-8);
  }

  /* An empty list: somewhere to drop a type. A nested one has its `+` inside. */
  .rz-renders[data-empty] {
    padding: var(--rz-size-2);
    border: 1px dashed var(--rz-border-strong);
    border-radius: var(--rz-radius-md);
  }

  /* A type dragged in from the palette: the row the block will be, not the palette's tile. */
  :global(.rz-renders > .rz-palette__item.rz-block-tile) {
    flex-direction: row;
    align-items: center;
    gap: var(--rz-size-2);
    height: --size(11);
    padding: 0 var(--rz-size-3);
    border-radius: var(--rz-radius-md);
    color: var(--rz-fg);
  }
  :global(.rz-renders > .rz-palette__item .rz-block-tile__frame) {
    width: var(--rz-size-6);
    flex-shrink: 0;
    aspect-ratio: 1;
    border-radius: var(--rz-radius-sm);
  }
  :global(.rz-renders > .rz-palette__item .rz-block-tile__title) {
    padding-inline: 0;
  }
  :global(.rz-renders > .rz-palette__item .rz-block-tile__description) {
    display: none;
  }

  /* A type dragged over an empty list takes the place of its message. */
  :global(.rz-renders:has(> :not(.rz-renders__empty)) > .rz-renders__empty) {
    display: none;
  }

  .rz-renders__empty {
    padding: var(--rz-size-16) var(--rz-size-6);
    text-align: center;
    font-size: var(--rz-text-sm);
    color: var(--rz-fg-subtle);
  }
</style>
