<script lang="ts">
  import type { DocumentFormContext } from '#lib/panel/context/documentForm.svelte.js';
  import { getBlocksFocusContext } from './focus.svelte.js';
  import Renders from './Renders.svelte';

  /** `onRemove` asks first when a block to remove holds blocks of its own. */
  type Props = { form: DocumentFormContext; onRemove: () => void };
  const { form, onRemove }: Props = $props();

  // svelte-ignore state_referenced_locally
  const focus = getBlocksFocusContext(form)!;
  const narrowed = $derived(focus.narrowed);
</script>

<!-- What the stage shows: the narrowed block alone, in its own list, or each list on stage. -->
{#if narrowed}
  <Renders {form} list={narrowed.list} only={narrowed.index} {onRemove} />
{:else}
  {#each focus.stage as slot (slot.path)}
    <Renders {form} list={slot.path} {onRemove} />
  {/each}
{/if}
