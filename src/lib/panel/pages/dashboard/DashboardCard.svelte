<script lang="ts">
  import type { IconProps } from '@lucide/svelte';
  import type { Component, Snippet } from 'svelte';

  type Props = {
    title: string;
    /** Where the title leads. */
    href?: string;
    icon?: Component<IconProps>;
    /** How many documents the card stands for, after the title. */
    count?: number | null;
    description?: string | null;
    actions?: Snippet;
    children: Snippet;
  };
  const { title, href, icon: Icon, count, description, actions, children }: Props = $props();
</script>

{#snippet name()}
  {#if Icon}
    <Icon size={14} aria-hidden="true" />
  {/if}
  {title}
{/snippet}

<section class="rz-dashboard-card">
  <header class="rz-dashboard-card__head">
    <h2 class="rz-dashboard-card__title">
      {#if href}
        <a class="rz-dashboard-card__link" {href}>{@render name()}</a>
      {:else}
        {@render name()}
      {/if}
      {#if typeof count === 'number'}
        <span class="rz-dashboard-card__count">{count}</span>
      {/if}
    </h2>
    {#if description}
      <p class="rz-dashboard-card__description">{description}</p>
    {/if}
    {#if actions}
      <div class="rz-dashboard-card__actions">
        {@render actions()}
      </div>
    {/if}
  </header>

  {@render children()}
</section>

<style type="postcss">
  @import '../../style/mixins/index.css';

  .rz-dashboard-card {
    container: rz-dashboard-card / inline-size;
    @mixin surface raised;
    border-radius: var(--rz-radius-lg);
    overflow: hidden;
  }

  .rz-dashboard-card__head {
    display: flex;
    align-items: center;
    gap: var(--rz-size-2);
    min-height: --size(10.5);
    padding: 0 var(--rz-size-2-5) 0 var(--rz-size-3-5);
  }

  .rz-dashboard-card__title {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: var(--rz-size-2);
    @mixin font-medium;

    :global(svg) {
      color: var(--rz-fg-subtle);
    }
  }

  .rz-dashboard-card__link {
    display: flex;
    align-items: center;
    gap: var(--rz-size-2);
    border-radius: var(--rz-radius-sm);

    &:hover {
      text-decoration: underline;
      text-underline-offset: 0.2em;
    }

    &:focus-visible {
      @mixin focus-ring;
    }
  }

  .rz-dashboard-card__count {
    color: var(--rz-fg-subtle);
    font-size: var(--rz-text-sm);
    font-variant-numeric: tabular-nums;
    @mixin font-normal;
  }

  .rz-dashboard-card__description {
    min-width: 0;
    color: var(--rz-fg-subtle);
    font-size: var(--rz-text-sm);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .rz-dashboard-card__actions {
    display: flex;
    align-items: center;
    gap: var(--rz-size-0-5);
    margin-left: auto;

    /* A button of the head is as small as the head's text. */
    :global(.rz-button) {
      gap: var(--rz-size-1);
      height: var(--rz-size-7);
      padding: 0 var(--rz-size-2-5) 0 var(--rz-size-2);
      border-radius: var(--rz-radius-md);
      font-size: var(--rz-text-sm);
    }

    :global(.rz-button svg) {
      width: var(--rz-size-3);
      height: var(--rz-size-3);
    }
  }
</style>
