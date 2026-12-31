<script lang="ts">
  const { doc }: { doc: NewsDoc } = $props();

  // 2026-03-12T12:00:00.000Z -> { day: '12', month: 'Mar 2026' }
  const date = $derived.by(() => {
    const published = doc.attributes.published;
    if (!published) return null;
    const format = (options: Intl.DateTimeFormatOptions) =>
      new Date(published).toLocaleDateString('en', { timeZone: 'UTC', ...options });
    return { day: format({ day: 'numeric' }), month: format({ month: 'short', year: 'numeric' }) };
  });
</script>

{#if date}
  <span class="rz-comp-news-date">
    <span class="rz-comp-news-date__day">{date.day}</span>
    <span class="rz-comp-news-date__month">{date.month}</span>
  </span>
{/if}

<style>
  .rz-comp-news-date {
    display: flex;
    flex-direction: column;
    align-items: center;
    color: var(--rz-fg);
  }

  .rz-comp-news-date__day {
    font-size: var(--rz-text-4xl);
    font-weight: 600;
    line-height: 1;
  }

  .rz-comp-news-date__month {
    color: var(--rz-fg-subtle);
    font-size: var(--rz-text-sm);
  }
</style>
