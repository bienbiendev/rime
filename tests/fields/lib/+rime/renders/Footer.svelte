<script lang="ts">
  import type { GroupRenderProps } from '#lib/fields/types.js';

  const { group }: GroupRenderProps = $props();
</script>

<!-- A group with no list, last on the stage of the document's focus mode. -->
<p class="site-footer">{group.note || 'Footer'}</p>

<style>
  .site-footer {
    padding: 12px;
    border: 1px solid rgb(30, 160, 30);
  }
</style>
