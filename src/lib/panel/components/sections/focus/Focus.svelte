<script lang="ts">
  import { t__ } from '#lib/core/i18n/index.js';
  import CommandButton from '#lib/panel/components/sections/commands/CommandButton.svelte';
  import ButtonSave from '#lib/panel/components/sections/document/ButtonSave.svelte';
  import { Button } from '#lib/panel/components/ui/button/index.js';
  import * as Dialog from '#lib/panel/components/ui/dialog/index.js';
  import * as Sheet from '#lib/panel/components/ui/sheet/index.js';
  import * as Tabs from '#lib/panel/components/ui/tabs/index.js';
  import { useCommands } from '#lib/panel/context/commands.svelte.js';
  import type { DocumentFormContext } from '#lib/panel/context/documentForm.svelte.js';
  import { getLocaleContext } from '#lib/panel/context/locale.svelte.js';
  import { getNavContext } from '#lib/panel/context/nav.svelte.js';
  import { titleOrUntitled } from '#lib/panel/util/title.js';
  import { populate } from '#lib/fields/relation/populate.js';
  import { capitalize } from '#lib/util/string.js';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import PanelRight from '@lucide/svelte/icons/panel-right';
  import ToyBrick from '@lucide/svelte/icons/toy-brick';
  import X from '@lucide/svelte/icons/x';
  import { tick, untrack } from 'svelte';
  import { toast } from 'svelte-sonner';
  import BlockPicker from '#lib/fields/blocks/component/picker/BlockPicker.svelte';
  import { getFocusContext, type SidebarTab } from './focus.svelte.js';
  import Layers from './Layers.svelte';
  import Palette from './Palette.svelte';
  import Inspector from './Inspector.svelte';
  import Stage from './Stage.svelte';
  import { holdsBlocks } from './tree.js';

  const { form }: { form: DocumentFormContext } = $props();

  const focus = getFocusContext()!;
  const locale = getLocaleContext();
  /** The overlay starts where the navigation ends, folded or not. */
  const nav = getNavContext();

  /**
   * The list on screen: the open one, or the one the narrowed block sits in. On the document's
   * stage it is `''`, on a narrowed group the group's path: neither names a list, and `builder`
   * is then undefined.
   */
  const stageList = $derived(
    focus.narrowed?.kind === 'block' ? focus.narrowed.list : (focus.path ?? '')
  );
  const builder = $derived(stageList ? form.blocks.builder(stageList) : undefined);
  /** The stage is the document's: its title is the last crumb, and no count follows it. */
  const onDocument = $derived(focus.path === '');
  /** The types of the list the next insert goes to. */
  const addable = $derived.by(() => {
    const list = focus.insertList();
    return list ? (form.blocks.builder(list)?.get.blocks ?? []) : [];
  });
  const crumbs = $derived(focus.breadcrumb());
  /** The blocks of the lists on stage: the open list's, or those the narrowed node holds. */
  const count = $derived(
    focus.stage.reduce(
      (sum, slot) => sum + (slot.kind === 'list' ? form.blocks.list(slot.path).length : 0),
      0
    )
  );
  const countLabel = $derived(
    count === 1 ? t__('fields.blocks_count', '1') : t__('fields.blocks_count|m|p', String(count))
  );
  /**
   * The header counts the blocks of a stage that holds a list: not the document's, nor a narrowed
   * block or group that holds none.
   */
  const counted = $derived(!onDocument && focus.stage.some((slot) => slot.kind === 'list'));

  let confirmRemove = $state(false);

  /**
   * Under 52rem the panel leaves its column for a sheet, behind a button in the header. The
   * width is the overlay's own, which starts after the nav; the stylesheet's container query
   * reads the same one.
   */
  let width = $state(0);
  const narrow = $derived(width > 0 && width < 52 * remPx());
  let panelOpen = $state(false);

  /** The root font size in pixels: the breakpoint is in rem. */
  function remPx() {
    return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  }

  // The selection changed. With nothing selected, an Inspector tab turns to Add, or to Layers when
  // nothing can be added: a locked form, or a stage that holds no list. A pick from the Layers tab
  // closes the sheet, so the block shows.
  $effect(() => {
    const picked = !focus.rootSelected;
    untrack(() => {
      if (focus.tab === 'inspector' && !picked) {
        focus.tab = focus.canAdd ? 'add' : 'layers';
      }
      if (focus.tab === 'layers') panelOpen = false;
    });
  });

  // Arriving on a stage whose lists are empty: the types to add. A card that opened focus on its
  // group keeps the group's fields in the panel.
  $effect(() => {
    const opened = focus.path;
    untrack(() => {
      const picked = !focus.rootSelected && !focus.narrowed;
      if (opened !== null && focus.canAdd && !count && !picked) focus.tab = 'add';
    });
  });

  // Nothing to add, the Blocks tab is gone: the panel rests on Layers.
  $effect(() => {
    if (focus.tab === 'add' && !focus.canAdd) focus.tab = 'layers';
  });

  // Asked to show a block's fields: the sheet opens on them.
  $effect(() => {
    if (!focus.inspected) return;
    untrack(() => {
      if (narrow) panelOpen = true;
    });
  });

  /** The stage's own scrolling box, around the nodes it draws. */
  let stageBox = $state<HTMLElement>();
  /** The path of the first selected node: the one the stage keeps in view. */
  const firstSelected = $derived(focus.selection[0]);

  // The first selected node comes into view once the DOM draws it, when no part of it is in the
  // stage's box: the stage scrolls the least it can. One opened from its card, picked in the
  // layers, reached with ⌘K or the arrows, added or moved. A node a click selects is in view, at
  // least in part: the stage stays still under the pointer. A new stage, narrowed to the same
  // node, asks again.
  $effect(() => {
    const target = firstSelected;
    if (focus.path === null || !target) return;
    tick().then(() => {
      const node = stageBox?.querySelector(`[data-path="${CSS.escape(target)}"]`);
      if (!node || !stageBox) return;
      const box = stageBox.getBoundingClientRect();
      const rect = node.getBoundingClientRect();
      const seen =
        rect.bottom > box.top &&
        rect.top < box.bottom &&
        rect.right > box.left &&
        rect.left < box.right;
      if (!seen) node.scrollIntoView({ block: 'nearest' });
    });
  });

  // A focus session starts with fresh relations in the renders. It runs on the server too,
  // where the cache is empty.
  populate.clear();

  // The overlay owns the viewport while it is up; the document under it stays where it was.
  $effect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  });

  /** A dialog is open: the arrow, copy and delete keys are its own then. */
  const dialogOpen = () => !!document.querySelector('[role="dialog"][data-state="open"]');

  /**
   * Removes the selection, after asking when one of the selected blocks holds blocks, in any of
   * its lists. A group is not removed, and does not ask.
   */
  function requestRemove() {
    if (!focus.selection.length || focus.locked) return;
    const holding = focus.selection.some((nodePath) => {
      const node = focus.nodeAt(nodePath);
      return node?.kind === 'block' && holdsBlocks(node.fields, node.value);
    });
    if (holding) {
      confirmRemove = true;
    } else {
      focus.removeSelection();
    }
  }

  /** Escape goes back one step: the selection, then one level up. The sheet closes itself. */
  function back() {
    if (!focus.rootSelected) {
      focus.selectRoot();
    } else {
      focus.up();
    }
  }

  /** Pastes after the selection, and warns when nothing was copied or the list refuses its type. */
  async function paste() {
    const id = await focus.pasteAfterSelection();
    if (!id) toast.warning(t__('fields.paste_refused'));
  }

  const ADD = t__('fields.add');
  const BLOCK = t__('fields.block');
  const GO_TO = t__('fields.go_to');

  /**
   * What focus mode offers: the types of the list the next insert goes to, what a selected block
   * can do, the paste wherever an insert can go, every row to go to, and the keys that move
   * around. A dialog open keeps the keys.
   */
  useCommands(() => {
    if (focus.path === null) return [];
    const types = addable;
    const node = focus.currentNode;
    const editing = !focus.locked;
    /** No dialog open: the keys below act. */
    const free = () => !dialogOpen();
    return [
      ...(editing
        ? types.map((builder) => ({
            id: `blocks.add.${builder.name}`,
            label: builder.block.label || capitalize(builder.name),
            group: ADD,
            icon: builder.block.icon ?? ToyBrick,
            run: () => focus.insertType(builder.name)
          }))
        : []),
      ...(editing && focus.movable
        ? [
            {
              id: 'blocks.duplicate',
              label: t__('common.duplicate'),
              group: BLOCK,
              keys: 'mod+d',
              when: free,
              run: focus.duplicateSelection
            },
            {
              id: 'blocks.move_up',
              label: t__('fields.move_up'),
              group: BLOCK,
              keys: 'alt+arrowup',
              when: free,
              run: () => focus.moveSelection(-1)
            },
            {
              id: 'blocks.move_down',
              label: t__('fields.move_down'),
              group: BLOCK,
              keys: 'alt+arrowdown',
              when: free,
              run: () => focus.moveSelection(1)
            },
            ...focus.moveTargets().map((target) => ({
              id: `blocks.move_into.${target.list}`,
              label: t__('fields.move_into', target.label),
              group: BLOCK,
              run: () => focus.moveSelectionInto(target.list)
            })),
            {
              id: 'blocks.copy',
              label: t__('fields.copy_block'),
              group: BLOCK,
              keys: 'mod+c',
              when: free,
              run: focus.copySelection
            }
          ]
        : []),
      // Wherever an insert can go: after a selected block, or in the list a group or the stage
      // adds to.
      ...(focus.canAdd
        ? [
            {
              id: 'blocks.paste',
              label: t__('fields.paste_after'),
              group: BLOCK,
              keys: 'mod+v',
              when: free,
              run: paste
            }
          ]
        : []),
      ...(editing && focus.movable
        ? [
            {
              id: 'blocks.remove',
              label: t__('common.delete'),
              group: BLOCK,
              keys: 'backspace',
              when: free,
              run: requestRemove
            },
            {
              id: 'blocks.remove.delete',
              label: t__('common.delete'),
              keys: 'delete',
              hidden: true,
              when: free,
              run: requestRemove
            }
          ]
        : []),
      {
        id: 'blocks.collapse_all',
        label: t__('fields.collapse_all'),
        group: BLOCK,
        run: focus.collapseAll
      },
      {
        id: 'blocks.expand_all',
        label: t__('fields.expand_all'),
        group: BLOCK,
        run: focus.expandAll
      },
      ...focus.allNodes().map((candidate) => ({
        id: `blocks.go_to.${candidate.path}`,
        label: candidate.title,
        group: GO_TO,
        icon: candidate.icon ?? ToyBrick,
        run: () => focus.select(candidate.path)
      })),
      // Keys only
      {
        id: 'blocks.next',
        label: '',
        keys: 'arrowdown',
        hidden: true,
        when: free,
        run: () => focus.selectRelative(1)
      },
      {
        id: 'blocks.next.extend',
        label: '',
        keys: 'shift+arrowdown',
        hidden: true,
        when: free,
        run: () => focus.selectRelative(1, true)
      },
      {
        id: 'blocks.previous',
        label: '',
        keys: 'arrowup',
        hidden: true,
        when: free,
        run: () => focus.selectRelative(-1)
      },
      {
        id: 'blocks.previous.extend',
        label: '',
        keys: 'shift+arrowup',
        hidden: true,
        when: free,
        run: () => focus.selectRelative(-1, true)
      },
      {
        id: 'blocks.expand',
        label: '',
        keys: 'arrowright',
        hidden: true,
        when: () => free() && !!node,
        run: () => node && focus.setCollapsed(node, false)
      },
      {
        id: 'blocks.collapse',
        label: '',
        keys: 'arrowleft',
        hidden: true,
        when: () => free() && !!node,
        run: () => node && focus.setCollapsed(node, true)
      },
      {
        id: 'blocks.add_palette',
        label: '',
        keys: '/',
        hidden: true,
        when: () => free() && focus.canAdd,
        run: () => focus.pick()
      },
      {
        id: 'blocks.back',
        label: '',
        keys: 'escape',
        hidden: true,
        when: free,
        run: back
      }
    ];
  });
</script>

<div
  class="rz-focus"
  data-focus={focus.path}
  style:left={nav?.width ?? '0'}
  bind:clientWidth={width}
>
  <header class="rz-focus__header">
    <nav class="rz-focus__crumbs" aria-label="breadcrumb">
      <!--
        The document's title: the current crumb on its stage, else the way to it. A document with
        no list on its stage has none to open: its title closes focus.
      -->
      {#if onDocument}
        <span class="rz-focus__crumb rz-focus__crumb--current">
          {titleOrUntitled(form.title)}
        </span>
      {:else}
        <button
          type="button"
          class="rz-focus__crumb"
          onclick={() => (focus.isTarget('') ? focus.open('') : focus.close())}
        >
          {titleOrUntitled(form.title)}
        </button>
      {/if}
      {#each crumbs as crumb, index (crumb.target + (crumb.selected ?? ''))}
        <span class="rz-focus__crumb-separator" aria-hidden="true">
          <ChevronRight size={12} />
        </span>
        {#if index === crumbs.length - 1}
          <span class="rz-focus__crumb rz-focus__crumb--current">
            {crumb.label}
            {#if builder?.get.localized}
              <sup>{locale.code}</sup>
            {/if}
          </span>
        {:else}
          <button
            type="button"
            class="rz-focus__crumb"
            onclick={() => focus.open(crumb.target, crumb.selected)}
          >
            {crumb.label}
          </button>
        {/if}
      {/each}
      {#if counted}
        <span class="rz-focus__count">{countLabel}</span>
      {/if}
    </nav>

    <div class="rz-focus__header-actions">
      {#if narrow}
        <Button
          class="rz-focus__panel-toggle"
          variant="ghost"
          size="icon-sm"
          icon={PanelRight}
          aria-label={t__('fields.layers')}
          onclick={() => (panelOpen = true)}
        />
      {/if}
      <CommandButton />
      <ButtonSave {form} size="sm" />
      <Button
        variant="ghost"
        size="icon-sm"
        icon={X}
        title={t__('common.close')}
        aria-label={t__('common.close')}
        onclick={() => focus.close()}
      />
    </div>
  </header>

  <!-- One panel, three tabs: the tree of blocks, the selected block's fields, the types to add. -->
  {#snippet panel()}
    <Tabs.Root
      value={focus.tab}
      onValueChange={(value) => (focus.tab = value as SidebarTab)}
      class="rz-focus__panel-tabs"
    >
      <Tabs.List class="rz-focus__panel-list">
        <Tabs.Trigger value="layers" data-label={t__('fields.layers')}>
          {t__('fields.layers')}
        </Tabs.Trigger>
        <Tabs.Trigger value="inspector" data-label={t__('fields.inspector')}>
          {t__('fields.inspector')}
        </Tabs.Trigger>
        {#if focus.canAdd}
          <Tabs.Trigger value="add" data-label={t__('fields.blocks')}>
            {t__('fields.blocks')}
          </Tabs.Trigger>
        {/if}
      </Tabs.List>
      <Tabs.Content value="layers" class="rz-focus__panel-content">
        <div class="rz-focus__panel-pad rz-focus__panel-pad--layers">
          <Layers {form} />
        </div>
      </Tabs.Content>
      <Tabs.Content value="inspector" class="rz-focus__panel-content">
        {#if !focus.rootSelected}
          <Inspector {form} />
        {:else}
          <p class="rz-focus__panel-hint">{t__('fields.pick_a_block')}</p>
        {/if}
      </Tabs.Content>
      {#if focus.canAdd}
        <Tabs.Content value="add" class="rz-focus__panel-content">
          <div class="rz-focus__panel-pad"><Palette {form} /></div>
        </Tabs.Content>
      {/if}
    </Tabs.Root>
  {/snippet}

  <div class="rz-focus__body">
    <!--
      The stage: the document's lists, the open list, or the narrowed block alone with what it
      holds. A click beside the blocks selects the root; the blocks and their lists stop their own
      clicks.
    -->
    <section
      class="rz-focus__renders"
      role="presentation"
      onclick={focus.selectRoot}
      bind:this={stageBox}
    >
      {#key focus.path}
        <Stage {form} onRemove={requestRemove} />
      {/key}
    </section>

    {#if narrow}
      <Sheet.Root bind:open={panelOpen}>
        <Sheet.Content showCloseButton={false} side="right" size="sm" class="rz-focus__panel-sheet">
          {@render panel()}
        </Sheet.Content>
      </Sheet.Root>
    {:else}
      <aside class="rz-focus__panel">{@render panel()}</aside>
    {/if}
  </div>

  <BlockPicker
    bind:open={() => focus.picking, (open) => (focus.picking = open)}
    types={focus.pickTypes()}
    onpick={(block) => focus.insertPicked(block.name)}
  />

  <Dialog.Root bind:open={confirmRemove}>
    <Dialog.Content>
      <Dialog.Header>{t__('fields.remove_with_children_title')}</Dialog.Header>
      <p>{t__('fields.remove_with_children_text')}</p>
      <Dialog.Footer>
        <Button
          onclick={() => {
            confirmRemove = false;
            focus.removeSelection();
          }}
          kbd="enter"
        >
          {t__('common.confirm')}
        </Button>
        <Button onclick={() => (confirmRemove = false)} variant="secondary" kbd="escape">
          {t__('common.cancel')}
        </Button>
      </Dialog.Footer>
    </Dialog.Content>
  </Dialog.Root>
</div>

<style lang="postcss">
  @import '../../../style/mixins/index.css';

  /* The viewport beside the navigation, over the page and its sticky header; each column scrolls
     on its own. */
  .rz-focus {
    --rz-fields-padding: var(--rz-size-6);
    container: rz-focus / inline-size;
    position: fixed;
    inset: 0;
    z-index: 200;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    background-color: var(--rz-bg-page);
  }

  .rz-focus__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--rz-size-4);
    height: var(--rz-size-12);
    padding-inline: var(--rz-size-5) var(--rz-size-2-5);
    border-bottom: 1px solid var(--rz-border);
  }

  .rz-focus__crumbs {
    display: flex;
    align-items: center;
    gap: var(--rz-size-1-5);
    min-width: 0;
    font-size: var(--rz-text-sm);
  }

  .rz-focus__crumb {
    white-space: nowrap;
    color: var(--rz-fg-subtle);
    &:is(button):hover {
      color: var(--rz-fg);
    }
    &.rz-focus__crumb:first-child {
      max-width: 200px;
      @mixin line-clamp 1;
    }
  }

  .rz-focus__crumb--current {
    @mixin font-medium;
    color: var(--rz-fg);
    sup {
      font-size: var(--rz-text-2xs);
      text-transform: uppercase;
    }
  }

  .rz-focus__crumb-separator {
    display: flex;
    flex-shrink: 0;
    color: var(--rz-fg-subtle);
  }

  .rz-focus__count {
    margin-left: var(--rz-size-1);
    font-size: var(--rz-text-xs);
    color: var(--rz-fg-subtle);
    white-space: nowrap;
  }

  /* The ghost icon buttons, the panel's and the close one, are quiet until hovered. */
  .rz-focus__header-actions {
    --rz-button-ghost-fg: var(--rz-fg-muted);
    display: flex;
    align-items: center;
    gap: var(--rz-size-2);
    flex-shrink: 0;
    :global(.rz-button--ghost:hover) {
      color: var(--rz-fg);
    }
  }

  /*
   * The stage, a canvas with the blocks centred on it as wide as the document's column at most,
   * and the panel on the right.
   *
   *   --rz-focus-side: the panel, growing with the room, where a block's fields want some
   *   --rz-document-width: the blocks' column, 60rem
   */
  .rz-focus__body {
    --rz-focus-side: clamp(26rem, 32cqi, 40rem);
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--rz-focus-side);
    min-height: 0;
  }

  /* A list, a group, and an add, in the blocks' column. */
  .rz-focus__renders > :global(.rz-renders),
  .rz-focus__renders > :global(.rz-renders__item),
  .rz-focus__renders > :global(.rz-stage-add) {
    max-width: var(--rz-document-width, 60rem);
    margin-inline: auto;
  }

  /* Under the blocks, one gap further down. */
  .rz-focus__renders > :global(.rz-stage-add) {
    margin-top: var(--rz-size-3);
  }

  .rz-focus__panel,
  .rz-focus__renders {
    min-width: 0;
    min-height: 0;
    overflow: auto;
  }

  .rz-focus__panel {
    background-color: var(--rz-bg-page);
    border-left: 1px solid var(--rz-border);
  }

  .rz-focus__renders {
    background-color: var(--rz-bg-well);
  }

  /*
   * Room around the blocks for the selected one's bar above, and below the last one so it does
   * not sit on the window's edge.
   */
  .rz-focus__renders {
    padding: var(--rz-size-14) var(--rz-size-8) var(--rz-size-32);
  }

  /*
   * The tabs on the panel's top edge, the content scrolling under them. In a column or a sheet,
   * outside the overlay, so it sets the padding its fields read.
   */
  :global(.rz-focus__panel-tabs.rz-tabs[data-tabs-root]) {
    /* Room on the left for a rich text's drag handle, which sits outside its field. */
    --rz-fields-padding: var(--rz-size-10);
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    height: 100%;
    margin: 0;
  }

  /* A track across the panel, its tabs sharing the width. */
  :global(.rz-focus__panel-list.rz-tabs-list) {
    display: flex;
    width: auto;
    margin: var(--rz-size-2-5) var(--rz-size-3);
  }
  :global(.rz-focus__panel-list .rz-tabs-trigger) {
    flex: 1;
  }

  /* A hairline between the tabs and what they show. */
  :global(.rz-focus__panel-content.rz-tabs-content) {
    min-height: 0;
    margin: 0;
    overflow: auto;
    border-top: 1px solid var(--rz-border);
  }

  .rz-focus__panel-pad {
    padding: var(--rz-size-3);
  }

  .rz-focus__panel-pad--layers {
    padding: var(--rz-size-1-5);
  }

  .rz-focus__panel-hint {
    padding: var(--rz-size-8) var(--rz-size-4);
    text-align: center;
    font-size: var(--rz-text-sm);
    color: var(--rz-fg-subtle);
  }

  :global(.rz-focus__panel-sheet) {
    overflow: hidden;
  }

  /* Narrow: the stage alone, the panel in a sheet from the right, behind the header's button. */
  @container rz-focus (max-width: 52rem) {
    .rz-focus__body {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
