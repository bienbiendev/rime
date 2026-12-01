<script lang="ts">
  import { t__ } from '#lib/core/i18n/index.js';
  import type { DocumentFormContext } from '#lib/panel/context/documentForm.svelte.js';
  import { getLocaleContext } from '#lib/panel/context/locale.svelte.js';
  import ArrowDown from '@lucide/svelte/icons/arrow-down';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import CopyPlus from '@lucide/svelte/icons/copy-plus';
  import Focus from '@lucide/svelte/icons/focus';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import DefaultRender from './DefaultRender.svelte';
  import { getBlocksFocusContext } from './focus.svelte.js';
  import Renders from './Renders.svelte';
  import type { FocusNode } from './tree.js';

  /** `onRemove` asks first when the block holds blocks of its own. */
  type Props = { form: DocumentFormContext; node: FocusNode; onRemove: () => void };
  const { form, node, onRemove }: Props = $props();

  const focus = getBlocksFocusContext()!;
  const locale = getLocaleContext();
  /** A block's type; a group has none. */
  const config = $derived(node.kind === 'block' ? node.config : undefined);

  /**
   * A click selects the node, shows its fields, and stops there; a link inside a render does not
   * navigate.
   */
  function select(event: MouseEvent) {
    event.stopPropagation();
    if ((event.target as Element).closest('a[href]')) event.preventDefault();
    focus.select(node.path, { extend: event.shiftKey });
    focus.inspect();
  }

  /** The one block the controls act on: selected alone, and the form open to changes. */
  const controlled = $derived(
    !focus.locked && focus.selection.length === 1 && focus.selection[0] === node.path
  );

  /** A control does its job and stops there, before the block's own click selects it again. */
  function control(event: MouseEvent, action: () => unknown) {
    event.stopPropagation();
    action();
  }
</script>

<!--
  The node's lists, drawn by name: `children('items')` draws one, `children()` all of them. `class`
  is the class the render gives the list.
-->
{#snippet nested(name?: string, options?: { class?: string })}
  {#each node.slots.filter((slot) => !name || slot.name === name) as slot (slot.name)}
    <!-- All of them at once, and more than one: each under its name. -->
    {#if !name && node.slots.length > 1}
      <p class="rz-renders__list-label">{slot.label}</p>
    {/if}
    <Renders {form} list={slot.path} holder={node.path} class={options?.class} {onRemove} />
  {/each}
{/snippet}

<!--
  One node: a wrapper that selects it, a block's bar above while it is selected alone, then its
  render. A render receives the node's nested lists as `children` and draws them where they go; a
  block without a render is a row with them under it. A group is never a child of a list: it does
  not drag, and has no bar.
-->
<div
  class="rz-renders__item"
  data-path={node.path}
  data-type={node.kind === 'block' ? node.value.type : undefined}
  data-kind={node.kind === 'group' ? 'group' : undefined}
  data-selected={focus.isSelected(node.path) ? '' : undefined}
  role="button"
  tabindex="0"
  onclick={select}
  onkeydown={(event) => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target === event.currentTarget) {
      event.preventDefault();
      focus.select(node.path);
    }
  }}
>
  {#if node.kind === 'block' && controlled && !focus.isNarrowed(node.path) && config?.controls !== false}
    <!-- Above it: move, duplicate, remove. A click on the block already opens its fields. -->
    <div class="rz-renders__toolbar">
      <button
        type="button"
        title={t__('fields.move_up')}
        aria-label={t__('fields.move_up')}
        disabled={node.index === 0}
        onclick={(event) => control(event, () => focus.moveSelection(-1))}
      >
        <ArrowUp size={14} />
      </button>
      <button
        type="button"
        title={t__('fields.move_down')}
        aria-label={t__('fields.move_down')}
        disabled={node.index === form.blocks.list(node.list).length - 1}
        onclick={(event) => control(event, () => focus.moveSelection(1))}
      >
        <ArrowDown size={14} />
      </button>
      <span class="rz-renders__toolbar-separator" aria-hidden="true"></span>
      {#if node.slots.length}
        <!-- The stage narrowed to this block and what it holds. -->
        <button
          type="button"
          title={t__('fields.focus_block')}
          aria-label={t__('fields.focus_block')}
          onclick={(event) => control(event, () => focus.open(node.path))}
        >
          <Focus size={14} />
        </button>
      {/if}
      <button
        type="button"
        title={t__('common.duplicate')}
        aria-label={t__('common.duplicate')}
        onclick={(event) => control(event, focus.duplicateSelection)}
      >
        <CopyPlus size={14} />
      </button>
      <button
        type="button"
        title={t__('fields.delete_block')}
        aria-label={t__('fields.delete_block')}
        onclick={(event) => control(event, onRemove)}
      >
        <Trash2 size={14} />
      </button>
    </div>
  {/if}
  {#if node.kind === 'block' && config?.render}
    {@const Render = config.render}
    <svelte:boundary>
      <Render
        block={node.value}
        path={node.path}
        fields={config.fields}
        {form}
        locale={locale.code}
        children={nested}
      />
      {#snippet failed(error)}
        <DefaultRender {node} {error} children={nested} />
      {/snippet}
    </svelte:boundary>
  {:else if node.kind === 'group' && node.builder.get.render}
    {@const Render = node.builder.get.render}
    <svelte:boundary>
      <Render
        group={node.value}
        path={node.path}
        fields={node.fields}
        {form}
        locale={locale.code}
        children={nested}
      />
      {#snippet failed(error)}
        <DefaultRender {node} {error} children={nested} />
      {/snippet}
    </svelte:boundary>
  {:else}
    <DefaultRender {node} children={nested} />
  {/if}
</div>

<style lang="postcss">
  @import '../../../../panel/style/mixins/index.css';

  /* A block under the pointer: a dashed frame, on the innermost block only. */
  .rz-renders__item {
    position: relative;
    outline: 1px dashed transparent;
    outline-offset: 3px;
    cursor: pointer;

    &:not([data-selected]):hover:not(:has(:global(.rz-renders__item:hover))) {
      outline-color: var(--rz-border-strong);
    }
    &:focus-visible {
      @mixin focus-ring;
      outline-offset: 3px;
    }
  }

  /* The selected block: an accent frame around it. */
  .rz-renders__item[data-selected] {
    outline: 1px solid oklch(from var(--rz-accent) l c h / 0.6);
    outline-offset: 3px;
  }

  :global(.rz-renders__item.sortable-ghost) {
    opacity: 0.4;
  }

  /* The name of a nested list, when a block holds several. */
  .rz-renders__list-label {
    margin-bottom: --size(-1.5);
    font-size: var(--rz-text-xs);
    color: var(--rz-fg-subtle);
  }

  /*
   * The selected block's bar: dark, on its top edge at the right, half over the gap above, so it
   * covers little of the block before.
   */
  .rz-renders__toolbar {
    position: absolute;
    top: 0;
    right: var(--rz-size-3);
    z-index: 5;
    display: flex;
    align-items: center;
    gap: var(--rz-size-0-5);
    padding: var(--rz-size-1);
    border-radius: var(--rz-radius-lg);
    background-color: var(--rz-bg-inverse);
    color: var(--rz-fg-inverse);
    box-shadow: var(--rz-shadow-float);
    transform: translateY(-50%);
    cursor: default;

    button {
      display: grid;
      place-items: center;
      width: --size(6.5);
      height: --size(6.5);
      border-radius: var(--rz-radius-sm);
      opacity: 0.75;
      transition: opacity 0.15s;
      &:hover:not(:disabled) {
        opacity: 1;
        background-color: oklch(from var(--rz-fg-inverse) l c h / 0.12);
      }
      &:focus-visible {
        opacity: 1;
        @mixin focus-ring;
      }
      &:disabled {
        opacity: 0.3;
        cursor: default;
      }
    }
  }

  /* Moving on the left, the block's own actions on the right. */
  .rz-renders__toolbar-separator {
    width: 1px;
    height: var(--rz-size-4);
    margin-inline: var(--rz-size-1);
    background-color: oklch(from var(--rz-fg-inverse) l c h / 0.2);
  }
</style>
