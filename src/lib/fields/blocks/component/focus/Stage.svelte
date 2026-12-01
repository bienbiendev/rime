<script lang="ts">
  import type { DocumentFormContext } from '#lib/panel/context/documentForm.svelte.js';
  import { getBlocksFocusContext } from './focus.svelte.js';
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
  What the stage shows: the narrowed block alone, in its own list, or each list on stage, under
  its label when there are several. The document's stage has an add under each list.
-->
{#if focus.narrowed}
  <Renders {form} list={focus.narrowed.list} only={focus.narrowed.index} {onRemove} />
{:else}
  {#each focus.stage as slot (slot.path)}
    {#if focus.stage.length > 1}
      <p class="rz-stage__label" data-list={slot.path}>{slot.label}</p>
    {/if}
    <Renders {form} list={slot.path} {onRemove} />
    {#if onDocument && !focus.locked}
      <StageAdd list={slot.path} />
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
</style>
