<script lang="ts">
  import { t__ } from '#lib/core/i18n/index.js';
  import Laptop from '@lucide/svelte/icons/laptop';
  import Smartphone from '@lucide/svelte/icons/smartphone';
  import ZoomIn from '@lucide/svelte/icons/zoom-in';
  import Button from '../../ui/button/button.svelte';

  type Props = {
    currentDevice: 'desktop' | 'mobile';
    /** On, the desktop preview is scaled down to the pane; off, it is shown at 100%. */
    fit: boolean;
    /** Whether the desktop preview at 100% is larger than the pane. */
    canZoom: boolean;
  };
  let { currentDevice = $bindable('desktop'), fit = $bindable(true), canZoom }: Props = $props();
</script>

<div class="rz-live-preview-controls">
  <Button
    onclick={() => (currentDevice = 'mobile')}
    variant={currentDevice === 'mobile' ? 'secondary' : 'ghost'}
    size="icon"
    icon={Smartphone}
    aria-label={t__('common.preview_mobile')}
    aria-pressed={currentDevice === 'mobile'}
  />
  <Button
    onclick={() => (currentDevice = 'desktop')}
    variant={currentDevice === 'desktop' ? 'secondary' : 'ghost'}
    size="icon"
    icon={Laptop}
    aria-label={t__('common.preview_desktop')}
    aria-pressed={currentDevice === 'desktop'}
  />
  <Button
    onclick={() => (fit = !fit)}
    disabled={!canZoom}
    variant={fit ? 'ghost' : 'secondary'}
    size="icon"
    icon={ZoomIn}
    aria-label={t__('common.preview_actual_size')}
    aria-pressed={!fit}
  />
</div>

<style lang="postcss">
  @import '../../../style/mixins/index.css';

  .rz-live-preview-controls {
    @mixin surface float;
    padding: var(--rz-size-1);
    border-radius: var(--rz-radius-md);
    display: flex;
    gap: var(--rz-size-1);
  }
</style>
