<script lang="ts">
  import { DashboardCard } from '#lib/panel/index.js';
  import Sparkles from '@lucide/svelte/icons/sparkles';
</script>

<DashboardCard title="Widget" icon={Sparkles}>
  <p class="rz-comp-widget">A widget of the dashboard</p>
</DashboardCard>

<style>
  .rz-comp-widget {
    padding: var(--rz-size-3-5);
    color: var(--rz-fg-muted);
  }
</style>
