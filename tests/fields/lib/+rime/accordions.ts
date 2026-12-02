import { group, text } from '#lib/fields/index.js';
import { Collection } from '$rime/config';
import Footer from './renders/Footer.svelte';

/**
 * Groups folded to their name alone, `preview(false)`, for accordion.test.ts:
 *
 * ```
 * title
 * seo     ┐
 * press   │ one accordion; press shows while the title is "Press"
 * social  ┘
 * summary   a text field: it ends the accordion
 * links     alone
 * footer    a render: alone, a card that opens focus mode
 * ```
 */
export const Accordions = Collection.create('accordions', {
  fields: [
    text('title').isTitle(),
    group('seo').preview(false).fields(text('metaTitle')),
    group('press')
      .preview(false)
      .fields(text('quote'))
      .condition((doc) => doc.title === 'Press'),
    group('social').preview(false).fields(text('handle')),
    text('summary'),
    group('links').preview(false).fields(text('url')),
    group('footer').preview(false).fields(text('note')).render(Footer)
  ]
});
