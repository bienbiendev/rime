<script lang="ts">
  import type { BuiltArea, BuiltCollection } from '#lib/core/config/types.js';
  import { getFieldAtPath } from '#lib/core/fields/util.js';
  import { t__ } from '#lib/core/i18n/index.js';
  import { getFocusContext } from '#lib/panel/components/sections/focus/focus.svelte.js';
  import { titleOrUntitled } from '#lib/panel/util/title.js';
  import { getConfigContext } from '#lib/panel/context/config.svelte.js';
  import type { DocumentFormContext } from '#lib/panel/context/documentForm.svelte.js';
  import { errorText } from '#lib/panel/util/error-text.js';
  import { formatWhen, isRelative } from '#lib/panel/util/time.js';
  import { capitalize } from '#lib/util/string.js';
  import X from '@lucide/svelte/icons/x';
  import { Button } from '../../ui/button';
  import PageHeader from '../../ui/page-header/PageHeader.svelte';
  import DocumentBar from './DocumentBar.svelte';
  import DocumentUrl from './DocumentUrl.svelte';

  // Props
  type Props = {
    onClose?: any;
    form: DocumentFormContext;
    config: BuiltArea | BuiltCollection;
    /** What a locale pick does; the document settles its unsaved changes before switching. */
    onLocaleSwitch: (code: string) => unknown;
  };
  const { form, onClose, config, onLocaleSwitch }: Props = $props();

  const onCloseIsDefined = $derived(!!onClose);
  const { raw } = getConfigContext();
  /** This document's focus mode: none in a nested create. */
  // svelte-ignore state_referenced_locally
  const focus = getFocusContext(form);

  /**
   * While focus is open, the document's bar moves into the focus header, and back when it closes.
   * One bar, never mounted twice: its menus, its dialogs and its ⌘K lines stay as they are.
   */
  function showInFocus(node: HTMLElement) {
    const target = focus?.bar;
    if (!target) return;
    const home = new Comment();
    node.before(home);
    target.append(node);
    return () => home.replaceWith(node);
  }

  /** The heading: the document's title, "Untitled" until it has one. */
  const untitled = $derived(!form.title);
  const heading = $derived(titleOrUntitled(form.title));

  /** The title field the heading edits, `isTitle('inline')`; its label names the input. */
  const titleField = $derived(form.inlineTitle ? form.useField<string>(form.inlineTitle) : null);
  const titleLabel = $derived(
    form.inlineTitle ? getFieldAtPath(form.inlineTitle, config.fields)?.get.label : undefined
  );

  /**
   * The line under the heading: what the document is, then who edited it last, and when.
   *
   * ```
   * Page · edited by Email, 2 h ago     a collection's document
   * Edited yesterday                      an area, nobody named
   * Page                                  a document being created
   * ```
   *
   * A relative time reads mid-sentence, lowercased; a date keeps its case.
   */
  const meta = $derived.by(() => {
    const parts: string[] = [];
    if (config.type === 'collection') parts.push(config.label.singular);
    if (form.values.id && form.values.updatedAt) {
      const now = new Date();
      const formatted = formatWhen(form.values.updatedAt, now, raw.panel.language);
      const when = isRelative(form.values.updatedAt, now)
        ? formatted.charAt(0).toLowerCase() + formatted.slice(1)
        : formatted;
      const who = form.values.updatedBy?.name;
      parts.push(who ? t__('common.edited_by', who, when) : t__('common.edited', when));
    }
    return capitalize(parts.join(' · '));
  });
</script>

{#snippet topLeft()}
  <Button onclick={() => onClose()} icon={X} variant="text">{t__('common.close')}</Button>
{/snippet}

{#snippet title()}
  {#if titleField}
    <input
      class="rz-document-title-input"
      id={form.inlineTitle}
      name={form.inlineTitle}
      aria-label={titleLabel}
      aria-invalid={titleField.error ? 'true' : undefined}
      aria-describedby={titleField.error ? 'rz-document-title-error' : undefined}
      placeholder={t__('common.untitled')}
      autocomplete="off"
      size={Math.max((titleField.value || t__('common.untitled')).length, 1)}
      value={titleField.value ?? ''}
      readonly={!titleField.editable}
      oninput={(event) => (titleField.value = event.currentTarget.value)}
    />
  {:else}
    <span class="rz-document-title" data-empty={untitled ? '' : null}>{heading}</span>
  {/if}
{/snippet}

{#snippet metaLine()}
  {#if titleField?.error}
    <span id="rz-document-title-error" class="rz-document-title-error">
      {errorText(titleField.error)}
    </span>
  {:else}
    <span class="rz-document-meta">{meta}</span>
  {/if}
{/snippet}

{#snippet urlLine()}
  <DocumentUrl {form} {config} />
{/snippet}

<!--
  The bar: the breadcrumb, then the document's bar. Under it, the heading, the meta line and the
  url. While focus is open, the document's bar shows in the focus header.
-->
<PageHeader
  topLeft={onCloseIsDefined ? topLeft : undefined}
  {title}
  meta={meta || titleField?.error ? metaLine : undefined}
  aside={form.values.url ? urlLine : undefined}
>
  {#snippet topRight()}
    <div class="rz-document-bar" {@attach showInFocus}>
      <DocumentBar {form} {config} {onLocaleSwitch} />
    </div>
  {/snippet}
</PageHeader>

<style lang="postcss">
  .rz-document-bar {
    display: contents;
  }

  .rz-document-title[data-empty] {
    color: var(--rz-fg-subtle);
  }

  /*
   * The title field as the heading: the heading's type and no box, as wide as its text. A line
   * under it on hover, the accent's while typing, the danger's on an error.
   */
  .rz-document-title-input {
    /* One line of the heading, empty with its placeholder or filled. */
    display: block;
    height: 1lh;
    field-sizing: content;
    max-width: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    letter-spacing: inherit;
    line-height: inherit;
    outline: none;
    transition: box-shadow 0.15s;

    &::placeholder {
      color: var(--rz-fg-subtle);
    }

    &:hover:not(:read-only) {
      box-shadow: inset 0 -1px 0 var(--rz-border-strong);
    }

    &:focus-visible {
      box-shadow: inset 0 -2px 0 var(--rz-accent);
    }

    &[aria-invalid] {
      box-shadow: inset 0 -2px 0 var(--rz-danger);
    }
  }

  .rz-document-title-error {
    color: var(--rz-danger);
    font-size: var(--rz-text-sm);
  }

  .rz-document-meta {
    font-size: var(--rz-text-sm);
  }
</style>
