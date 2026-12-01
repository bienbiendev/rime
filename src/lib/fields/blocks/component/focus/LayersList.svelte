<script lang="ts">
  import { shiftListPath } from '#lib/panel/context/blocks-ops.js';
  import type { DocumentFormContext } from '#lib/panel/context/documentForm.svelte.js';
  import { useSortable } from '#lib/panel/util/Sortable.js';
  import type Sortable from 'sortablejs';
  import { getBlocksFocusContext } from './focus.svelte.js';
  import LayersRow from './LayersRow.svelte';

  /** `label` names the list above it, for a block that holds several. */
  type Props = { form: DocumentFormContext; list: string; depth: number; label?: string };
  const { form, list, depth, label }: Props = $props();

  // svelte-ignore state_referenced_locally
  const focus = getBlocksFocusContext(form)!;
  const nodes = $derived(focus.nodesOf(list, depth));

  /**
   * Every list of the layers is in one sortable group, so a row drags from any list to any list
   * whose block set has its type. The DOM is put back before the form moves the block; the
   * re-render is what shows the move.
   */
  const { sortable } = useSortable({
    group: {
      name: 'rz-blocks-layers',
      pull: true,
      put: (to, _from, dragged) =>
        form.blocks.accepts(to.el.dataset.list ?? '', (dragged as HTMLElement).dataset.type ?? '')
    },
    animation: 150,
    fallbackOnBody: true,
    swapThreshold: 0.65,
    disabled: focus.locked,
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
    },
    /** A type dropped from the palette: a new block at the drop index. */
    onAdd: (event: Sortable.SortableEvent) => {
      if (!event.from.classList.contains('rz-palette__list')) return;
      const type = event.item.dataset.type;
      if (type === undefined || event.newIndex === undefined) return;
      focus.insertType(type, { list, index: event.newIndex });
    }
  });

  /** Makes this list of layers sortable, for as long as it is on the page. */
  function sortableList(node: HTMLElement) {
    const instance = sortable(node);
    return { destroy: () => instance.destroy() };
  }
</script>

<!-- One list of the layers: its name when its block holds several, then a row per block. -->
{#if label}
  <span class="rz-layers__child-label" style:--rz-layers-depth={depth}>{label}</span>
{/if}
<ul
  class="rz-layers__list"
  data-list={list}
  data-empty={nodes.length ? null : ''}
  style:--rz-layers-depth={depth}
  use:sortableList
>
  {#each nodes as node (node.key)}
    <LayersRow {form} {node} {depth} />
  {/each}
</ul>

<style lang="postcss">
  /* One column as wide as the panel: a long title ends in an ellipsis instead of widening it. */
  .rz-layers__list {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1px;
    min-height: var(--rz-size-2);
  }

  /*
   * The list and its name start where a row's icon does at this depth.
   *
   *   icon   = 1.375rem
   *   gutter = 0.5rem, the root row's own padding, + icon × (depth − 1)
   *   start  = gutter + grip 0.75rem + chevron 0.75rem + 0.25rem, gutter + 1.75rem
   */
  .rz-layers__list,
  .rz-layers__child-label {
    --rz-layers-icon: --size(5.5);
    --rz-layers-gutter: calc(
      var(--rz-size-2) + var(--rz-layers-icon) * (var(--rz-layers-depth, 1) - 1)
    );
    --rz-layers-start: calc(var(--rz-layers-gutter) + --size(7));
  }

  .rz-layers__list[data-empty] {
    min-height: var(--rz-size-7);
    margin-left: var(--rz-layers-start);
    border: 1px dashed var(--rz-border-strong);
    border-radius: var(--rz-radius-sm);
  }

  .rz-layers__child-label {
    display: block;
    padding-left: var(--rz-layers-start);
    padding-block: var(--rz-size-1);
    font-size: var(--rz-text-2xs);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--rz-fg-subtle);
  }

  /* A type dragged in from the palette: a row of the layers, its name alone. */
  :global(.rz-layers__list > .rz-palette__item.rz-block-tile) {
    height: var(--rz-size-7);
    padding: 0 0 0 var(--rz-layers-start);
    border-radius: var(--rz-radius-sm);
    justify-content: center;
  }
  :global(
    .rz-layers__list > .rz-palette__item :is(.rz-block-tile__frame, .rz-block-tile__description)
  ) {
    display: none;
  }
</style>
