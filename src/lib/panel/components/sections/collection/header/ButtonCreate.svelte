<script lang="ts">
  import { t__ } from '#lib/core/i18n/index.js';
  import Button from '#lib/panel/components/ui/button/button.svelte';
  import { createPath } from '#lib/panel/util/url.js';
  import type { BuiltCollection } from '#lib/types.js';
  import Plus from '@lucide/svelte/icons/plus';

  type Props = {
    config: BuiltCollection;
    /** The button's look; `default` is the primary one. */
    variant?: 'default' | 'outline' | 'secondary' | 'ghost';
  };
  const { config, variant = 'default' }: Props = $props();

  const buttonLabel = $derived(
    config.label.create || t__(`common.create_new`, config.label.singular)
  );

  const createPathname = $derived(createPath(config));
</script>

<Button {variant} size="sm" icon={Plus} href={createPathname}>
  {buttonLabel}
</Button>
