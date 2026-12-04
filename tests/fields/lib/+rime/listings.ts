import {
  component,
  date,
  group,
  link,
  number,
  relation,
  richText,
  select,
  separator,
  tab,
  tabs,
  text
} from '#lib/fields/index.js';
import Notice from './components/Notice.svelte';
import { fields, paragraph } from '#lib/fields/rich-text/client.js';
import { Collection } from '$rime/config';

/**
 * What the list page and the field components read by path or by label: a title inside a group,
 * a sortable column inside a group placed first, a select whose labels are not its values, a
 * relation whose candidates follow that select.
 */
export const Listings = Collection.create('listings', {
  fields: [
    group('attributes').fields(text('heading').isTitle()),
    text('note').table({ position: 1 }),
    group('meta').fields(number('score').table({ sort: true, position: 0 })),
    select('country').options({ value: 'fr', label: 'France' }, { value: 'de', label: 'Germany' }),
    // Its candidates follow `country`: the targets whose title opens with its value
    relation('city')
      .to('targets')
      .query((doc) => `where[title][like]=${doc.country}%`),
    link('website').types('url', 'email'),
    // Two `fields()` nodes: each palette entry inserts its own
    richText('body').features(
      paragraph(),
      fields({ name: 'hero', label: 'Hero', fields: [text('heroTitle')] }),
      fields({ name: 'quote', label: 'Quote', fields: [text('quoteText')] })
    ),
    // A separator with a class: list.test.ts checks it lands on the <hr>
    separator().className('rz-fixture-wide'),
    // Read by anybody: rendered
    component(Notice),
    // Read by nobody: never rendered
    component(Notice).access({ create: () => true, read: () => false, update: () => true }),
    // A condition that fails: hidden
    component(Notice).condition(() => false),
    // Two tabs: list.test.ts stores a tab name and checks which one opens
    tabs(tab('first').fields(text('firstText')), tab('second').fields(text('secondText')))
  ]
});

/** A document titled by a date: list.test.ts reads its day in the breadcrumb and in the search. */
export const Events = Collection.create('events', {
  fields: [date('day').isTitle(), text('place')]
});
