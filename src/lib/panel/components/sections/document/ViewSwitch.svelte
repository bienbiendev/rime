<script lang="ts">
  import { t__ } from '#lib/core/i18n/index.js';
  import { getFocusContext } from '#lib/panel/components/sections/focus/focus.svelte.js';
  import * as DropdownMenu from '#lib/panel/components/ui/dropdown-menu/index.js';
  import type { DocumentFormContext } from '#lib/panel/context/documentForm.svelte.js';
  import Check from '@lucide/svelte/icons/check';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import FileText from '@lucide/svelte/icons/file-text';
  import LayoutTemplate from '@lucide/svelte/icons/layout-template';
  import PencilRuler from '@lucide/svelte/icons/pencil-ruler';
  import Button from '../../ui/button/button.svelte';

  type Props = { form: DocumentFormContext };
  const { form }: Props = $props();

  /** This document's focus mode: none in a nested create. */
  // svelte-ignore state_referenced_locally
  const focus = getFocusContext(form);

  /** The view on screen: the editor while focus is open, else the document. */
  const editing = $derived(!!focus && focus.path !== null);
  /** The editor, on a document with lists for it, or open already on one of its lists. */
  const hasEditor = $derived(!!focus && (editing || focus.isTarget('')));
  /** The live editor, on the page at its url; a read-only form shows it greyed. */
  const live = $derived(form.config.live && form.values._live ? form.values._live : null);
</script>

<!--
  The document's views: the document, the editor, the live editor. Only with two of them or more.

  [▤ Document ▾]   ->   ✓ Document
                          Editor
                          ───────
                          Live edit
-->
{#if hasEditor || live}
  <DropdownMenu.Root>
    <DropdownMenu.Trigger>
      {#snippet child({ props })}
        <Button size="sm" variant="ghost" {...props} class="{props.class} rz-view-switch__trigger">
          {#if editing}
            <LayoutTemplate size="14" />
            {t__('common.editor')}
          {:else}
            <FileText size="14" />
            {t__('common.document')}
          {/if}
          <ChevronDown size="14" />
        </Button>
      {/snippet}
    </DropdownMenu.Trigger>

    <DropdownMenu.Portal>
      <DropdownMenu.Content align="end" sideOffset={6} class="rz-document-menu rz-view-switch">
        <DropdownMenu.Item onclick={() => editing && focus?.close()}>
          <FileText size="14" />
          <span class="rz-view-switch__grow">{t__('common.document')}</span>
          {#if !editing}<Check size="14" />{/if}
        </DropdownMenu.Item>
        {#if hasEditor}
          <DropdownMenu.Item onclick={() => !editing && focus?.open('')}>
            <LayoutTemplate size="14" />
            <span class="rz-view-switch__grow">{t__('common.editor')}</span>
            {#if editing}<Check size="14" />{/if}
          </DropdownMenu.Item>
        {/if}
        {#if live}
          <DropdownMenu.Separator />
          <DropdownMenu.Item disabled={form.readOnly}>
            {#snippet child({ props })}
              <a
                {...props}
                class="{props.class} rz-view-switch__live"
                href={form.readOnly ? undefined : live}
              >
                <PencilRuler size="14" />
                {t__('common.live_edit')}
              </a>
            {/snippet}
          </DropdownMenu.Item>
        {/if}
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>
{/if}

<style lang="postcss">
  /* The view's name takes the row, the check of the one on screen sits at its end. */
  :global(.rz-view-switch .rz-view-switch__grow) {
    flex: 1;
  }
</style>
