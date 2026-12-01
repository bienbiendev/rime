<script lang="ts">
  import type { TextFieldBuilder } from '#lib/fields/text/index.js';
  import type { GroupRenderProps } from '#lib/fields/types.js';
  import { TextInline } from '#lib/panel/index.js';

  const { group, path, fields, form, children }: GroupRenderProps = $props();
  const heading = $derived(fields.find((field) => field.name === 'heading') as TextFieldBuilder);
</script>

<!-- The heading edited where it is drawn, a word when the banner is wide, the tiles in a row. -->
<section class="site-banner" data-wide={group.wide ? '' : undefined}>
  <TextInline as="h1" path="{path}.heading" config={heading} {form} class="site-banner__heading" />
  {#if group.wide}
    <p class="site-banner__wide">Wide</p>
  {/if}
  {@render children?.('tiles', { class: 'site-banner__tiles' })}
</section>

<style>
  .site-banner {
    display: grid;
    gap: 12px;
    padding: 12px;
    border: 1px solid rgb(200, 30, 30);
  }

  :global(.site-banner__tiles) {
    display: flex;
    gap: 12px;
  }
</style>
