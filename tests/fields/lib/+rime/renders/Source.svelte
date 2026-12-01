<script lang="ts">
  import type { GroupRenderProps } from '#lib/fields/types.js';

  const { group }: GroupRenderProps = $props();
</script>

<!-- Never drawn: the group it renders sits in a block, too deep for focus mode. -->
<cite class="site-source">{group.author}</cite>
