import {
  block,
  blocks,
  checkbox,
  combobox,
  date,
  email,
  group,
  link,
  number,
  radio,
  relation,
  richText,
  select,
  separator,
  slug,
  tab,
  tabs,
  text,
  textarea,
  time,
  toggle,
  tree
} from '#lib/fields/index.js';
import { access } from '#lib/core/auth/access.js';
import { Collection } from '$rime/config';
import Banner from './renders/Banner.svelte';
import Footer from './renders/Footer.svelte';
import Gallery from './renders/Gallery.svelte';
import Grid from './renders/Grid.svelte';
import Image from './renders/Image.svelte';
import Paragraph from './renders/Paragraph.svelte';
import Source from './renders/Source.svelte';
import GalleryThumbnail from './thumbnails/Gallery.svelte';
import GridThumbnail from './thumbnails/Grid.svelte';
import ImageThumbnail from './thumbnails/Image.svelte';
import ParagraphThumbnail from './thumbnails/Paragraph.svelte';

// A rich text, edited in place by its render
const blockParagraph = block('paragraph')
  .fields(richText('text'))
  .render(Paragraph)
  .thumbnail(ParagraphThumbnail);
// Upload relations, one and many, each drawn by a render that picks them in place. The image has
// no bar above it when selected.
const blockImage = block('image')
  .fields(relation('image').to('medias'))
  .render(Image, { controls: false })
  .thumbnail(ImageThumbnail);
const blockGallery = block('gallery')
  .fields(relation('images').to('medias').many())
  .render(Gallery)
  .thumbnail(GalleryThumbnail);

// A relation inside a tree inside a block, three levels deep, the shape of the keyFacts block of
// tests/basic/lib/+rime/pages/tab-layout.ts
const blockKeyFacts = block('keyFacts').fields(
  tree('facts')
    .fields(text('label'), relation('image').to('targets'))
    .renderTitle(({ values }) => values.label)
);

// A block holding a list of blocks: what the focus mode's layers nest, and what a block moves
// into and out of.
const blockGrid = block('grid')
  .fields(text('title'), blocks('items', [blockParagraph, blockImage]))
  .render(Grid)
  .thumbnail(GridThumbnail);

// Blocks without a render: rows on the focus stage, a columns block holding notes of its own.
const blockNote = block('note').fields(text('text'));
const blockColumns = block('columns').fields(text('title'), blocks('cells', [blockNote]));
// A group inside a block: the inspector draws it folded, its preview reading `source.author`. Its
// render is too deep to be used, and the console says so.
const blockQuote = block('quote').fields(
  text('text'),
  group('source').fields(text('author')).render(Source)
);
// A list in a tab of a block is on the focus stage with its block, `more.cards`; a list in a group
// of a block is not, and opens alone, `extra.labels`.
const blockShelf = block('shelf').fields(
  text('title'),
  tabs(tab('more').fields(blocks('cards', [blockNote]))),
  group('extra').fields(blocks('labels', [blockNote]))
);

// Two types with one label: the picker tells them apart by name.
const blockHeroA = block('heroA').label('Hero').fields(text('title'));
const blockHeroB = block('heroB').label('Hero').fields(text('title'));

// A block name with an underscore: its fields sit at `layout.0.title`, `layout.0.image`
const blockCallToAction = block('call_to_action').fields(
  text('title').required(),
  relation('image').to('targets')
);

// A group in the document with a render: a piece of the document's stage in focus mode, and a
// card in the form that opens it. Its render edits the heading in place and places the tiles;
// `wide` is in the inspector. Hidden on the homepage, as the slug is. The heading has a default,
// so a page created without it is valid. Its `credit` group has a render too deep to be used, and
// the console says so.
const groupBanner = group('banner')
  .fields(
    text('heading').required().defaultValue('Welcome'),
    toggle('wide'),
    blocks('tiles', [blockNote]),
    group('credit').fields(text('name')).render(Source)
  )
  .render(Banner)
  .condition((_, siblings) => siblings.isHome !== true);

// A group in the document with a render and no list, last on the stage: selected, what is added
// goes to the first list of the stage; opened from its card, the stage scrolls down to it.
const groupFooter = group('footer').fields(text('note')).render(Footer);

export const Pages = Collection.create('pages', {
  // Pages hang under one another: the list's tree view and the parent field.
  nested: true,
  fields: [
    text('title').isTitle().required(),

    // visibility: hides slug when isHome is checked
    toggle('isHome').label('Homepage'),
    slug('slug')
      .slugify('title')
      .condition((_, siblings) => siblings.isHome !== true),

    // onChange between sibling fields: fullName follows firstName and lastName
    text('firstName'),
    text('lastName').onChange((value, { useField }) => {
      const first = useField('firstName');
      const full = useField('fullName');
      full.value = `${first.value ?? ''} ${value ?? ''}`.trim();
    }),
    text('fullName'),

    // disabled depending on user access
    text('restrictedField').access({
      read: () => true,
      create: (user) => access.isAdmin(user),
      update: (user) => access.isAdmin(user)
    }),

    // onChange on non-text field types, each mirrored into its own text
    // field so assertions can just read a plain input value
    select('category')
      .options('news', 'blog', 'docs')
      .onChange((value, { useField }) => {
        useField('categoryLabel').value = value ? `Selected: ${value}` : '';
      }),
    text('categoryLabel'),

    checkbox('featured').onChange((value, { useField }) => {
      useField('featuredLabel').value = value ? 'Yes' : 'No';
    }),
    text('featuredLabel'),

    toggle('published').onChange((value, { useField }) => {
      useField('publishedLabel').value = value ? 'Live' : 'Draft';
    }),
    text('publishedLabel'),

    number('priority')
      .min(0)
      .max(10)
      .onChange((value, { useField }) => {
        useField('priorityLabel').value = value != null ? `Priority ${value}` : '';
      }),
    text('priorityLabel'),

    relation('thumbnail').to('targets'),
    // Many, to a collection that is no upload: picked from a list, or created from the field
    relation('tags').to('targets').many(),
    // A relation to a slug holding `Id`: its junction column is `productIdeasId`
    relation('idea').to('productIdeas'),
    // Many medias in the plain form: the picker's toggle, marks and sweep, its images only.
    relation('photos').to('medias').many().query('where[mimeType][like]=image%'),
    richText('intro'),
    date('publishDate'),
    time('publishTime'),
    email('contactEmail'),
    radio('layoutStyle').options('a', 'b', 'c'),
    // Cards: a thumbnail above each label, and one option with a label alone
    radio('heroLayout')
      .layout('cards')
      .options(
        { value: 'grid', label: 'Grid', thumbnail: GridThumbnail },
        { value: 'gallery', label: 'Gallery', thumbnail: GalleryThumbnail },
        { value: 'plain', label: 'Plain' }
      ),
    combobox('tag').options('x', 'y', 'z'),

    // A field with no name beside a group: the group's values stay an object through a form save
    separator(),

    // Group with many different field types inside — each one needs to
    // survive an edit + save + reload round trip independently.
    group('meta').fields(
      text('metaTitle'),
      textarea('metaDescription'),
      checkbox('metaFeatured'),
      toggle('metaPublished'),
      select('metaCategory').options('news', 'blog', 'docs'),
      number('metaPriority').min(0).max(10),
      relation('metaImage').to('targets'),
      // Tabs inside a group: their fields sit at meta.seo.seoTitle, meta.social.ogTitle
      tabs(
        tab('seo').fields(text('seoTitle'), relation('seoImage').to('targets')),
        tab('social').fields(text('ogTitle'))
      ),
      // Blocks inside a group: a save that sends another member of the group keeps them
      blocks('gallery', [blockImage]),
      // A group inside a group: the folded summary of meta reads `…` for it
      group('card').fields(text('cardTitle'))
    ),

    groupBanner,
    blocks('sections', [blockParagraph, blockImage, blockKeyFacts, blockGrid, blockGallery]),
    // One row in the form, edited in focus mode.
    blocks('extras', [blockParagraph, blockImage]).layout('summary'),
    blocks('plain', [blockNote, blockColumns, blockQuote, blockShelf]),
    blocks('twins', [blockHeroA, blockHeroB]),
    blocks('layout', [blockCallToAction]),
    groupFooter,

    // Titled by their label; one without a label reads `Links 1.2`.
    tree('links')
      .fields(
        text('label'),
        link('url').types('url', 'email', 'homepage', 'pages'),
        relation('target').to('targets')
      )
      .renderTitle(({ values }) => values.label)
  ]
});

// A required email: a save that leaves it untouched shows the error on the field.
export const Subscribers = Collection.create('subscribers', {
  fields: [text('name').isTitle(), email('email').required()]
});
