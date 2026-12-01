<script lang="ts">
  import type { GroupRenderProps } from '#lib/fields/types.js';

  const { group }: GroupRenderProps = $props();
</script>

<!-- The handle, on the stage of the area's focus mode. Live edit has none. -->
<p class="site-social">{group.handle}</p>
