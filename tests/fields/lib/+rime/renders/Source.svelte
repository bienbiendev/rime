<script lang="ts">
  import type { GroupRenderProps } from '#lib/fields/types.js';

  const { group }: GroupRenderProps = $props();
</script>

<!-- Never drawn: the groups it renders sit in a block or in a group, too deep for focus mode. -->
<cite class="site-source">{group.author}</cite>
