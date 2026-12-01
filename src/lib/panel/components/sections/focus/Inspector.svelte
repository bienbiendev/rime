<script lang="ts">
  import { t__ } from '#lib/core/i18n/index.js';
  import RenderFields from '#lib/panel/components/fields/RenderFields.svelte';
  import { Button } from '#lib/panel/components/ui/button/index.js';
  import type { DocumentFormContext } from '#lib/panel/context/documentForm.svelte.js';
  import Focus from '@lucide/svelte/icons/focus';
  import Plus from '@lucide/svelte/icons/plus';
  import ToyBrick from '@lucide/svelte/icons/toy-brick';
  import { getFocusContext } from './focus.svelte.js';
  import { withoutLists } from './tree.js';

  type Props = { form: DocumentFormContext };
  const { form }: Props = $props();

  const focus = getFocusContext()!;
  const node = $derived(focus.currentNode);

  /**
   * The selected node's fields without its lists, at the top level and in its tabs: the stage
   * shows them, or none when hidden. A list in a group stays in its group. The same node gets the
   * same fields back.
   */
  const fields = $derived(node ? withoutLists(node.fields) : []);

  /** "Focus on this block", or "Focus on this group". */
  const focusLabel = $derived(
    node?.kind === 'group' ? t__('fields.focus_group') : t__('fields.focus_block')
  );

  const countOf = (list: string) => {
    const count = form.blocks.list(list).length;
    return count === 1
      ? t__('fields.blocks_count', '1')
      : t__('fields.blocks_count|m|p', String(count));
  };
</script>

{#if node}
  {@const Icon = node.icon ?? ToyBrick}
  <!--
    The selected node, a block or a group: its head, its fields, then how many blocks each of its
    lists holds, and a button that adds one.
  -->
  <article class="rz-inspector" data-path={node.path}>
    <header class="rz-inspector__header">
      <span class="rz-inspector__icon"><Icon size={14} /></span>
      <h3>{node.title}</h3>
      <span class="rz-inspector__path">{node.path}</span>
      {#if node.slots.length && !focus.isNarrowed(node.path)}
        <Button
          class="rz-inspector__focus"
          variant="ghost"
          size="sm"
          icon={Focus}
          title={focusLabel}
          aria-label={focusLabel}
          onclick={() => focus.open(node.path)}
        >
          {t__('fields.focus')}
        </Button>
      {/if}
    </header>
    <div class="rz-inspector__fields">
      <RenderFields {fields} path={node.path} {form} />
    </div>
    {#if node.slots.length}
      <ul class="rz-inspector__lists">
        {#each node.slots as slot (slot.path)}
          <li class="rz-inspector__list">
            <span>{slot.label}</span>
            <span class="rz-inspector__count">{countOf(slot.path)}</span>
            {#if !focus.locked}
              <Button
                class="rz-inspector__add"
                variant="secondary"
                title={t__('fields.add_block')}
                aria-label={t__('fields.add_block')}
                onclick={() => focus.pick(slot.path)}
              >
                <Plus size={14} />
              </Button>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </article>
{/if}

<style lang="postcss">
  @import '../../../style/mixins/index.css';

  /* The head stays on top of the fields, on the page's own fill. */
  .rz-inspector__header {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: var(--rz-size-2);
    height: --size(11.5);
    padding-inline: var(--rz-size-3);
    border-bottom: 1px solid var(--rz-border);
    background-color: var(--rz-bg-page);

    h3 {
      @mixin font-medium;
      @mixin line-clamp 1;
      font-size: var(--rz-text-md);
      white-space: nowrap;
    }
  }

  .rz-inspector__icon {
    display: grid;
    place-items: center;
    width: var(--rz-size-6);
    height: var(--rz-size-6);
    flex-shrink: 0;
    border-radius: var(--rz-radius-sm);
    background-color: var(--rz-bg-well);
    color: var(--rz-fg-muted);
  }

  .rz-inspector__path {
    min-width: 0;
    font-family: var(--rz-font-mono);
    font-size: var(--rz-text-xs);
    color: var(--rz-fg-subtle);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* On the right end of the head. */
  .rz-inspector__header :global(.rz-inspector__focus) {
    flex-shrink: 0;
    margin-left: auto;
  }

  .rz-inspector__fields {
    padding-block: var(--rz-size-6);
  }

  /* Under the fields, past a hairline: each list and its count, in quiet text. */
  .rz-inspector__lists {
    display: grid;
    gap: var(--rz-size-1-5);
    margin: 0 var(--rz-fields-padding) var(--rz-size-16);
    padding-top: var(--rz-size-4);
    border-top: 1px solid var(--rz-border);
    font-size: var(--rz-text-sm);
    color: var(--rz-fg-muted);
  }

  .rz-inspector__list {
    display: flex;
    align-items: center;
    gap: var(--rz-size-2);

    :global(.rz-inspector__add) {
      flex-shrink: 0;
    }
  }

  /* On the right, then the button. */
  .rz-inspector__count {
    margin-left: auto;
    color: var(--rz-fg-subtle);
  }
</style>
