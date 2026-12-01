<script lang="ts">
  import { t__ } from '#lib/core/i18n/index.js';
  import ContextMenu from '#lib/panel/components/ui/context-menu/ContextMenu.svelte';
  import ContextMenuItem from '#lib/panel/components/ui/context-menu/ContextMenuItem.svelte';
  import type { CollectionContext } from '#lib/panel/context/collection.svelte.js';
  import FolderPlus from '@lucide/svelte/icons/folder-plus';
  import DropHint from '../DropHint.svelte';
  import Empty from '../Empty.svelte';
  import Folders from '../folder/Folders.svelte';
  import GridItem from './grid-item/GridItem.svelte';

  type Props = {
    collection: CollectionContext;
    /** Opens the new-folder dialog; without it, the grid offers no right-click menu. */
    oncreatefolder?: () => void;
  };
  const { collection, oncreatefolder }: Props = $props();

  const hasContentUnfiltered = $derived(
    !collection.isFiltered &&
      (collection.docs.length ||
        (collection.isUpload && collection.upload.directories.length) ||
        (collection.isUpload && collection.upload.parentDirectory))
  );

  const hasDocsFiltered = $derived(collection.isFiltered && collection.docs.length);

  const filtersOn = $derived(collection.statusFilter !== 'all' || collection.kindFilter !== 'all');

  // The last cell, or a strip under the folders when there are no files, says files dropped on
  // the page upload; a search hides it.
  const dropHint = $derived(collection.isUpload && collection.canCreate && !collection.isFiltered);

  // An item is dragged onto a folder only when there is one to drop it on.
  const dragEnabled = $derived(
    collection.isUpload &&
      !!(collection.upload.directories.length || collection.upload.parentDirectory)
  );
</script>

{#if hasContentUnfiltered || hasDocsFiltered}
  <div class="rz-page-collection__grid">
    <Folders {collection} />

    {#if collection.shown.length}
      <div class="rz-page-collection__grid-inner">
        {#each collection.shown as doc (doc.id)}
          <GridItem
            config={collection.config}
            toggleSelectOf={collection.toggleSelectOf}
            isSelectMode={collection.selectMode}
            draggable={dragEnabled ? 'true' : undefined}
            {doc}
            checked={collection.selected.includes(doc.id)}
          />
        {/each}
        {#if dropHint}
          <DropHint shape="tile" />
        {/if}
      </div>
    {:else if filtersOn}
      <Empty config={collection.config} />
    {:else if dropHint}
      <!-- Folders and no files: the hint spans the width instead of standing as a lone tile. -->
      <DropHint shape="row" />
    {/if}

    <!-- A right click on the empty space around the items offers a new folder, when the page
    passes `oncreatefolder`. -->
    {#if collection.isUpload && oncreatefolder}
      <ContextMenu>
        {#snippet trigger()}
          <div class="rz-collection-grid__context-menu-trigger"></div>
        {/snippet}
        {#snippet content()}
          <ContextMenuItem onclick={oncreatefolder}>
            <FolderPlus size="14" />
            {t__('common.create_folder')}
          </ContextMenuItem>
        {/snippet}
      </ContextMenu>
    {/if}
  </div>
{:else}
  <div class="rz-page-collection__grid-empty">
    <Empty config={collection.config} />
    {#if dropHint}
      <DropHint shape="row" />
    {/if}
  </div>
{/if}

<style lang="postcss">
  .rz-page-collection__grid {
    position: relative;
    z-index: 0;
    display: flex;
    flex-direction: column;
    gap: var(--rz-size-5);
    min-height: calc(100vh - 20rem);
  }

  .rz-page-collection__grid-inner {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(--size(34), 1fr));
    gap: --size(4.5) var(--rz-size-3-5);
  }

  .rz-page-collection__grid-empty {
    display: flex;
    flex-direction: column;
    gap: var(--rz-size-5);
  }

  .rz-collection-grid__context-menu-trigger {
    position: absolute;
    inset: 0;
    z-index: -1;
  }
</style>
