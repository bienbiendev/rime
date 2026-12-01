<script lang="ts">
  import { t__ } from '#lib/core/i18n/index.js';
  import type { DocumentFormContext } from '#lib/panel/context/documentForm.svelte.js';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import GripVertical from '@lucide/svelte/icons/grip-vertical';
  import Pencil from '@lucide/svelte/icons/pencil';
  import ToyBrick from '@lucide/svelte/icons/toy-brick';
  import { getBlocksFocusContext } from './focus.svelte.js';
  import LayersList from './LayersList.svelte';
  import type { FocusNode } from './tree.js';

  type Props = { form: DocumentFormContext; node: FocusNode };
  const { form, node }: Props = $props();

  const focus = getBlocksFocusContext()!;
  const Icon = $derived(node.icon ?? ToyBrick);
  const folded = $derived(focus.isCollapsed(node));

  /**
   * The row, or a field inside it, has an error: error keys are normalized paths,
   * `sections.0.title`.
   */
  const hasError = $derived(
    Object.keys(form.errors.value).some(
      (key) => key === node.path || key.startsWith(`${node.path}.`)
    )
  );
</script>

<!--
  One node's row, then the lists it holds, each under its name when there are several. A group's
  row has no grip: it does not drag.
-->
<li
  class="rz-layers__item"
  data-type={node.kind === 'block' ? node.value.type : undefined}
  data-kind={node.kind === 'group' ? 'group' : undefined}
  data-path={node.path}
>
  <div
    class="rz-layers__row"
    class:rz-layers__row--selected={focus.isSelected(node.path)}
    style:--rz-layers-depth={node.depth}
    role="button"
    tabindex="0"
    onclick={(event) => focus.select(node.path, { extend: event.shiftKey })}
    onkeydown={(event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        focus.select(node.path);
      }
    }}
  >
    {#if node.kind === 'block'}
      <span class="rz-layers__grip" aria-hidden="true"><GripVertical size={12} /></span>
    {/if}
    {#if node.slots.length}
      <button
        type="button"
        class="rz-layers__toggle"
        aria-label={folded ? 'expand' : 'collapse'}
        onclick={(event) => {
          event.stopPropagation();
          focus.toggleCollapsed(node);
        }}
      >
        {#if folded}<ChevronRight size={12} />{:else}<ChevronDown size={12} />{/if}
      </button>
    {/if}
    <span class="rz-layers__icon"><Icon size={13} /></span>
    <span class="rz-layers__title">{node.title}</span>
    {#if hasError}
      <span class="rz-layers__error" aria-label="error"></span>
    {/if}
    {#if !focus.locked && focus.isSelected(node.path)}
      <!-- The fields are a tab away: this opens it. -->
      <button
        type="button"
        class="rz-layers__edit"
        title={t__('fields.edit')}
        aria-label={t__('fields.edit')}
        onclick={(event) => {
          event.stopPropagation();
          focus.inspect();
        }}
      >
        <Pencil size={12} />
      </button>
    {/if}
  </div>

  {#if node.slots.length && !folded}
    {#each node.slots as slot (slot.name)}
      <div class="rz-layers__child">
        <LayersList
          {form}
          list={slot.path}
          depth={node.depth + 1}
          label={node.slots.length > 1 ? slot.label : undefined}
        />
      </div>
    {/each}
  {/if}
</li>

<style lang="postcss">
  @import '../../../../panel/style/mixins/index.css';

  /*
   * A row at depth 1, 2, … starts one icon further in. Left of its icon, in that order: the grip,
   * then the chevron when it has children, both out of the flow.
   *
   *   icon    = 1.375rem
   *   gutter  = 0.5rem, the root row's own padding, + icon × (depth − 1)
   *   padding = gutter + grip 0.75rem + chevron 0.75rem + 0.25rem, gutter + 1.75rem
   */
  .rz-layers__row {
    --rz-layers-icon: --size(5.5);
    --rz-layers-gutter: calc(
      var(--rz-size-2) + var(--rz-layers-icon) * (var(--rz-layers-depth, 1) - 1)
    );
    --rz-layers-start: calc(var(--rz-layers-gutter) + --size(7));
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--rz-size-2);
    height: --size(8.5);
    padding-right: var(--rz-size-2);
    padding-left: var(--rz-layers-start);
    border-radius: var(--rz-radius-lg);
    font-size: var(--rz-text-md);
    color: var(--rz-fg-muted);
    cursor: grab;
    user-select: none;

    &:hover {
      background-color: var(--rz-bg-hover);
      color: var(--rz-fg);
    }
    &:focus-visible {
      @mixin focus-ring;
    }
  }

  /* The selected row: shaded, its title in full weight. */
  .rz-layers__row--selected,
  .rz-layers__row--selected:hover {
    @mixin font-medium;
    background-color: var(--rz-bg-active);
    color: var(--rz-fg);
  }

  /* A group's row selects, and does not drag. */
  .rz-layers__item[data-kind='group'] > .rz-layers__row {
    cursor: pointer;
  }

  /* Says the row drags; the whole row does. */
  .rz-layers__grip {
    position: absolute;
    top: 50%;
    left: var(--rz-layers-gutter);
    display: flex;
    justify-content: center;
    width: var(--rz-size-3);
    transform: translateY(-50%);
    opacity: 0;
    color: var(--rz-fg-subtle);
  }

  .rz-layers__row:hover .rz-layers__grip {
    opacity: 1;
  }

  .rz-layers__edit {
    display: flex;
    align-items: center;
    justify-content: center;
    width: var(--rz-size-6);
    height: var(--rz-size-6);
    flex-shrink: 0;
    border-radius: var(--rz-radius-sm);
    color: var(--rz-fg-subtle);
    &:hover {
      color: var(--rz-fg);
      background-color: var(--rz-bg-hover);
    }
  }

  .rz-layers__toggle {
    position: absolute;
    top: 50%;
    left: calc(var(--rz-layers-gutter) + var(--rz-size-3));
    transform: translateY(-50%);
    display: flex;
    width: var(--rz-size-3);
    height: var(--rz-size-4);
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    border-radius: var(--rz-radius-sm);
  }

  .rz-layers__icon {
    display: grid;
    place-items: center;
    width: var(--rz-layers-icon);
    height: var(--rz-layers-icon);
    flex-shrink: 0;
    border-radius: var(--rz-radius-sm);
    background-color: var(--rz-bg-well);
    color: var(--rz-fg-muted);
  }

  .rz-layers__title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .rz-layers__error {
    width: var(--rz-size-2);
    height: var(--rz-size-2);
    border-radius: var(--rz-radius-full);
    background-color: var(--rz-danger);
  }

  :global(.rz-layers__item.sortable-ghost > .rz-layers__row) {
    opacity: 0.4;
  }
</style>
