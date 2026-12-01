<script lang="ts">
  import { FormFieldBuilder } from '#lib/core/fields/builders/index.js';
  import { isFormField } from '#lib/core/fields/util.js';
  import type { GenericDoc } from '#lib/core/prototype/types.js';
  import { getBlocksFocusContext } from '#lib/fields/blocks/component/focus/focus.svelte.js';
  import type { GroupFieldBuilder } from '#lib/fields/group/index.js';
  import FieldsPreview from '#lib/panel/components/fields/FieldsPreview.svelte';
  import FieldsPreviewTrigger from '#lib/panel/components/fields/FieldsPreviewTrigger.svelte';
  import RenderFields from '#lib/panel/components/fields/RenderFields.svelte';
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
  const focus = getBlocksFocusContext(form);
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

  function handleClick() {
    groupOpen = !groupOpen;
    writeStored(key, String(groupOpen));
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

  // A render placed too deep is not used: said once per mount. Live edit and a nested create have
  // no focus, and a group placed in the document or a tab is a node, hidden by its condition or
  // not: neither says anything.
  // group('footer').fields(group('address').fields(…).render(AddressRender)).render(FooterRender)
  $effect(() => {
    untrack(() => {
      if (focus && config.get.render && !focus.nodeAt(nodePath)) {
        console.warn(
          `group at ${nodePath}: render() is not used. Focus mode draws a group placed in the document or in a tab.`
        );
      }
    });
  });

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
</script>

<!--
  A card: its name and a chevron, then its fields, or a preview of their values when folded. A
  card that opens focus mode has the way in where the chevron is, and its preview always.
-->
<div
  class="rz-group-field__wrapper"
  class:rz-group-field__wrapper--hidden={!field.visible}
  class:rz-group-field__wrapper--open={groupOpen}
  class:rz-group-field__wrapper--invalid={invalid}
>
  {#if focusable}
    <button
      onclick={edit}
      type="button"
      class:rz-group-field__trigger--live={form.isLive}
      class="rz-group-field__trigger"
      data-focus-open={nodePath}
    >
      <span class="rz-group-field__title">{config.get.label}</span>
      <span class="rz-group-field__chevron" aria-hidden="true">
        <Maximize2 size="14" />
      </span>
    </button>
    <FieldsPreviewTrigger class="rz-group-field__preview" onclick={edit}>
      <FieldsPreview
        preview={config.get.preview}
        fields={previewFields}
        getField={(field) => form.useField(basePath + field.name, field)}
      />
    </FieldsPreviewTrigger>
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
      <FieldsPreviewTrigger class="rz-group-field__preview" onclick={handleClick}>
        <FieldsPreview
          preview={config.get.preview}
          fields={previewFields}
          getField={(field) => form.useField(basePath + field.name, field)}
        />
      </FieldsPreviewTrigger>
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

  .rz-group-field__wrapper--hidden {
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

  /* Folded: the values under a hairline, the card's bottom corners kept. */
  .rz-group-field__wrapper :global(.rz-group-field__preview) {
    overflow: hidden;
    border-radius: 0 0 var(--rz-radius-xl) var(--rz-radius-xl);
    box-shadow: inset 0 1px 0 var(--rz-border);
  }
</style>
