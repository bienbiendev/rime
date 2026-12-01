<script lang="ts">
  import type { BuiltArea, BuiltCollection } from '#lib/core/config/types.js';
  import { t__ } from '#lib/core/i18n/index.js';
  import { VERSIONS_STATUS } from '#lib/core/prototype/shared/versions/constant.js';
  import type { DocumentFormContext } from '#lib/panel/context/documentForm.svelte.js';
  import { getLocaleContext } from '#lib/panel/context/locale.svelte.js';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import { Button } from '../../ui/button';
  import LanguageSwitcher from '../../ui/language-switcher/LanguageSwitcher.svelte';
  import SpinLoader from '../../ui/spin-loader/SpinLoader.svelte';
  import ButtonPublish from './ButtonPublish.svelte';
  import ButtonSave from './ButtonSave.svelte';
  import Settings from './Settings.svelte';
  import VersionMenu from './VersionMenu.svelte';
  import ViewSwitch from './ViewSwitch.svelte';

  type Props = {
    form: DocumentFormContext;
    config: BuiltArea | BuiltCollection;
    /** What a locale pick does; the document settles its unsaved changes before switching. */
    onLocaleSwitch: (code: string) => unknown;
  };
  const { form, config, onLocaleSwitch }: Props = $props();

  const locale = getLocaleContext();

  /**
   * A word on the auto-save, before the buttons: a spinner while one is on its way, the reason
   * when one failed, else when the row on screen was auto-saved — this session's last one, or the
   * row's own time when it was resumed.
   */
  const showAutoSave = $derived(
    form.isAutoSave &&
      (form.autoSaveState === 'saving' || form.autoSaveState === 'paused' || form.values.isAutoSave)
  );
  const autoSavedAt = $derived(form.lastAutoSavedAt ?? form.values.updatedAt);

  /** A saved draft gets Publish, the primary button, and Save steps back beside it. */
  const canPublish = $derived(
    !!config.versions?.draft && !!form.values.id && form.values.status !== VERSIONS_STATUS.PUBLISHED
  );
</script>

<!--
  The document's bar, the same in its header and in focus mode:

  auto-saved 10:42  [Document ▾] [FR ▾] [● Published ▾] [↗] [⋯]  [Save]
-->
<div class="rz-document-actions">
  {#if showAutoSave}
    <span class="rz-auto-save-state" data-auto-save-state={form.autoSaveState}>
      {#if form.autoSaveState === 'saving'}
        <SpinLoader />
      {:else if form.autoSaveState === 'paused'}
        {t__('common.auto_save_paused', form.autoSaveReason ?? '')}
      {:else if autoSavedAt}
        {t__(
          'common.auto_saved_at',
          locale.dateFormat(autoSavedAt, { short: true, withTime: true })
        )}
      {/if}
    </span>
  {/if}

  <ViewSwitch {form} />

  {#if form.nestedLevel === 0}
    <LanguageSwitcher onLocalClick={onLocaleSwitch} />
  {/if}

  {#if config.versions && form.values.id}
    {/* @ts-ignore form doc is GenericDoc as form.values.id is defined */ null}
    <VersionMenu {form} />
  {/if}

  {#if form.values.url}
    <Button
      variant="ghost"
      size="icon-sm"
      icon={ExternalLink}
      href={form.values.url}
      target="_blank"
      rel="noreferrer"
      title={t__('common.open_page')}
      aria-label={t__('common.open_page')}
    />
  {/if}

  {#if form.values.id}
    {/* @ts-ignore form doc is GenericDoc as form.values.id is defined */ null}
    <Settings {form} />
  {/if}

  <ButtonSave {form} size="sm" variant={canPublish ? 'secondary' : 'default'} />

  {#if canPublish}
    <ButtonPublish {form} />
  {/if}
</div>

<style lang="postcss">
  /*
   * The bar's buttons, 28px high: ghost ones in the muted ink, their icons subtler, both
   * darkening on hover or while their menu is open; the save buttons last, a little apart.
   */
  .rz-document-actions {
    --rz-button-ghost-fg: var(--rz-fg-muted);
    display: flex;
    align-items: center;
    gap: var(--rz-size-0-5);

    :global(.rz-button) {
      height: var(--rz-size-7);
      gap: var(--rz-size-1-5);
      padding-inline: var(--rz-size-2-5);
    }

    /* An icon button, square. */
    :global(.rz-button--size-icon-sm) {
      width: var(--rz-size-7);
      padding-inline: 0;
    }

    :global(.rz-button--ghost svg) {
      color: var(--rz-fg-subtle);
      transition: color 0.15s;
    }

    :global(
      .rz-button--ghost:is(:hover, [aria-expanded='true'], [data-state='open']):not(:disabled)
    ) {
      color: var(--rz-fg);
    }

    :global(
      .rz-button--ghost:is(:hover, [aria-expanded='true'], [data-state='open']):not(:disabled) svg
    ) {
      color: var(--rz-fg);
    }

    :global(:is(.rz-button--default, .rz-button--secondary)) {
      padding-inline: var(--rz-size-3);
    }

    :global([data-submit]) {
      margin-left: var(--rz-size-1-5);
    }
  }

  .rz-auto-save-state {
    display: inline-flex;
    align-items: center;
    margin-right: var(--rz-size-2);
    font-size: var(--rz-text-xs);
    color: var(--rz-fg-subtle);
    white-space: nowrap;
  }
  .rz-auto-save-state[data-auto-save-state='paused'] {
    color: var(--rz-warn);
  }

  /* On a narrow page the auto-save note goes. */
  @container main (max-width: 30rem) {
    .rz-auto-save-state {
      display: none;
    }
  }
</style>
