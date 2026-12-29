<script lang="ts">
  import { t__ } from '#lib/core/i18n/index.js';
  import X from '@lucide/svelte/icons/x';
  import type { Snippet } from 'svelte';

  /** A picked value as a chip: its label, a link when `href` is set, and a button to remove it. */
  type Props = {
    /** The remove button is not drawn. */
    readOnly: boolean;
    children: Snippet;
    onRemove: () => void;
    href?: string;
    /** What a screen reader says for the remove button. */
    removeLabel?: string;
  };
  const { readOnly, children, onRemove, href, removeLabel }: Props = $props();
</script>

<div class="rz-tag" class:rz-tag--readonly={readOnly}>
  <svelte:element this={href ? 'a' : 'span'} class="rz-tag__label" {href}>
    {@render children()}
  </svelte:element>
  {#if !readOnly}
    <button
      class="rz-tag__button"
      type="button"
      onclick={onRemove}
      aria-label={removeLabel ?? t__('fields.remove')}
    >
      <X size={12} />
    </button>
  {/if}
</div>

<style type="postcss">
  @import '../../../style/mixins/index.css';

  .rz-tag {
    @mixin surface raised;
    display: inline-flex;
    align-items: center;
    gap: var(--rz-size-0-5);
    min-width: 0;
    max-width: 100%;
    height: var(--rz-size-6);
    padding-inline: var(--rz-size-2) var(--rz-size-0-5);
    border-radius: var(--rz-radius-md);
    font-size: var(--rz-text-sm);
  }

  .rz-tag--readonly {
    padding-inline-end: var(--rz-size-2);
  }

  .rz-tag__label {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    border-radius: var(--rz-radius-sm);
  }

  .rz-tag__label[href] {
    &:hover {
      text-decoration: underline;
      text-underline-offset: 2px;
    }
    &:focus-visible {
      @mixin focus-ring;
    }
  }

  .rz-tag__button {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: var(--rz-size-5);
    height: var(--rz-size-5);
    border-radius: var(--rz-radius-sm);
    color: var(--rz-fg-subtle);
    cursor: pointer;
    transition:
      color 0.15s,
      background-color 0.15s;

    &:hover {
      background-color: var(--rz-bg-hover);
      color: var(--rz-fg);
    }
    &:focus-visible {
      @mixin focus-ring;
    }
  }
</style>
