<script lang="ts">
  import { goto } from '$app/navigation';
  import type { BuiltConfigClient } from '#lib/core/config/types.js';
  import { t__ } from '#lib/core/i18n/index.js';
  import { updateURI } from '#lib/live/context.svelte.js';
  import { API_PREFIX } from '#lib/core/routes/constants.js';
  import { panelPath } from '#lib/core/routes/util.js';
  import LiveEditPanel from '#lib/panel/components/sections/live/LiveEditPanel.svelte';
  import Commands from '#lib/panel/components/sections/commands/Commands.svelte';
  import LiveFloatingUI from '#lib/panel/components/sections/live/LiveFloatingUI.svelte';
  import LivePreviewControls from '#lib/panel/components/sections/live/LivePreviewControls.svelte';
  import { Pane, PaneGroup, PaneResizer } from '#lib/panel/components/ui/pane/index.js';
  import { Toaster } from '#lib/panel/components/ui/sonner/index.js';
  import SpinLoader from '#lib/panel/components/ui/spin-loader/SpinLoader.svelte';
  import { setAPIProxyContext } from '#lib/panel/context/api-proxy.svelte.js';
  import { setConfigContext } from '#lib/panel/context/config.svelte.js';
  import type { DocumentFormContext } from '#lib/panel/context/documentForm.svelte.js';
  import { setLivePanelContext, type ActivePanel } from '#lib/panel/context/livePanel.svelte.js';
  import { setLocaleContext } from '#lib/panel/context/locale.svelte.js';
  import { setTitleContext } from '#lib/panel/context/title.js';
  import { setUserContext } from '#lib/panel/context/user.svelte.js';
  import type { GenericDoc, User } from '#lib/types.js';
  import { trycatchFetch } from '#lib/util/function.js';
  import { snapshot } from '#lib/util/state.js';
  import { withLocale } from '#lib/panel/util/url.js';
  import { toKebabCase } from '#lib/util/string.js';
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';
  import { fade } from 'svelte/transition';

  type Data = {
    doc: GenericDoc;
    user: User;
    src: string;
    slug: string;
    locale: string | undefined;
  };

  type Props = { data: Data; config: BuiltConfigClient };
  const { data, config }: Props = $props();

  // svelte-ignore state_referenced_locally
  setConfigContext(config);
  // svelte-ignore state_referenced_locally
  setUserContext(data.user);
  // svelte-ignore state_referenced_locally
  const locale = setLocaleContext(data.locale);
  setAPIProxyContext(() => locale.code);
  setTitleContext('');

  // One entry per unique `update` key — never removed once added
  let panelContexts = $state<Record<string, { doc: any }>>({});
  // One form per `update` key, handed over by LiveEditPanel's `onFormReady`.
  let panelForms = $state<Record<string, DocumentFormContext>>({});
  // Stack-based navigation: last entry is the active panel, Escape pops one level
  let panelStack = $state<ActivePanel[]>([]);
  // The active panel is the last entry in the stack, or null if the stack is empty
  const activePanel = $derived(panelStack.at(-1) ?? null);
  // The root document panel: the whole-document panel of the document the live page is for
  let rootDocumentPanel = $state<ActivePanel>();
  // The API path of the document the live page was opened for: `/pages/p1`, `/infos`
  const rootPath = $derived(updateURI(data.doc).split('?')[0]);

  /**
   * The page and the document on screen. A navigation in the page, or the back button, brings
   * another: a new iframe, so its first load adds no history entry, and the panels, their
   * documents and their forms start over. The device and the zoom stay.
   */
  const session = $derived(`${data.src} ${updateURI(data.doc)}`);
  // svelte-ignore state_referenced_locally
  let shownSession = session;
  $effect.pre(() => {
    if (session === shownSession) return;
    shownSession = session;
    panelContexts = {};
    panelForms = {};
    panelStack = [];
    rootDocumentPanel = undefined;
    // The new iframe answers the handshake afresh, even on the same page
    iframeSrc = '';
  });

  let paneLeft: ReturnType<typeof Pane>;
  // An update key is an API path without `/api`: `/blog-posts/123?locale=fr`, `/infos`
  const VALID_UPDATE = /^\/[a-z][a-z0-9-]*(?:\/[a-zA-Z0-9_-]+)?(?:\?[a-zA-Z0-9_=&%.-]*)?$/;
  // A new one for each page: see `session`
  let iframe = $state<HTMLIFrameElement>();
  let iframeSrc = $state('');

  // Normalize URLs by removing trailing slashes
  function normalizeUrl(url: string): string {
    if (!url) return '';
    return url.endsWith('/') ? url.slice(0, -1) : url;
  }

  // Compare URLs regardless of trailing slash
  let sync = $derived(normalizeUrl(iframeSrc) === normalizeUrl(data.src));

  // Sends one field's change to the page in the iframe: `{ update, path, value }`.
  function makePanelOnDataChange(update: string) {
    return ({ path, value }: { path: string; value: any }) => {
      if (!iframe?.contentWindow) return;
      // With no target origin, a message reaches a page of the panel's own origin only: live edit
      // needs the site on the panel's origin.
      iframe.contentWindow.postMessage(snapshot({ update, path, value }));
    };
  }

  // Send a snapshot of the current state to the iframe after a successful save
  function makeAfterSuccess(update: string) {
    return (savedDoc: any) => {
      // Update the cached doc so future re-activations seed the correct base
      if (panelContexts[update]) panelContexts[update] = { doc: savedDoc };
      // Re-seed the iframe with server-confirmed data
      if (iframe?.contentWindow) {
        iframe.contentWindow.postMessage(snapshot({ update, path: '', value: savedDoc }));
      }
    };
  }

  const iframeOrigin = $derived.by(() => {
    try {
      return new URL(data.src).origin;
    } catch {
      return null;
    }
  });

  /**
   * Opens the panel `key`. A click puts it on top of the stack; a panel opened as its LiveEdit
   * mounts goes under the others, except the root's, which goes on top. On its first opening, the
   * document is read and the page is seeded with it.
   */
  async function activatePanel(key: string, update: string, fieldPath: string, mount = false) {
    if (!VALID_UPDATE.test(update)) {
      return console.warn(
        `Invalid update key: ${update} (expected an API path such as /blog-posts/123)`
      );
    }

    const panel = { key, update, fieldPath };
    const isRoot = fieldPath === '' && update.split('?')[0] === rootPath;
    if (isRoot && !rootDocumentPanel) rootDocumentPanel = panel;
    const others = panelStack.filter((item) => item.key !== key);
    panelStack = mount && !isRoot ? [panel, ...others] : [...others, panel];

    if (!panelContexts[update]) {
      // The key's own locale stays
      const res = await fetch(withLocale(`${API_PREFIX}${update}`, locale.code));
      if (!res.ok) {
        // A panel with nothing to show leaves the stack
        panelStack = panelStack.filter((item) => item.key !== key);
        toast.error(t__('common.generic_error'));
        return;
      }
      panelContexts[update] = { doc: (await res.json()).doc };

      // Seed liveStore only on FIRST activation — never overwrite live edits on re-click
      if (iframe?.contentWindow) {
        iframe.contentWindow.postMessage(
          snapshot({ update, path: '', value: panelContexts[update].doc })
        );
      }
    }
  }

  /** The page's messages: its handshake answer, a navigation, a panel to open or to close. */
  const onIframeMessage = async (e: MessageEvent) => {
    // Only accept messages from the expected iframe origin
    if (!iframeOrigin || e.origin !== iframeOrigin) return;

    // The page answered the handshake with its URL: in sync once it is the one asked for
    if (e.data.handshake) {
      iframeSrc = e.data.handshake;
    }

    // Handle navigation request from iframe
    if (e.data.location) {
      goto(e.data.location);
    }

    // Handle custom panel activation
    if (e.data.activatePanel) {
      const { key, update, fieldPath, mount } = e.data.activatePanel;
      activatePanel(key, update, fieldPath, mount === true);
    }

    if (e.data.deactivatePanel) {
      // Pop the top level — Escape returns to the previous panel in the stack
      const { key } = e.data.deactivatePanel;
      if (panelStack.at(-1)?.key === key) {
        panelStack = panelStack.slice(0, -1);
      }
    }
  };

  onMount(() => {
    window.addEventListener('message', onIframeMessage);
    return () => window.removeEventListener('message', onIframeMessage);
  });

  let reachable = $state(false);

  // Whether the preview's URL answers: the handshake waits for it
  $effect(() => {
    trycatchFetch(data.src, { method: 'HEAD' }).then(([error, response]) => {
      reachable = !error && !!response?.ok;
      if (!reachable) console.error(`Error loading iframe, check your routes for ${data.src}`);
    });
  });

  // Asks the preview for its URL at once, then every 300 ms, until it answers with the one shown
  $effect(() => {
    if (!reachable || sync) return;
    const ask = () => iframe?.contentWindow?.postMessage({ handshake: true });
    ask();
    const timer = setInterval(ask, 300);
    return () => clearInterval(timer);
  });

  $effect(() => {
    if (!paneLeft) return;
    if (activePanel) {
      paneLeft.expand();
    } else {
      paneLeft.collapse();
    }
  });

  // Notify the iframe whenever the active panel changes so LivePanel knows its state
  $effect(() => {
    if (!iframe?.contentWindow) return;
    iframe.contentWindow.postMessage({ activePanel: activePanel?.key ?? null });
  });

  let currentDevice = $state<'mobile' | 'desktop'>('mobile');

  // The desktop page is never narrower than this: a smaller pane shows it scaled down
  const DESKTOP_WIDTH = 1440;
  const DESKTOP_RATIO = 16 / 10;

  // The room the preview has in its pane, inside the stage's padding, where the frame's shadow shows
  let stageRect = $state<DOMRectReadOnly>();
  const stageWidth = $derived(stageRect?.width ?? 0);
  const stageHeight = $derived(stageRect?.height ?? 0);
  // On, the desktop preview is scaled down to the pane; off, it is shown at 100% and the pane scrolls
  let fit = $state(true);

  // The widest 16/10 frame the pane holds
  const fitWidth = $derived(Math.min(stageWidth, stageHeight * DESKTOP_RATIO));

  // The page's own width and ratio, and the scale it is shown at
  const frame = $derived.by(() => {
    if (currentDevice === 'mobile') {
      return { width: 320, ratio: 2 / 3.3, scale: 1.25 };
    }
    const width = Math.max(DESKTOP_WIDTH, fitWidth);
    return { width, ratio: DESKTOP_RATIO, scale: fit ? fitWidth / width : 1 };
  });

  // Expose active panel state to all child components (LiveEditPanel etc.)
  setLivePanelContext({
    get activePanel() {
      return activePanel;
    }
  });

  function closeActivePanel() {
    if (activePanel) {
      panelStack = panelStack.slice(0, -1);
    } else {
      backToDocumentPanel();
    }
  }

  // A collection document goes back to its page, an area to the area page.
  function backToDocumentPanel() {
    const kebab = toKebabCase(data.slug);
    const isCollection = data.doc._prototype === 'collection';
    return goto(isCollection ? panelPath(kebab, data.doc.id) : panelPath(kebab));
  }

  function toggleRootPanel() {
    if (rootDocumentPanel) {
      if (activePanel?.key === rootDocumentPanel.key) {
        closeActivePanel();
      } else {
        activatePanel(rootDocumentPanel.key, rootDocumentPanel.update, rootDocumentPanel.fieldPath);
      }
    }
  }
</script>

<Commands>
  <div class="rz-live-container">
    {#if !sync}
      <div out:fade={{ duration: 150 }} class="rz-live-container__overlay">
        <div><SpinLoader /> {t__('common.live_in_sync')}</div>
      </div>
    {/if}

    <Toaster />

    <LiveFloatingUI
      url={data.src}
      forms={panelForms}
      onClose={closeActivePanel}
      {activePanel}
      toggleRootPanel={rootDocumentPanel ? toggleRootPanel : null}
    />

    <PaneGroup direction="horizontal">
      <Pane bind:this={paneLeft} collapsedSize={0} collapsible={true} defaultSize={30}>
        {#if activePanel && panelContexts[activePanel.update]}
          {#key activePanel.update}
            <LiveEditPanel
              doc={panelContexts[activePanel.update].doc}
              onDataChange={makePanelOnDataChange(activePanel.update)}
              afterSuccess={makeAfterSuccess(activePanel.update)}
              onFormReady={(form) => {
                panelForms[activePanel.update] = form;
              }}
            />
          {/key}
        {/if}
      </Pane>

      <PaneResizer />
      <Pane class="rz-live-container__pane-right" defaultSize={70}>
        <LivePreviewControls
          bind:currentDevice
          bind:fit
          canZoom={currentDevice === 'desktop' && fitWidth < DESKTOP_WIDTH}
        />
        <div class="rz-live-container__stage" bind:contentRect={stageRect}>
          <div
            class="rz-live-container__frame"
            style:--frame-width="{frame.width}px"
            style:--frame-ratio={frame.ratio}
            style:--frame-scale={frame.scale}
          >
            {#key session}
              <iframe bind:this={iframe} title="edit" src={data.src}></iframe>
            {/key}
          </div>
        </div>
      </Pane>
    </PaneGroup>
  </div>
</Commands>

<style>
  :global(.rz-scroll-area__viewport) {
    position: relative;
  }
  :global(.rz-live-container__pane-right) {
    position: relative;
    gap: var(--rz-size-4);
    display: flex;
    flex-direction: column;
    align-items: center;
    height: 100vh;
    padding: var(--rz-size-4);
    background-color: var(--rz-bg-page);
  }

  /*
   * The room left under the controls; it scrolls when the frame is larger. Its padding keeps the
   * frame's shadow in view.
   */
  .rz-live-container__stage {
    flex: 1;
    align-self: stretch;
    min-height: 0;
    display: flex;
    overflow: auto;
    padding: var(--rz-size-6);
  }

  /*
   * The frame takes the room of its scaled iframe, centred in the stage: the page as a sheet, a
   * hairline and a soft shadow around it, so it stands out from a page of the panel's own tone.
   */
  .rz-live-container__frame {
    flex-shrink: 0;
    margin: auto;
    width: calc(var(--frame-width) * var(--frame-scale));
    aspect-ratio: var(--frame-ratio);
    overflow: hidden;
    border-radius: var(--rz-radius-lg);
    box-shadow:
      0 0 0 1px var(--rz-border),
      var(--rz-shadow-float);
  }

  .rz-live-container__frame iframe {
    width: var(--frame-width);
    aspect-ratio: var(--frame-ratio);
    scale: var(--frame-scale);
    transform-origin: 0 0;
  }

  .rz-live-container__overlay {
    background-color: var(--rz-bg-overlay);
    backdrop-filter: blur(var(--rz-overlay-blur));
    color: var(--rz-fg);
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 50;
    > div {
      display: flex;
      align-items: center;
      gap: var(--rz-size-3);
      justify-content: center;
    }
  }
</style>
