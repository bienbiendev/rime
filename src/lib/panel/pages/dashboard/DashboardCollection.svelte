<script lang="ts">
  import { createPath } from '#lib/panel/util/url.js';
  import { t__ } from '#lib/core/i18n/index.js';
  import { UPLOAD_PATH } from '#lib/core/prototype/collection/upload/constant.js';
  import type { GenericDoc } from '#lib/core/prototype/types.js';
  import { apiUrl, panelPath } from '#lib/core/routes/util.js';
  import Avatar from '#lib/panel/components/sections/collection/Avatar.svelte';
  import DocStatus from '#lib/panel/components/sections/collection/DocStatus.svelte';
  import When from '#lib/panel/components/sections/collection/When.svelte';
  import BulkUploadDialog from '#lib/panel/components/sections/collection/bulk-upload/BulkUploadDialog.svelte';
  import GridItem from '#lib/panel/components/sections/collection/grid/grid-item/GridItem.svelte';
  import { titleOrUntitled } from '#lib/panel/util/title.js';
  import Button from '#lib/panel/components/ui/button/button.svelte';
  import { getConfigContext } from '#lib/panel/context/config.svelte.js';
  import { capitalize } from '#lib/util/string.js';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Plus from '@lucide/svelte/icons/plus';
  import Upload from '@lucide/svelte/icons/upload';
  import DashboardCard from './DashboardCard.svelte';
  import DashboardRow from './DashboardRow.svelte';
  import type { DashboardEntry } from './types.js';

  type Props = { entry: DashboardEntry & { prototype: 'collection' }; now: Date };
  const { entry, now }: Props = $props();

  const config = getConfigContext();
  const collectionConfig = $derived(config.getCollection(entry.slug));
  const docs = $derived(entry.lastEdited ?? []);
  const hasDrafts = $derived(!!collectionConfig.versions?.draft);
  const isUpload = $derived(!!collectionConfig.upload);
  // The people of an auth collection show as avatars, their role after their name.
  const isPeople = $derived(!!collectionConfig.auth);
  let uploadOpen = $state(false);

  const createHref = $derived(createPath(collectionConfig));

  // The files uploaded from the dashboard land in the root folder.
  const uploadTarget = $derived({
    url: apiUrl(collectionConfig.kebab),
    path: UPLOAD_PATH.ROOT_NAME,
    accept: collectionConfig.upload?.accept
  });

  const nameOf = (doc: GenericDoc): string => titleOrUntitled(doc.name || doc.title);

  // ['editor'] -> 'Editor'
  const roleOf = (doc: GenericDoc): string =>
    Array.isArray(doc.roles) && typeof doc.roles[0] === 'string' ? capitalize(doc.roles[0]) : '';
</script>

<DashboardCard
  title={entry.title}
  href={entry.link}
  icon={config.raw.icons[entry.slug]}
  count={entry.count}
  description={entry.description}
>
  {#snippet actions()}
    {#if entry.canCreate && isUpload}
      <Button variant="outline" size="sm" icon={Upload} onclick={() => (uploadOpen = true)}>
        {t__('common.collection_upload')}
      </Button>
    {:else if entry.canCreate}
      <!-- "Create", then the collection's name for a screen reader: "Create Page". -->
      <Button variant="outline" size="sm" icon={Plus} href={createHref}>
        {t__('common.create')}<span class="rz-sr-only"> {collectionConfig.label.singular}</span>
      </Button>
    {/if}
  {/snippet}

  {#if docs.length === 0}
    <p class="rz-dashboard-collection__empty">
      {collectionConfig.label.none || t__('common.no_documents_yet', entry.title)}
      {#if entry.canCreate}
        <a href={createHref}>{t__('common.create_first_one')}</a>
      {/if}
    </p>
  {:else if entry.layout === 'grid'}
    <div class="rz-dashboard-collection__grid">
      {#each docs as doc (doc.id)}
        <GridItem isSelectMode={false} config={collectionConfig} {doc} checked={false} />
      {/each}
    </div>
  {:else}
    <ul class="rz-dashboard-collection__rows">
      {#each docs as doc (doc.id)}
        {#if isPeople}
          <DashboardRow href={panelPath(collectionConfig.kebab, doc.id)} title={nameOf(doc)}>
            {#snippet lead()}
              <Avatar name={nameOf(doc)} />
            {/snippet}
            {#if roleOf(doc)}
              <span class="rz-dashboard-collection__role">{roleOf(doc)}</span>
            {/if}
          </DashboardRow>
        {:else}
          <DashboardRow
            href={panelPath(collectionConfig.kebab, doc.id)}
            title={titleOrUntitled(doc.title)}
          >
            {#if hasDrafts && doc.status}
              <DocStatus status={doc.status} />
            {/if}
            {#if doc.updatedAt}
              <When date={doc.updatedAt} {now} />
            {/if}
          </DashboardRow>
        {/if}
      {/each}
    </ul>
  {/if}

  {#if docs.length}
    <a class="rz-dashboard-collection__more" href={entry.link}>
      {t__('common.view_all')}<span class="rz-sr-only"> {entry.title}</span>
      <ChevronRight size={12} aria-hidden="true" />
    </a>
  {/if}
</DashboardCard>

{#if entry.canCreate && isUpload}
  <BulkUploadDialog target={uploadTarget} bind:open={uploadOpen} />
{/if}

<style type="postcss">
  @import '../../style/mixins/index.css';

  /* The last row of the card. */
  .rz-dashboard-collection__more {
    display: flex;
    align-items: center;
    gap: var(--rz-size-0-5);
    min-height: --size(8.5);
    padding: 0 var(--rz-size-3-5);
    box-shadow: inset 0 1px 0 var(--rz-border);
    color: var(--rz-fg-muted);
    font-size: var(--rz-text-sm);

    &:hover {
      background-color: var(--rz-bg-hover);
      color: var(--rz-fg);
    }

    &:focus-visible {
      outline: none;
      box-shadow:
        inset 0 1px 0 var(--rz-border),
        inset 0 0 0 2px var(--rz-accent-border);
    }
  }

  .rz-dashboard-collection__empty {
    padding: var(--rz-size-3) var(--rz-size-3-5) var(--rz-size-3-5);
    box-shadow: inset 0 1px 0 var(--rz-border);
    color: var(--rz-fg-subtle);

    a {
      color: var(--rz-accent-text);

      &:hover {
        text-decoration: underline;
      }

      &:focus-visible {
        @mixin focus-ring;
      }
    }
  }

  .rz-dashboard-collection__grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--rz-size-3);
    padding: var(--rz-size-0-5) var(--rz-size-3-5) var(--rz-size-3-5);
  }

  @container rz-dashboard-card (min-width: 30rem) {
    .rz-dashboard-collection__grid {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }

  .rz-dashboard-collection__role {
    color: var(--rz-fg-subtle);
    font-size: var(--rz-text-sm);
    white-space: nowrap;
  }
</style>
