<script lang="ts">
  import { FormFieldBuilder } from '#lib/core/fields/builders/index.js';
  import { isFormField } from '#lib/core/fields/util.js';
  import { t__ } from '#lib/core/i18n/index.js';
  import type { GenericDoc } from '#lib/core/prototype/types.js';
  import type { GroupFieldBuilder } from '#lib/fields/group/index.js';
  import FieldsPreview from '#lib/panel/components/fields/FieldsPreview.svelte';
  import FieldsPreviewTrigger from '#lib/panel/components/fields/FieldsPreviewTrigger.svelte';
  import RenderFields from '#lib/panel/components/fields/RenderFields.svelte';
  import { getFocusContext } from '#lib/panel/components/sections/focus/focus.svelte.js';
  import { getAccordionContext } from '#lib/panel/context/accordion.svelte.js';
  import type { DocumentFormContext } from '#lib/panel/context/documentForm.svelte.js';
  import { getUserContext } from '#lib/panel/context/user.svelte.js';
  import { readStored, writeStored } from '#lib/panel/util/storage.js';
  import { normalizeFieldPath } from '#lib/util/string.js';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import Maximize2 from '@lucide/svelte/icons/maximize-2';
  import { untrack } from 'svelte';

  type Props = {
    path: string;
    config: GroupFieldBuilder;
    form: DocumentFormContext<GenericDoc>;
  };
  const { config, path, form }: Props = $props();

  /** The document's focus mode: none in live edit, a nested create or a rich-text fields node. */
  // svelte-ignore state_referenced_locally
  const focus = getFocusContext(form);
  const nodePath = $derived(normalizeFieldPath(path));
  /**
   * A group with a render placed in the document or in a tab, in the document's own form: a card
   * that opens focus mode on it, and never unfolds.
   */
  const focusable = $derived(!!focus && !!config.get.render && !!focus.nodeAt(nodePath));

  const key = $derived(
    `group-${config.get.fields
      .filter(isFormField)
      .map((f) => f.name)
      .join('-')}`
  );
  // A card that opens focus does not read the open state the browser remembers.
  // svelte-ignore state_referenced_locally
  let groupOpen = $state(focusable ? false : readStored(key) === 'true');

  const field = $derived(form.useField(path, config));

  /** Folded, the group shows its name alone: no preview of its values under it. */
  const bare = $derived(config.get.preview === false);
  const preview = $derived(config.get.preview || undefined);

  /** Opens or folds the group; the browser remembers it. */
  function setOpen(open: boolean) {
    groupOpen = open;
    writeStored(key, String(open));
  }

  /**
   * The accordion of the field list around: a bare group with no render joins it, with the bare
   * groups next to it.
   */
  const accordion = getAccordionContext();
  // svelte-ignore state_referenced_locally
  const chained = !!accordion && config.get.preview === false && !config.get.render;
  $effect(() => {
    if (!chained || !accordion) return;
    const at = path;
    return untrack(() =>
      accordion.join(at, {
        visible: () => shown,
        open: () => groupOpen,
        close: () => setOpen(false)
      })
    );
  });
  /** Where the group sits in its accordion: `first`, `middle`, `last`, or none alone. */
  const place = $derived(chained && accordion ? accordion.place(path) : null);
  /** The edges the folded group cuts, so the hairline to its neighbour is drawn once. */
  const cut = $derived(chained && accordion ? accordion.cut(path) : null);

  /** Opens or folds the group; opened, the others of its accordion fold. */
  function handleClick() {
    setOpen(!groupOpen);
    if (groupOpen) accordion?.opened(path);
  }

  /** Opens the document's stage, this group selected, its fields in the panel. */
  function edit() {
    focus?.open('', nodePath);
    focus?.inspect();
  }

  /** The card has an error under its path: its fields are not in it to carry the mark. */
  const invalid = $derived(
    focusable &&
      Object.keys(form.errors.value).some(
        (errorPath) => errorPath === nodePath || errorPath.startsWith(`${nodePath}.`)
      )
  );

  /** What the card's head does, said on hover and to a screen reader after the group's name. */
  const openEditor = t__('fields.open_editor');

  const user = getUserContext();

  const basePath = $derived(path ? `${path}.` : '');

  // The preview shows the values of the form fields the user can read, and in live mode the
  // live ones. The title the heading edits, `isTitle('inline')`, is left out, as in the form.
  const previewFields = $derived.by(() => {
    return config.get.fields
      .filter((field) => field instanceof FormFieldBuilder)
      .filter((field) => basePath + field.name !== form.inlineTitle)
      .filter((field) => !form.isLive || (form.isLive && field.get.live))
      .filter((field) => field.use.accessRead(user.attributes, { id: form.values.id }));
  });

  /**
   * The group takes room: it is visible, and so is one of its fields. Folded, a bare group says
   * so with `data-visible`, as the preview's rows do (RenderFields.svelte).
   */
  const shown = $derived(
    field.visible &&
      previewFields.some(
        (builder) => !builder.get.hidden && form.useField(basePath + builder.name, builder).visible
      )
  );
</script>

<!--
  A card: its name and a chevron, then its fields, or a preview of their values when folded, or
  nothing with `preview(false)`. A card that opens focus mode has the way in where the chevron
  is, and its preview always, unless `preview(false)`. In an accordion, `data-accordion` says
  where the card sits.
-->
<div
  class="rz-group-field__wrapper"
  class:rz-group-field__wrapper--hidden={!field.visible}
  class:rz-group-field__wrapper--open={groupOpen}
  class:rz-group-field__wrapper--invalid={invalid}
  data-accordion={place}
  data-cut={cut}
  data-visible={bare && shown ? '' : null}
>
  {#if focusable}
    <button
      onclick={edit}
      type="button"
      class:rz-group-field__trigger--live={form.isLive}
      class="rz-group-field__trigger"
      title={openEditor}
      aria-label="{config.get.label}, {openEditor}"
      data-focus-open={nodePath}
    >
      <span class="rz-group-field__title">{config.get.label}</span>
      <span class="rz-group-field__chevron" aria-hidden="true">
        <Maximize2 size="14" />
      </span>
    </button>
    {#if !bare}
      <FieldsPreviewTrigger class="rz-group-field__preview" onclick={edit}>
        <FieldsPreview
          {preview}
          fields={previewFields}
          getField={(field) => form.useField(basePath + field.name, field)}
        />
      </FieldsPreviewTrigger>
    {/if}
  {:else}
    <button
      onclick={handleClick}
      type="button"
      aria-expanded={groupOpen}
      class:open={groupOpen}
      class:rz-group-field__trigger--live={form.isLive}
      class="rz-group-field__trigger"
    >
      <span class="rz-group-field__title">{config.get.label}</span>
      <span class="rz-group-field__chevron" aria-hidden="true">
        <ChevronDown size="14" />
      </span>
    </button>

    {#if !groupOpen}
      {#if !bare}
        <FieldsPreviewTrigger class="rz-group-field__preview" onclick={handleClick}>
          <FieldsPreview
            {preview}
            fields={previewFields}
            getField={(field) => form.useField(basePath + field.name, field)}
          />
        </FieldsPreviewTrigger>
      {/if}
    {:else}
      <div class="rz-group-field__content">
        <RenderFields {path} fields={config.get.fields} {form} />
      </div>
    {/if}
  {/if}
</div>

<style lang="postcss">
  @import '../../../panel/style/mixins/index.css';

  .rz-group-field__wrapper {
    @mixin surface raised;
    border-radius: var(--rz-radius-xl);
  }

  /* Inside a group, a block, a tree item or the inspector: a hairline, no second fill. */
  :global(.rz-group-field__content) .rz-group-field__wrapper,
  :global(.rz-block__fields) .rz-group-field__wrapper,
  :global(.rz-tree-item__fields) .rz-group-field__wrapper,
  :global(.rz-inspector__fields) .rz-group-field__wrapper {
    background-color: transparent;
    box-shadow: 0 0 0 1px var(--rz-border);
  }

  .rz-group-field__wrapper:global(:has(.rz-field-error)),
  .rz-group-field__wrapper--invalid {
    @mixin invalid-field;
  }

  /* A group hidden by its condition takes no room, its cell neither, whatever its fields say. */
  .rz-group-field__wrapper--hidden,
  :global(.rz-render-fields__field:has(> .rz-group-field__wrapper--hidden)) {
    display: none;
  }

  /* The fields, 14px from the card's sides, 20px apart. */
  .rz-group-field__content {
    --rz-fields-padding: var(--rz-size-3-5);
    --rz-fields-gap: var(--rz-size-5);
    padding-block: var(--rz-size-4);
  }

  /* The card's head: its name, then a chevron; a hairline under it while the group is open. */
  .rz-group-field__trigger {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--rz-size-2);
    width: 100%;
    height: var(--rz-size-10);
    padding: 0 var(--rz-size-1-5) 0 var(--rz-size-3-5);
    border-radius: var(--rz-radius-xl);
    text-align: left;
    @mixin font-medium;

    &:focus-visible {
      @mixin focus-ring;
    }
  }

  .rz-group-field__wrapper--open > .rz-group-field__trigger {
    border-radius: var(--rz-radius-xl) var(--rz-radius-xl) 0 0;
    box-shadow: inset 0 -1px 0 var(--rz-border);
  }

  .rz-group-field__title {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .rz-group-field__chevron {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: var(--rz-size-7);
    height: var(--rz-size-7);
    border-radius: var(--rz-radius-lg);
    color: var(--rz-fg-subtle);
    transition:
      color 0.15s,
      background-color 0.15s;

    :global(svg) {
      transition: rotate 0.2s ease;
    }
  }

  .rz-group-field__trigger:hover .rz-group-field__chevron {
    background-color: var(--rz-bg-hover);
    color: var(--rz-fg);
  }

  .rz-group-field__trigger.open .rz-group-field__chevron :global(svg) {
    rotate: -180deg;
  }

  .rz-group-field__trigger--live {
    font-size: var(--rz-text-md);
  }

  /*
   * In an accordion: each card joined to the one above, on one shared hairline, the corners at
   * the accordion's ends only. An invalid card keeps its red edge over its neighbours'.
   */
  .rz-group-field__wrapper[data-accordion] {
    position: relative;
  }

  .rz-group-field__wrapper[data-accordion='middle'],
  .rz-group-field__wrapper[data-accordion='last'] {
    margin-top: calc(1px - var(--rz-fields-gap, var(--rz-size-6)));
  }

  .rz-group-field__wrapper[data-accordion='first'] {
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
  }

  .rz-group-field__wrapper[data-accordion='middle'] {
    border-radius: 0;
  }

  .rz-group-field__wrapper[data-accordion='last'] {
    border-top-left-radius: 0;
    border-top-right-radius: 0;
  }

  /*
   * The hairline between two cards is drawn by one of them alone, so it has the ink of the cards'
   * sides: a folded card cuts the edges `data-cut` names. Only a folded card, its head alone,
   * cuts: no menu of its fields can open past the cut.
   */
  .rz-group-field__wrapper[data-cut='top'] {
    clip-path: inset(0 -4px -4px -4px);
  }

  .rz-group-field__wrapper[data-cut='bottom'] {
    clip-path: inset(-4px -4px 0 -4px);
  }

  .rz-group-field__wrapper[data-cut='both'] {
    clip-path: inset(0 -4px 0 -4px);
  }

  /* The focus ring inside the head, where no cut and no neighbour hides it. */
  .rz-group-field__wrapper[data-accordion] > .rz-group-field__trigger {
    border-radius: inherit;
    outline-offset: -2px;
  }

  .rz-group-field__wrapper--open[data-accordion] > .rz-group-field__trigger {
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
  }

  .rz-group-field__wrapper[data-accordion]:global(:has(.rz-field-error)),
  .rz-group-field__wrapper--invalid[data-accordion] {
    z-index: 1;
  }

  /* Folded: the values under a hairline, the card's bottom corners kept. */
  .rz-group-field__wrapper :global(.rz-group-field__preview) {
    overflow: hidden;
    border-radius: 0 0 var(--rz-radius-xl) var(--rz-radius-xl);
    box-shadow: inset 0 1px 0 var(--rz-border);
  }
</style>
