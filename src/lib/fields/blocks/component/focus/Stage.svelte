<script lang="ts">
  import type { DocumentFormContext } from '#lib/panel/context/documentForm.svelte.js';
  import { getBlocksFocusContext } from './focus.svelte.js';
  import Renders from './Renders.svelte';

  /** `onRemove` asks first when a block to remove holds blocks of its own. */
  type Props = { form: DocumentFormContext; onRemove: () => void };
  const { form, onRemove }: Props = $props();

  const focus = getBlocksFocusContext()!;
</script>

<!-- What the stage shows: the narrowed block alone, in its own list, or each list on stage. -->
{#if focus.narrowed}
  <Renders {form} list={focus.narrowed.list} only={focus.narrowed.index} {onRemove} />
{:else}
  {#each focus.stage as slot (slot.path)}
    <Renders {form} list={slot.path} {onRemove} />
  {/each}
{/if}
