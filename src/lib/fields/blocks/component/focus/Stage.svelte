<script lang="ts">
  import type { DocumentFormContext } from '#lib/panel/context/documentForm.svelte.js';
  import { getBlocksFocusContext } from './focus.svelte.js';
  import RenderNode from './RenderNode.svelte';
  import Renders from './Renders.svelte';
  import StageAdd from './StageAdd.svelte';

  /** `onRemove` asks first when a block to remove holds blocks of its own. */
  type Props = { form: DocumentFormContext; onRemove: () => void };
  const { form, onRemove }: Props = $props();

  const focus = getBlocksFocusContext()!;

  /** The document's stage: each list has its own "Add a block or type /", empty or not. */
  const onDocument = $derived(focus.path === '');

  /**
   * Elsewhere, one "Add a block or type /" under the stage, while the home list has blocks.
   * Empty, the open list has its message, and a nested one its `+`.
   */
  const homeList = $derived(focus.homeList());
  const showAdd = $derived(
    !onDocument && !focus.locked && !!homeList && form.blocks.list(homeList).length > 0
  );
</script>

<!--
  What the stage shows: the narrowed block alone, in its own list, the narrowed group alone, or
  each slot on stage in order: a list, under its label when there are several slots, or a group.
  The document's stage has an add under each list.
-->
{#if focus.narrowed?.kind === 'block'}
  <Renders {form} list={focus.narrowed.list} only={focus.narrowed.index} {onRemove} />
{:else if focus.narrowed}
  <RenderNode {form} node={focus.narrowed} {onRemove} />
{:else}
  {#each focus.stage as slot (slot.path)}
    {#if slot.kind === 'node'}
      <RenderNode {form} node={focus.slotNode(slot)} {onRemove} />
    {:else}
      {#if focus.stage.length > 1}
        <p class="rz-stage__label" data-list={slot.path}>{slot.label}</p>
      {/if}
      <Renders {form} list={slot.path} {onRemove} />
      {#if onDocument && !focus.locked}
        <StageAdd list={slot.path} />
      {/if}
    {/if}
  {/each}
{/if}
{#if showAdd && homeList}
  <StageAdd list={homeList} />
{/if}

<style lang="postcss">
  /* Above its list, in the list's column; a list further down starts one gap lower. */
  .rz-stage__label {
    max-width: var(--rz-document-width, 60rem);
    margin-inline: auto;
    margin-bottom: var(--rz-size-2);
    font-size: var(--rz-text-xs);
    color: var(--rz-fg-subtle);

    &:not(:first-child) {
      margin-top: var(--rz-size-10);
    }
  }

  /* A group, out of any list, starts as far down as a list's label does. */
  :global(.rz-blocks-focus__renders > .rz-renders__item:not(:first-child)) {
    margin-top: var(--rz-size-10);
  }
</style>
