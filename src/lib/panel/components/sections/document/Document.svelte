<script lang="ts">
  import { documentSegments } from '#lib/panel/util/url.js';
  import { switchLocale } from '#lib/panel/util/locale-cookie.js';
  import { beforeNavigate, goto, invalidateAll } from '$app/navigation';
  import { page } from '$app/state';
  import type { ResolvedPathname } from '$app/types';
  import { isAuthConfig } from '#lib/core/auth/util.js';
  import { PARAMS } from '#lib/core/constants.js';
  import { t__ } from '#lib/core/i18n/index.js';
  import { openSse } from '#lib/core/plugins/sse/index.js';
  import { isUploadConfig } from '#lib/core/prototype/collection/upload/util/config.js';
  import { EDIT_LOCK_TTL_MS } from '#lib/core/prototype/shared/metas/constant.js';
  import { isLockHeldByOther } from '#lib/core/prototype/shared/metas/lock.js';
  import type { GenericDoc } from '#lib/core/prototype/types.js';
  import { apiUrl } from '#lib/core/routes/util.js';
  import Focus from '#lib/panel/components/sections/focus/Focus.svelte';
  import {
    onlyFocusDiffers,
    setFocusContext
  } from '#lib/panel/components/sections/focus/focus.svelte.js';
  import * as Dialog from '#lib/panel/components/ui/dialog/index.js';
  import { useCommands } from '#lib/panel/context/commands.svelte.js';
  import { getConfigContext } from '#lib/panel/context/config.svelte.js';
  import {
    setDocumentFormContext,
    type FormSuccessData
  } from '#lib/panel/context/documentForm.svelte.js';
  import { getLocaleContext } from '#lib/panel/context/locale.svelte.js';
  import { getUserContext } from '#lib/panel/context/user.svelte.js';
  import { getVersionsContext } from '#lib/panel/context/versions.svelte.js';
  import Maximize2 from '@lucide/svelte/icons/maximize-2';
  import Save from '@lucide/svelte/icons/save';
  import { untrack } from 'svelte';
  import RenderFields from '../../fields/RenderFields.svelte';
  import Button from '../../ui/button/button.svelte';
  import AuthApiKeyDialog from './AuthAPIKeyDialog.svelte';
  import AuthFooter from './AuthFooter.svelte';
  import AutoSaveBanner from './AutoSaveBanner.svelte';
  import CurrentlyEdited from './CurrentlyEdited.svelte';
  import DocumentChildren from './DocumentChildren.svelte';
  import Header from './Header.svelte';
  import UploadHeader from './upload-header/UploadHeader.svelte';

  type Props = {
    doc: GenericDoc;
    operation: 'update' | 'create';
    class?: string;
    readOnly: boolean;
    onClose?: any;
    nestedLevel?: number;
    onNestedDocumentCreated?: any;
  };

  const {
    doc: initial,
    operation,
    readOnly,
    onClose,
    onNestedDocumentCreated,
    nestedLevel = 0,
    class: className
  }: Props = $props();

  const { getDocumentConfig } = getConfigContext();

  const user = getUserContext();
  const config = $derived(
    getDocumentConfig({
      prototype: initial._prototype,
      slug: initial._type
    })
  );

  let formElement = $state<HTMLFormElement>();
  // A leave held back by unsaved changes: what to do once the user confirms. A navigation goes
  // on to its URL; a locale switch reloads in place.
  let interceptedLeave = $state<{ proceed: () => unknown } | null>(null);
  // Set before a navigation the form starts itself — the save's redirect (beforeRedirect) and the
  // auto-save flush (beforeNavigate) — so beforeNavigate lets it through.
  let isRedirect = $state(false);
  // Dialog for unsaved changes confirmation
  const isConfirmLeaveOpen = $derived(!!interceptedLeave);
  const locale = getLocaleContext();

  // This is used to show the API key after creating a document in a collection with API key auth
  let apiKey = $state<string | null>('');

  /**
   * Intercept navigation when there are unsaved changes in the form.
   *
   * With auto-save on, what is pending is written first and the navigation goes through; the
   * dialog only appears if that write fails. A closing tab gets no chance to await anything, so
   * its pending changes go by beacon from the `pagehide` handler below instead.
   */
  beforeNavigate(async ({ cancel, from, to, willUnload }) => {
    // Back or forward between two levels of focus mode stays on this document and its form.
    if (from && to && onlyFocusDiffers(from.url, to.url)) return;

    // Leaving the document releases it, whether or not the form is dirty — the confirm dialog
    // below can still cancel the navigation, and the next beat re-claims it.
    if (!readOnly && operation === 'update') editLock('release');

    const hasCHanges = Object.keys(form.changes).length > 0;
    if (!hasCHanges) return;
    if (isRedirect) return;
    if (interceptedLeave) return;
    if (!to) return;
    if (willUnload && form.isAutoSave) return;
    cancel();

    if (form.isAutoSave) {
      const landed = await form.flushAutoSave();
      if (landed) {
        isRedirect = true;
        goto(to.url.href as ResolvedPathname);
        return;
      }
    }

    // A link that unloads the page (another origin, data-sveltekit-reload) leaves through the
    // browser: `goto` only follows the app's own routes.
    interceptedLeave = {
      proceed: () => {
        isRedirect = true;
        if (willUnload) {
          window.location.href = to.url.href;
        } else {
          goto(to.url.href as ResolvedPathname);
        }
      }
    };
  });

  function confirmLeave() {
    interceptedLeave?.proceed();
  }

  /**
   * The language switcher reloads the page in place rather than navigating, so `beforeNavigate`
   * never sees it. The same rules run from here: pending changes are auto-saved first when the
   * config auto-saves, and asked about otherwise. The panel cookie moves only once the switch
   * goes ahead.
   */
  async function switchToLocale(code: string) {
    const hasChanges = Object.keys(form.changes).length > 0;
    if (!hasChanges) return switchLocale(code);
    // The pending typing is saved while the page still names the locale on screen.
    if (form.isAutoSave && (await form.flushAutoSave())) return switchLocale(code);
    interceptedLeave = { proceed: () => switchLocale(code) };
  }

  // svelte-ignore state_referenced_locally
  const form = setDocumentFormContext({
    initial,
    config,
    readOnly,
    onNestedDocumentCreated,
    key: `${initial._type}_${nestedLevel}`,
    beforeRedirect: beforeRedirect
  });

  /** The focus mode, on the document itself: a nested create has none. */
  // svelte-ignore state_referenced_locally
  const focus = nestedLevel === 0 ? setFocusContext(form) : null;

  /**
   * Somebody else has this document open, recently enough to still mean it.
   *
   * Read off `initial`, which the reload below refreshes — `form.values` is seeded from it once
   * and then belongs to whoever is typing.
   *
   * A claim carrying no timestamp cannot be aged, and counts as expired. The same test runs
   * server-side in `isLockHeldByOther`, which is where the claim is actually refused.
   */
  const isLockedByOther = $derived(isLockHeldByOther(initial, user.attributes.id));

  /** The version history marks the row the form is on, which an auto-save moves without a load. */
  const history = getVersionsContext();
  $effect(() => {
    if (history && nestedLevel === 0) history.versionId = form.values.versionId;
  });

  /**
   * Reload when this document's lock changes hands.
   *
   * The lock and the content move together: whoever was holding it was editing, and by the time
   * they hand it back the document on screen is a version behind. Taking the claim and the fresh
   * content in one reload is what stops the next editor saving over the last one's work.
   *
   * The page keys this component on `id + versionId + locale`, so a reload that brings a new
   * version remounts the form rather than leaving stale values in it.
   *
   * `lockKey` is a string so this re-runs only when it names a different document — `config` and
   * `initial` are both new objects after every load, and depending on them would drop the
   * connection and rebuild it each time, losing whatever was sent in between.
   */
  const lockKey = $derived(`rime:${config.slug}:${initial.id}`);

  $effect(() => {
    if (operation === 'create') return;

    return openSse(lockKey, ({ event }) => {
      if (event === 'rime:lock') invalidateAll();
    });
  });

  /** Nobody saves through the overlay: `canSubmit` is what the save buttons and ctrl-s read. */
  $effect(() => {
    form.isDisabled = isLockedByOther;
  });

  /**
   * This document's lock: POST takes it (claim), DELETE gives it back (release).
   *
   * The claim names the row the form is on: an auto-save moves the form onto a new row without
   * a load, and the lock moves with it. `lockVersionId` is a string, so the claim effect below
   * re-runs when the row changes and not on every keystroke.
   */
  const lockVersionId = $derived(form.values.versionId as string | undefined);

  const lockUrl = (params: Record<string, string> = {}, versionId = lockVersionId) => {
    const base = `${apiUrl(...documentSegments(config.kebab, initial))}/lock`;
    const search = new URLSearchParams({
      ...(versionId ? { [PARAMS.VERSION_ID]: versionId } : {}),
      ...params
    }).toString();
    return search ? `${base}?${search}` : base;
  };

  /**
   * Claim or release, the row the form is on unless another is named.
   *
   * The failure is logged rather than swallowed: a lock that silently does nothing looks exactly
   * like one that works and then ages out.
   */
  async function editLock(
    intent: 'claim' | 'release',
    options: { force?: boolean; versionId?: string } = {}
  ) {
    try {
      const response = await fetch(
        lockUrl(options.force ? { force: 'true' } : {}, options.versionId ?? lockVersionId),
        { method: intent === 'claim' ? 'POST' : 'DELETE' }
      );
      if (!response.ok) console.error(`edit lock: ${intent} answered ${response.status}`);
    } catch (error) {
      console.error(`edit lock: ${intent} failed`, error);
    }
  }

  /**
   * Hold the document for as long as it is open.
   *
   * Claimed on mount and renewed at half the TTL, which leaves room for one missed beat.
   *
   * Not while the document is read-only, being created (there is no row to lock yet), or already
   * held by somebody else.
   *
   * When an auto-save or a fork moves the form onto a new row, the server has already carried the
   * claim onto it (`moveEditLock`): the renewal reads the row the form is on when it fires, and
   * this runs once per mount. The release on leaving is `beforeNavigate`'s or `pagehide`'s.
   */
  $effect(() => {
    if (readOnly || operation === 'create' || isLockedByOther) return;

    untrack(() => editLock('claim'));
    const interval = setInterval(() => editLock('claim'), EDIT_LOCK_TTL_MS / 2);
    return () => clearInterval(interval);
  });

  /**
   * Hand the document back when the tab goes away.
   *
   * `pagehide` rather than `beforeunload`, and `sendBeacon` rather than `fetch`: a close is the
   * one exit that gets no chance to await anything, and a beacon is handed to the browser to
   * deliver after the page is gone. A beacon can only POST, so the release it sends carries the
   * intent in the query rather than in the method. A release that does not make it is not a
   * failure — the claim ages out instead, just more slowly.
   */
  $effect(() => {
    if (readOnly || operation === 'create') return;

    const release = () => {
      form.beaconAutoSave();
      navigator.sendBeacon(lockUrl({ release: 'true' }));
    };

    window.addEventListener('pagehide', release);
    return () => window.removeEventListener('pagehide', release);
  });

  /** A nested document, the "Create new" sheet of a relation, is open over this one. */
  const nestedOpen = () => !!document.querySelector('form.rz-document[data-nested]');

  /**
   * ⌘S from anywhere in the document, a field included. While focus is closed on a document that
   * has lists for it, the line that opens it; not while a nested document is open over it, which
   * has no focus mode, and whose palette would open this one's under it.
   */
  useCommands(() => [
    {
      id: 'document.save',
      label: t__('common.save'),
      group: t__('common.document'),
      icon: Save,
      keys: 'mod+s',
      inField: true,
      run: submit
    },
    ...(focus && focus.path === null && focus.isTarget('')
      ? [
          {
            id: 'document.open_editor',
            label: t__('fields.open_editor'),
            group: t__('common.document'),
            icon: Maximize2,
            when: () => !nestedOpen(),
            run: () => focus.open('')
          }
        ]
      : [])
  ]);

  /**
   * Submits through the Save button, so the save reads the button's `data-fork` and `data-status`.
   */
  function submit() {
    if (!formElement) throw Error('formElement is not defined');
    if (!form.canSubmit) return;
    const saveButton = formElement.querySelector('button[data-submit]');
    if (saveButton) {
      formElement.requestSubmit(saveButton as HTMLButtonElement);
    } else {
      formElement.requestSubmit();
    }
  }

  /** Lets a held redirect go; the API key dialog calls it when it closes. */
  let releaseRedirect = () => {};

  /**
   * Runs before the form follows a save's redirect. After creating an API-key account, it holds
   * the redirect until the key dialog is closed, so the key shows once.
   */
  async function beforeRedirect(data?: FormSuccessData) {
    const isApiKeyAuth = config.type === 'collection' && config.auth?.type === 'apiKey';
    if (isApiKeyAuth) apiKey = data?.document?.apiKey || null;
    if (apiKey) await new Promise<void>((resolve) => (releaseRedirect = resolve));
    isRedirect = !!data?.redirectUrl;
    return true;
  }
</script>

<form
  class="rz-document {className}"
  data-nested={nestedLevel > 0 ? '' : undefined}
  bind:this={formElement}
  use:form.enhance
  enctype="multipart/form-data"
  method="post"
>
  <Header {form} {config} {onClose} onLocaleSwitch={switchToLocale}></Header>

  {#if isLockedByOther}
    <CurrentlyEdited
      holder={initial.currentlyEditedBy}
      takeControl={() => editLock('claim', { force: true }).then(() => window.location.reload())}
    />
  {/if}

  <div class="rz-document__fields">
    {#if config.type === 'collection' && isUploadConfig(config)}
      <UploadHeader accept={config.upload.accept} create={operation === 'create'} {form} />
    {/if}
    {#if focus && focus.path !== null}
      <Focus {form} />
    {:else}
      <RenderFields fields={config.fields} {form} />
    {/if}
    {#if config.type === 'collection' && isAuthConfig(config) && config.auth.type === 'password'}
      <AuthFooter {operation} {form} />
    {/if}
  </div>

  <!-- A pre-footer: the pages under this one, outside the form's tabs. -->
  {#if nestedLevel === 0 && operation === 'update' && config.type === 'collection' && config.nested && form.values.id}
    <DocumentChildren {config} id={String(form.values.id)} />
  {/if}

  <!-- Quiet lines at the bottom: created, updated, the id. -->
  {#if form.values.id}
    <div class="rz-document__infos">
      {#if form.values.createdAt}
        <p class="rz-document__metas">
          {t__('common.created_on', locale.dateFormat(form.values.createdAt))}
          {#if form.values.createdBy?.name}{t__('common.by_user', form.values.createdBy.name)}{/if}
        </p>
      {/if}
      {#if form.values.updatedAt}
        <p class="rz-document__metas">
          {t__('common.updated_on', locale.dateFormat(form.values.updatedAt))}
          {#if form.values.updatedBy?.name}{t__('common.by_user', form.values.updatedBy.name)}{/if}
        </p>
      {/if}
      <p class="rz-document__metas">{t__('common.id')} {form.values.id}</p>
    </div>
  {/if}

  <!-- Last in the flow, so its sticky bottom holds it at the viewport's edge until the end. -->
  {#if nestedLevel === 0 && operation === 'update' && page.data.autoSaves}
    <AutoSaveBanner autoSaves={page.data.autoSaves} {form} />
  {/if}

  <!-- This shows the create API Key after creation, for apiKey auth type collection -->
  {#if apiKey}
    <AuthApiKeyDialog bind:apiKey onClose={() => releaseRedirect()} />
  {/if}

  <Dialog.Root
    open={isConfirmLeaveOpen}
    onOpenChange={(open) => {
      if (!open) {
        interceptedLeave = null;
      }
    }}
  >
    <Dialog.Content>
      <Dialog.Header>
        {t__('common.leave_confirm_title')}
      </Dialog.Header>
      <p>{t__('common.leave_confirm_text')}</p>
      <Dialog.Footer>
        <Button onclick={confirmLeave} kbd="enter">
          {t__('common.confirm')}
        </Button>
        <Button onclick={() => (interceptedLeave = null)} variant="secondary" kbd="escape">
          {t__('common.cancel')}
        </Button>
      </Dialog.Footer>
    </Dialog.Content>
  </Dialog.Root>
</form>

<style type="postcss">
  /* The document: its heading lined up with its fields. */
  .rz-document {
    container: rz-document / inline-size;
    position: relative;
    display: flex;
    flex-direction: column;
  }

  /* A page of its own is at least the window's height, so the metas sit at its bottom. */
  .rz-document:not([data-nested]) {
    min-height: 100svh;
  }

  /* The full width inside the page's gutter, where the dashboard and the collection list start. */
  .rz-document__fields,
  .rz-document__infos {
    padding-inline: var(--rz-page-gutter);
  }

  .rz-document__fields {
    display: grid;
    gap: var(--rz-size-6);
    align-content: flex-start;
    margin-left: calc(-1 * var(--rz-fields-padding));
    margin-right: calc(-1 * var(--rz-fields-padding));
    padding-block: var(--rz-size-6) var(--rz-size-24);
  }

  .rz-document__infos {
    display: grid;
    gap: var(--rz-size-1);
    margin-top: auto;
    border-top: 1px solid var(--rz-border);
    padding-block: var(--rz-size-5) var(--rz-size-6);
  }

  .rz-document__metas {
    color: var(--rz-fg-subtle);
    font-size: var(--rz-text-xs);
    font-variant-numeric: tabular-nums;
  }
</style>
