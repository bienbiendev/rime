<script lang="ts">
  import { LiveConsumer, LiveEdit, Relation, RichText } from '#lib/public.js';

  let { data } = $props();
</script>

<LiveEdit data={data.doc}>
  {#snippet child(doc)}
    <LiveEdit path="attributes" data={doc.attributes}>
      {#snippet child(attributes, props)}
        <div {...props}>
          <h1>{attributes.title}</h1>
          {#await Relation.resolve(attributes.author).first() then author}
            {#if author}
              <p>{author.email}</p>
            {/if}
          {/await}
          <!-- Links inside a live block: followed on the first click, in live edit too -->
          {#await Relation.resolve(attributes.related).all() then related}
            {#each related as other (other.id)}
              <a class="related" href={other.url}>{other.attributes.title}</a>
            {/each}
          {/await}
        </div>
      {/snippet}
    </LiveEdit>

    <div class="blocks">
      {#each doc.layout.components as block, index (block.id)}
        <LiveEdit path="layout.components.{index}:{block.type}" data={block}>
          {#snippet child(block, props)}
            <div {...props}>
              {#if block.type === 'paragraph'}
                <p>{RichText.toText(block.text)}</p>
              {:else if block.type === 'image'}
                {#await Relation.resolve(block.image).first() then image}
                  {#if image}
                    <img alt="" style="width:100%;height:auto;" src={image.sizes.large} />
                  {/if}
                {/await}
              {/if}
            </div>
          {/snippet}
        </LiveEdit>
      {/each}
    </div>
  {/snippet}
</LiveEdit>

<!-- Mounted after the page's LiveEdit: the live page keeps the page's form on top -->
<LiveConsumer data={{ doc: data.infos }}>
  {#snippet child(infos)}
    {/* @ts-ignore */ null}
    <footer>{infos.instagram}</footer>
  {/snippet}
</LiveConsumer>

<style>
  :global(body) {
    background-color: white;
  }
  h1 {
    font-size: 3rem;
  }
</style>
