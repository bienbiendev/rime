import test, { expect, type APIRequestContext, type Page } from '@playwright/test';
import { API_BASE_URL, loginAs, panelUrl, signIn } from '../util.js';

const PASSWORD = process.env.TESTS_ADMIN_PASSWORD || 'a&1Aa&1A';
const ADMIN_EMAIL = process.env.TESTS_ADMIN_EMAIL || 'admin@email.com';
const signInSuperAdmin = signIn(ADMIN_EMAIL, PASSWORD);

// Wide enough for focus mode's three columns; a narrow screen has its own test.
test.use({ viewport: { width: 1600, height: 900 } });

/**
 * The focus mode, on the `pages` fixture: `sections` takes paragraph, image, keyFacts,
 * grid and gallery, a grid holds `items` of paragraph and image, and `extras` is a summary field.
 *
 * Every test makes its own page, so one failing leaves the others their document.
 */

const richTextOf = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }]
});

/** A page with a paragraph, a grid holding a paragraph, and a paragraph. */
async function createPage(request: APIRequestContext) {
  const response = await request.post(`${API_BASE_URL}/pages`, {
    headers: await signInSuperAdmin(request),
    data: {
      title: 'Focus mode',
      sections: [
        { type: 'paragraph', text: richTextOf('Alpha') },
        { type: 'grid', title: 'Grid', items: [{ type: 'paragraph', text: richTextOf('Inner') }] },
        { type: 'paragraph', text: richTextOf('Beta') }
      ]
    }
  });
  expect(response.status()).toBe(200);
  return (await response.json()).doc.id as string;
}

const rows = (page: Page) => page.locator('.rz-layers__row');
const selectedRow = (page: Page) => page.locator('.rz-layers__row--selected');
const dialog = (page: Page) => page.locator('[role="dialog"][data-state="open"]');

async function readSections(page: Page, docId: string) {
  const response = await page.request.get(`${API_BASE_URL}/pages/${docId}`);
  expect(response.status()).toBe(200);
  return (await response.json()).doc.sections as any[];
}

/** The `extras` summary field's blocks; an empty list reads back absent. */
async function readExtras(page: Page, docId: string) {
  const response = await page.request.get(`${API_BASE_URL}/pages/${docId}`);
  expect(response.status()).toBe(200);
  return ((await response.json()).doc.extras ?? []) as any[];
}

/** A block as one word: a paragraph's first text (`''` when empty), any other block's type. */
const labelOf = (block: any): string =>
  block.type === 'paragraph' ? (block.text?.content?.[0]?.content?.[0]?.text ?? '') : block.type;

/** While focus is open, the document's bar, its Save included, shows in the focus header. */
async function save(page: Page) {
  const focus = page.locator('.rz-focus');
  const scope = (await focus.count()) ? focus : page;
  await scope.locator('button[type="submit"]').first().click();
}

/** Picks a view in the document's bar: `Document` closes focus, `Editor` opens it. */
async function showView(page: Page, view: 'Document' | 'Editor') {
  await page.locator('.rz-view-switch__trigger').click();
  await page.getByRole('menuitem', { name: view, exact: true }).click();
}

/** Adds a type through ⌘K. */
async function addViaCommand(page: Page, type: RegExp) {
  await page.keyboard.press('Control+k');
  await expect(dialog(page)).toBeVisible();
  // The heading and the label are read on their own elements: a line's whole text carries the
  // spaces around its icon, which an anchored pattern would trip on.
  await dialog(page)
    .locator('.rz-command-group', {
      has: page.locator('.rz-command-group__heading', { hasText: 'Add' })
    })
    .locator('.rz-command-palette__item', {
      has: page.locator('.rz-command-palette__label', { hasText: type })
    })
    .click();
  await expect(dialog(page)).toHaveCount(0);
}

test('Focus opens from the field, carries the address, and closes with the changes kept', async ({
  page,
  request
}) => {
  const docId = await createPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(panelUrl('pages', docId));

  await page.locator('[data-focus-open="sections"]').click();
  await expect(page.locator('.rz-focus')).toBeVisible();
  await expect(page).toHaveURL(/[?&]focus=sections/);
  // Three blocks at the root, one inside the grid, all unfolded.
  await expect(rows(page)).toHaveCount(4);

  // ⌘K inserts after the selection.
  await rows(page).first().click();
  await expect(rows(page).first()).toHaveClass(/rz-layers__row--selected/);
  await addViaCommand(page, /^Image$/);
  await expect(rows(page)).toHaveCount(5);
  await expect(rows(page).nth(1)).toHaveClass(/rz-layers__row--selected/);
  await expect(selectedRow(page)).toHaveText(/Image/);
  // The image's render draws its empty relation, a place to choose one.
  await expect(
    page.locator('.rz-renders__item[data-type="image"] .rz-relation-inline__empty')
  ).toBeVisible();

  // Escape steps back: the selection first, then focus; the inserted block is in the form, unsaved.
  await selectedRow(page).press('Escape');
  await expect(page.locator('.rz-layers__root')).toHaveClass(/rz-layers__root--selected/);
  await page.keyboard.press('Escape');
  await expect(page.locator('.rz-focus')).toHaveCount(0);
  await expect(page).not.toHaveURL(/focus=/);
  await expect(
    page.locator('fieldset[data-path="sections"] > .rz-blocks__list > .rz-block')
  ).toHaveCount(4);

  await save(page);
  await expect
    .poll(async () => (await readSections(page, docId)).map((block) => block.type))
    .toEqual(['paragraph', 'image', 'grid', 'paragraph']);
});

test('The keys select, add, duplicate, move and remove', async ({ page, request }) => {
  const docId = await createPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=sections`);
  await expect(page.locator('.rz-focus')).toBeVisible();
  await expect(rows(page)).toHaveCount(4);

  // Rows on screen: paragraph, grid, the grid's paragraph, paragraph.
  await rows(page).first().click();
  await expect(rows(page).first()).toHaveClass(/rz-layers__row--selected/);
  await selectedRow(page).press('ArrowDown');
  await expect(rows(page).nth(1)).toHaveClass(/rz-layers__row--selected/);
  await expect(selectedRow(page)).toHaveText(/Grid/);

  // ⌘K opens the palette; its first line adds the first type, a paragraph, after the grid.
  await selectedRow(page).press('Control+k');
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(5);
  await expect(rows(page).nth(3)).toHaveClass(/rz-layers__row--selected/);

  await selectedRow(page).press('Control+d');
  await expect(rows(page)).toHaveCount(6);
  await expect(rows(page).nth(4)).toHaveClass(/rz-layers__row--selected/);

  await selectedRow(page).press('Backspace');
  await expect(rows(page)).toHaveCount(5);
  await expect(rows(page).nth(4)).toHaveClass(/rz-layers__row--selected/);

  // Alt+ArrowUp moves the selection one position up in its list, above the inserted paragraph.
  await selectedRow(page).press('Alt+ArrowUp');
  await expect(rows(page).nth(3)).toHaveClass(/rz-layers__row--selected/);

  // Beta moved above the empty paragraph the palette added
  await save(page);
  await expect
    .poll(async () => (await readSections(page, docId)).map(labelOf))
    .toEqual(['Alpha', 'grid', 'Beta', '']);
});

test('Removing a selection that holds a block under a folded row removes that block', async ({
  page,
  request
}) => {
  const response = await request.post(`${API_BASE_URL}/pages`, {
    headers: await signInSuperAdmin(request),
    data: {
      title: 'Folded removal',
      sections: [
        { type: 'paragraph', text: richTextOf('Alpha') },
        { type: 'grid', title: 'A', items: [{ type: 'paragraph', text: richTextOf('P1') }] },
        { type: 'grid', title: 'B', items: [{ type: 'paragraph', text: richTextOf('P2') }] }
      ]
    }
  });
  expect(response.status()).toBe(200);
  const docId = (await response.json()).doc.id as string;
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=sections`);

  // Rows: Alpha, A, P1, B, P2. Select P1, fold A, then add Alpha to the selection.
  await expect(rows(page)).toHaveCount(5);
  await rows(page).nth(2).click();
  await rows(page).nth(1).locator('.rz-layers__toggle').click();
  await expect(rows(page)).toHaveCount(4);
  await rows(page)
    .first()
    .click({ modifiers: ['Shift'] });
  await selectedRow(page).first().press('Backspace');

  await save(page);
  await expect
    .poll(async () =>
      // An empty list reads back absent
      (await readSections(page, docId)).map((block) => [block.type, block.items?.length ?? 0])
    )
    .toEqual([
      ['grid', 0],
      ['grid', 1]
    ]);
});

test('Removing a selection asks first when any selected block holds blocks', async ({
  page,
  request
}) => {
  const response = await request.post(`${API_BASE_URL}/pages`, {
    headers: await signInSuperAdmin(request),
    data: {
      title: 'Removal asks',
      sections: [
        { type: 'paragraph', text: richTextOf('Alpha') },
        {
          type: 'grid',
          title: 'A',
          items: [
            { type: 'paragraph', text: richTextOf('P1') },
            { type: 'paragraph', text: richTextOf('P2') }
          ]
        }
      ]
    }
  });
  expect(response.status()).toBe(200);
  const docId = (await response.json()).doc.id as string;
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=sections`);

  // Rows: Alpha, A, P1, P2. Select A, then add Alpha, which comes first in the selection.
  await expect(rows(page)).toHaveCount(4);
  await rows(page).nth(1).click();
  await rows(page)
    .first()
    .click({ modifiers: ['Shift'] });
  await selectedRow(page).first().press('Backspace');

  await expect(dialog(page)).toContainText('Remove this block?');
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(4);
});

test('Focus on a field that is not a blocks list opens nothing', async ({ page, request }) => {
  const docId = await createPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=title`);

  await expect(
    page.locator('fieldset[data-path="sections"] > .rz-blocks__list > .rz-block')
  ).toHaveCount(3);
  await expect(page.locator('.rz-focus')).toHaveCount(0);
  await expect(page).not.toHaveURL(/focus=/);
});

test('Space selects a block on the stage, as Enter does', async ({ page, request }) => {
  const docId = await createPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=sections`);

  const top = page.locator('.rz-focus__renders > .rz-renders > .rz-renders__item');
  await top.nth(2).focus();
  await page.keyboard.press('Space');
  await expect(top.nth(2)).toHaveAttribute('data-selected', '');

  await top.nth(0).focus();
  await page.keyboard.press('Enter');
  await expect(top.nth(0)).toHaveAttribute('data-selected', '');
  await expect(top.nth(2)).not.toHaveAttribute('data-selected');
});

test('⌘K moves a block into a nested list, and never into one that refuses its type', async ({
  page,
  request
}) => {
  const docId = await createPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=sections`);
  await expect(rows(page)).toHaveCount(4);

  // The grid itself cannot go into `items`: no move target is offered for it.
  const gridRow = page.locator('.rz-layers__item[data-type="grid"] > .rz-layers__row');
  await gridRow.click();
  await expect(gridRow).toHaveClass(/rz-layers__row--selected/);
  await gridRow.press('Control+k');
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).locator('.rz-command-item', { hasText: /Move into/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);

  // The last paragraph goes into the grid's items.
  const lastRow = rows(page).last();
  await lastRow.click();
  await expect(lastRow).toHaveClass(/rz-layers__row--selected/);
  await lastRow.press('Control+k');
  await expect(dialog(page)).toBeVisible();
  await dialog(page)
    .locator('.rz-command-item', { hasText: /Move into Grid/ })
    .click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('.rz-layers__item[data-type="grid"] .rz-layers__row')).toHaveCount(3);

  await save(page);
  await expect
    .poll(async () => {
      const sections = await readSections(page, docId);
      const grid = sections.find((block) => block.type === 'grid');
      return {
        root: sections.map((block) => block.type),
        items: grid.items.map((b: any) => b.type)
      };
    })
    .toEqual({ root: ['paragraph', 'grid'], items: ['paragraph', 'paragraph'] });
});

test('A nested list adds blocks from its +, from the inspector, or under the stage', async ({
  page,
  request
}) => {
  const docId = await createPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=sections`);

  const focus = page.locator('.rz-focus');
  const panel = focus.locator('.rz-focus__panel');
  const stageAdd = focus.locator('.rz-focus__renders > .rz-stage-add');
  const grid = focus.locator('.rz-focus__renders > .rz-renders > [data-type="grid"]');
  const gridList = grid.locator('.site-grid__items > .rz-renders');
  const gridItems = gridList.locator(':scope > .rz-renders__item');
  const gridAdd = gridList.locator(':scope > .rz-renders__add');
  const clickBeside = () => focus.locator('.rz-focus__renders').click({ position: { x: 4, y: 4 } });

  // Under the stage, a button adds to the open list. Nothing selected in the grid: no + in it.
  await expect(stageAdd).toHaveCount(1);
  await expect(gridAdd).toHaveCount(0);
  await stageAdd.getByRole('button').click();
  await expect(dialog(page).locator('.rz-block-tile')).toHaveCount(5);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);

  // A click beside the grid's blocks selects the grid: its fields, and a + after its blocks.
  await grid.click({ position: { x: 4, y: 4 } });
  await expect(grid).toHaveAttribute('data-selected', '');
  await expect(panel.getByRole('tab', { name: 'Inspector' })).toHaveAttribute(
    'data-state',
    'active'
  );
  await expect(gridAdd).toHaveCount(1);

  // The + picks a type for the grid's list. The new block is selected, and the + stays.
  await gridAdd.click();
  await expect(dialog(page).locator('.rz-block-tile')).toHaveCount(2);
  await dialog(page).locator('.rz-block-tile', { hasText: 'Image' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(gridItems).toHaveCount(2);
  await expect(gridItems.nth(1)).toHaveAttribute('data-selected', '');
  await expect(gridAdd).toHaveCount(1);
  // The image asks for no bar.
  await expect(gridItems.nth(1).locator(':scope > .rz-renders__toolbar')).toHaveCount(0);

  // The inspector's + does the same.
  await grid.click({ position: { x: 4, y: 4 } });
  await panel.locator('.rz-inspector__list').getByRole('button', { name: 'Add block' }).click();
  await dialog(page).locator('.rz-block-tile', { hasText: 'Paragraph' }).click();
  await expect(gridItems).toHaveCount(3);
  await expect(gridItems.nth(2)).toHaveAttribute('data-type', 'paragraph');

  // Nothing selected in the grid again: its + goes.
  await clickBeside();
  await expect(gridAdd).toHaveCount(0);

  // An empty nested list keeps its +, selected or not.
  await addViaCommand(page, /^Grid$/);
  const emptyAdd = focus.locator('.site-grid__items > .rz-renders[data-empty] > .rz-renders__add');
  await expect(emptyAdd).toHaveCount(1);
  await clickBeside();
  await expect(emptyAdd).toHaveCount(1);

  await save(page);
  await expect
    .poll(async () => {
      const sections = await readSections(page, docId);
      return sections.find((block) => block.type === 'grid').items.map((b: any) => b.type);
    })
    .toEqual(['paragraph', 'image', 'paragraph']);
});

test('A summary field is one row that opens focus', async ({ page, request }) => {
  const docId = await createPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(panelUrl('pages', docId));

  // The list field keeps its cards; the summary field has one row, the count and Edit.
  await expect(page.locator('fieldset[data-path="sections"] > .rz-blocks__list')).toBeVisible();
  const extras = page.locator('fieldset[data-path="extras"]');
  await expect(extras.locator('.rz-blocks__list')).toHaveCount(0);
  await expect(extras.locator('.rz-blocks__count')).toHaveText(/0 blocks/);

  await extras.locator('[data-focus-open="extras"]').click();
  await expect(page.locator('.rz-focus')).toBeVisible();
  await expect(page).toHaveURL(/[?&]focus=extras/);
  await addViaCommand(page, /^Paragraph$/);
  await expect(rows(page)).toHaveCount(1);
  await showView(page, 'Document');
  await expect(page.locator('.rz-focus')).toHaveCount(0);
  await expect(extras.locator('.rz-blocks__count')).toHaveText(/1 block/);

  // The block added in focus is saved with the document
  await save(page);
  await expect
    .poll(async () => (await readExtras(page, docId)).map((block) => block.type))
    .toEqual(['paragraph']);
});

test('The renders draw the blocks, a click selects one, the panel follows', async ({
  page,
  request
}) => {
  const docId = await createPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=sections`);

  // The stack of renders beside one panel, open on its Layers tab.
  const focus = page.locator('.rz-focus');
  const panel = focus.locator('.rz-focus__panel');
  const tab = (name: string) => panel.getByRole('tab', { name });
  await expect(tab('Layers')).toHaveAttribute('data-state', 'active');
  await expect(rows(page)).toHaveCount(4);

  // The paragraph's render mounts its rich-text field, in the render's own size, 1.3rem.
  const items = focus.locator('.rz-focus__renders > .rz-renders > .rz-renders__item');
  await expect(items).toHaveCount(3);
  await expect(items.nth(0).locator('.site-paragraph .ProseMirror')).toHaveText('Alpha');
  await expect(items.nth(0).locator('.site-paragraph')).toHaveCSS('font-size', '20.8px');

  // The grid's render draws its items where it says, each in a wrapper of its own.
  const grid = items.nth(1);
  await expect(grid.locator('.site-grid__title')).toHaveText('Grid');
  const inner = grid.locator('.site-grid__items .rz-renders__item');
  await expect(inner.locator('.ProseMirror')).toHaveText('Inner');

  // A click selects the block and turns the panel to its fields.
  await items.nth(2).click();
  await expect(items.nth(2)).toHaveAttribute('data-selected', '');
  await expect(tab('Inspector')).toHaveAttribute('data-state', 'active');
  await expect(panel.locator('.ProseMirror')).toHaveText('Beta');

  // A click inside the grid selects the nested paragraph, not the grid; the layers agree.
  await inner.click();
  await expect(inner).toHaveAttribute('data-selected', '');
  await expect(grid).not.toHaveAttribute('data-selected', '');
  await tab('Layers').click();
  await expect(rows(page).nth(2)).toHaveClass(/rz-layers__row--selected/);

  // The render's own field edits the form.
  const editor = inner.locator('.ProseMirror');
  await editor.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' plus');

  // A click beside the blocks selects the root again: nothing to inspect, the types to add.
  await focus.locator('.rz-focus__renders').click({ position: { x: 4, y: 4 } });
  await expect(inner).not.toHaveAttribute('data-selected', '');
  await expect(page.locator('.rz-layers__root')).toHaveClass(/rz-layers__root--selected/);
  await expect(tab('Blocks')).toHaveAttribute('data-state', 'active');
  await expect(panel.locator('.rz-palette__item')).toHaveCount(5);

  await save(page);
  await expect
    .poll(async () => {
      const sections = await readSections(page, docId);
      const grid = sections.find((block) => block.type === 'grid');
      return grid.items[0].text.content[0].content[0].text;
    })
    .toBe('Inner plus');
});

test('A text field is edited where the render draws it', async ({ page, request }) => {
  const docId = await createPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=sections`);

  const focus = page.locator('.rz-focus');
  const panel = focus.locator('.rz-focus__panel');
  const tab = (name: string) => panel.getByRole('tab', { name });

  // The grid's render draws its title with TextInline: its own h2, editable.
  const title = focus.locator('.site-grid__title');
  await expect(title).toHaveJSProperty('tagName', 'H2');
  await expect(title).toHaveAttribute('contenteditable', 'plaintext-only');
  await expect(title).toHaveText('Grid');

  // Typed in place, it shows in the inspector's field.
  await title.click();
  await expect(tab('Inspector')).toHaveAttribute('data-state', 'active');
  await page.keyboard.press('End');
  await page.keyboard.type(' one');
  const input = panel.locator('input.rz-input');
  await expect(input).toHaveValue('Grid one');

  // Enter adds no line; Backspace edits the text and leaves the blocks alone.
  await page.keyboard.press('Enter');
  await expect(title).toHaveText('Grid one');
  await page.keyboard.press('Backspace');
  await expect(title).toHaveText('Grid on');
  await expect(rows(page)).toHaveCount(4);
  await page.keyboard.type('e');

  // Typed in the inspector, it shows on the stage. Backspace in the input edits the text too:
  // the block stays selected, and is not removed.
  await input.click();
  await page.keyboard.press('End');
  await page.keyboard.type('!?');
  await page.keyboard.press('Backspace');
  await expect(input).toHaveValue('Grid one!');
  await expect(rows(page)).toHaveCount(4);
  await expect(title).toHaveText('Grid one!');

  await save(page);
  await expect
    .poll(
      async () => (await readSections(page, docId)).find((block) => block.type === 'grid').title
    )
    .toBe('Grid one!');
});

test('A paste into a text drawn by the render keeps one line, and Ctrl+Z removes it', async ({
  page,
  request
}) => {
  const docId = await createPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=sections`);

  const focus = page.locator('.rz-focus');
  const title = focus.locator('.site-grid__title');
  await expect(title).toHaveText('Grid');

  await title.click();
  await page.keyboard.press('End');
  // A paste of two lines: { 'text/plain': ' a\nb' }
  await title.evaluate((element) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', ' a\nb');
    element.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })
    );
  });
  await expect(title).toHaveText('Grid a b');
  await expect(focus.locator('.rz-focus__panel input.rz-input')).toHaveValue('Grid a b');

  await page.keyboard.press('ControlOrMeta+z');
  await expect(title).toHaveText('Grid');
});

test('An empty list opens the panel on the types to add', async ({ page, request }) => {
  const response = await request.post(`${API_BASE_URL}/pages`, {
    headers: await signInSuperAdmin(request),
    data: { title: 'Empty focus', sections: [] }
  });
  expect(response.status()).toBe(200);
  const docId = (await response.json()).doc.id as string;
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=sections`);

  const panel = page.locator('.rz-focus__panel');
  await expect(panel.getByRole('tab', { name: 'Blocks' })).toHaveAttribute('data-state', 'active');
  await expect(panel.locator('.rz-palette__item')).toHaveCount(5);
});

test('The selected render has a bar above with its arrows, the panel three tabs', async ({
  page,
  request
}) => {
  const docId = await createPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=sections`);

  const focus = page.locator('.rz-focus');
  const items = focus.locator('.rz-focus__renders > .rz-renders > .rz-renders__item');
  const panel = focus.locator('.rz-focus__panel');
  const tab = (name: string) => panel.getByRole('tab', { name });

  // The panel opens on its Layers tab.
  await expect(tab('Layers')).toHaveAttribute('data-state', 'active');

  // A click on the first paragraph turns it to the Inspector, and shows the bar and the arrows.
  await items.nth(0).click();
  await expect(tab('Inspector')).toHaveAttribute('data-state', 'active');
  const bar = items.nth(0).locator('.rz-renders__toolbar');
  await expect(bar).toBeVisible();
  await expect(items.nth(0).getByRole('button', { name: 'Move up' })).toBeDisabled();

  // The other tabs stay a click away; a click on the block, or the layer row's pencil, brings the
  // fields back.
  await tab('Blocks').click();
  await expect(tab('Blocks')).toHaveAttribute('data-state', 'active');
  await items.nth(0).click();
  await expect(tab('Inspector')).toHaveAttribute('data-state', 'active');
  await tab('Layers').click();
  await expect(selectedRow(page)).toHaveText(/Paragraph/);
  await selectedRow(page).getByRole('button', { name: 'Edit' }).click();
  await expect(tab('Inspector')).toHaveAttribute('data-state', 'active');

  // Down one place: the grid comes first, the paragraph stays selected.
  await items.nth(0).getByRole('button', { name: 'Move down' }).click();
  await expect(items.nth(0)).toHaveAttribute('data-type', 'grid');
  await expect(items.nth(1)).toHaveAttribute('data-selected', '');

  // Duplicate from the bar.
  await items
    .nth(1)
    .locator('.rz-renders__toolbar')
    .getByRole('button', { name: 'Duplicate' })
    .click();
  await expect(items).toHaveCount(4);

  await save(page);
  await expect
    .poll(async () => (await readSections(page, docId)).map((block) => block.type))
    .toEqual(['grid', 'paragraph', 'paragraph', 'paragraph']);
});

/** A page whose `plain` list has no render: a note, then columns holding a note. */
async function createPlainPage(request: APIRequestContext) {
  const response = await request.post(`${API_BASE_URL}/pages`, {
    headers: await signInSuperAdmin(request),
    data: {
      title: 'Plain focus',
      plain: [
        { type: 'note', text: 'One' },
        { type: 'columns', title: 'Cols', cells: [{ type: 'note', text: 'Cell' }] }
      ]
    }
  });
  expect(response.status()).toBe(200);
  return (await response.json()).doc.id as string;
}

async function readPlain(page: Page, docId: string) {
  const response = await page.request.get(`${API_BASE_URL}/pages/${docId}`);
  expect(response.status()).toBe(200);
  return (await response.json()).doc.plain as any[];
}

test('A list without renders is rows, its nested lists under them, its fields in the inspector', async ({
  page,
  request
}) => {
  const docId = await createPlainPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=plain`);

  const focus = page.locator('.rz-focus');
  const panel = focus.locator('.rz-focus__panel');
  const tab = (name: string) => panel.getByRole('tab', { name });
  const top = focus.locator('.rz-focus__renders > .rz-renders > .rz-renders__item');

  // Each block is a row; the columns' note sits under it, on the same stage.
  await expect(top).toHaveCount(2);
  await expect(top.nth(0).locator('.rz-default-render__title')).toHaveText('Note');
  const cell = top.nth(1).locator('.rz-renders__item');
  await expect(cell).toHaveCount(1);

  // A click on the nested note selects it and shows its field.
  await cell.click();
  await expect(cell).toHaveAttribute('data-selected', '');
  await expect(tab('Inspector')).toHaveAttribute('data-state', 'active');
  await expect(panel.locator('input.rz-input')).toHaveValue('Cell');

  // The columns' own fields leave its notes out: they are on the stage.
  await top.nth(1).locator(':scope > .rz-default-render > .rz-default-render__row').click();
  await expect(panel.locator('input.rz-input')).toHaveValue('Cols');
  await expect(panel.locator('.rz-field-blocks')).toHaveCount(0);

  // In their place, the list and its count; the way into the block is in the head.
  await expect(panel.locator('.rz-inspector__list')).toHaveText(/Cells\s*1 block/);
  await expect(
    panel.locator('.rz-inspector__header').getByRole('button', { name: 'Focus on this block' })
  ).toBeVisible();
});

test('A block holding a group shows the group folded in the inspector', async ({
  page,
  request
}) => {
  const response = await request.post(`${API_BASE_URL}/pages`, {
    headers: await signInSuperAdmin(request),
    data: {
      title: 'Quote focus',
      plain: [{ type: 'quote', text: 'Hello', source: { author: 'Ann' } }]
    }
  });
  expect(response.status()).toBe(200);
  const docId = (await response.json()).doc.id as string;
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=plain`);

  const focus = page.locator('.rz-focus');
  const panel = focus.locator('.rz-focus__panel');
  await focus.locator('.rz-focus__renders > .rz-renders > .rz-renders__item').click();

  // The group is folded, its preview reads the author
  const group = panel.locator('.rz-group-field__wrapper');
  await expect(group.locator('.rz-group-field__trigger')).toHaveAttribute('aria-expanded', 'false');
  await expect(group.locator('.rz-group-field__preview')).toContainText('Ann');
});

test('A list of one type adds it at once, without the picker', async ({ page, request }) => {
  const docId = await createPlainPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=plain`);

  // The columns' cells take notes only: their + adds one straight away.
  const focus = page.locator('.rz-focus');
  const columns = focus.locator('.rz-focus__renders > .rz-renders > [data-type="columns"]');
  const cells = columns.locator('.rz-renders[data-list$=".cells"]');
  await columns.locator(':scope > .rz-default-render > .rz-default-render__row').click();
  await cells.locator(':scope > .rz-renders__add').click();
  await expect(cells.locator(':scope > .rz-renders__item')).toHaveCount(2);
  await expect(dialog(page)).toHaveCount(0);

  await save(page);
  await expect.poll(async () => (await readPlain(page, docId))[1].cells.length).toBe(2);
});

test('A type drags from the Blocks tab into a list without renders, shaped as a row', async ({
  page,
  request
}) => {
  const docId = await createPlainPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=plain`);

  const focus = page.locator('.rz-focus');
  const panel = focus.locator('.rz-focus__panel');
  const list = focus.locator('.rz-focus__renders > .rz-renders');
  const top = list.locator(':scope > .rz-renders__item');
  await panel.getByRole('tab', { name: 'Blocks' }).click();

  const tile = (await panel.locator('.rz-palette__item[data-type="note"]').boundingBox())!;
  const target = (await top.nth(0).boundingBox())!;
  await page.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + target.height - 4, { steps: 16 });

  // While it moves, the new block's place is a row, not the palette's tile.
  const placeholder = list.locator(':scope > .rz-palette__item');
  await expect(placeholder).toHaveCount(1);
  expect((await placeholder.boundingBox())!.height).toBeLessThan(80);
  await page.mouse.up();

  await expect(top).toHaveCount(3);
  // Dropped on the lower edge of the first note: the new note comes right after it
  await save(page);
  await expect
    .poll(async () => (await readPlain(page, docId)).map((block) => block.type))
    .toEqual(['note', 'note', 'columns']);
});

test('Focus on a block narrows the stage to it and its lists, Escape widens it again', async ({
  page,
  request
}) => {
  const docId = await createPlainPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=plain`);

  const focus = page.locator('.rz-focus');
  const panel = focus.locator('.rz-focus__panel');
  const top = focus.locator('.rz-focus__renders > .rz-renders > .rz-renders__item');

  // The inspector's head holds the way in; the note has nothing to narrow to.
  const focusButton = panel
    .locator('.rz-inspector__header')
    .getByRole('button', { name: 'Focus on this block' });
  await top.nth(0).click();
  await expect(focusButton).toHaveCount(0);
  await top.nth(1).locator(':scope > .rz-default-render > .rz-default-render__row').click();
  await focusButton.click();

  // The stage holds the columns alone; the address and the layers follow.
  await expect(page).toHaveURL(/[?&]focus=plain\.1(&|$)/);
  await expect(top).toHaveCount(1);
  await expect(top.nth(0)).toHaveAttribute('data-type', 'columns');
  await expect(page.locator('.rz-layers__root')).toHaveText(/Columns/);
  await expect(rows(page)).toHaveCount(1);

  // The columns stay selected, their fields in the inspector; no bar moves them out of place.
  await expect(top.nth(0)).toHaveAttribute('data-selected', '');
  await expect(panel.getByRole('tab', { name: 'Inspector' })).toHaveAttribute(
    'data-state',
    'active'
  );
  await expect(top.nth(0).locator(':scope > .rz-renders__toolbar')).toHaveCount(0);

  // A type from the Blocks tab goes into its notes.
  await panel.getByRole('tab', { name: 'Blocks' }).click();
  await panel.locator('.rz-palette__item[data-type="note"]').click();
  await expect(top.nth(0).locator('.rz-renders__item')).toHaveCount(2);

  // Escape clears the selection, then goes back to the whole list.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/[?&]focus=plain(&|$)/);
  await expect(top).toHaveCount(2);

  await save(page);
  await expect.poll(async () => (await readPlain(page, docId))[1].cells.length).toBe(2);
});

test('Opened from a nested list in the document, focus narrows to its block, selected', async ({
  page,
  request
}) => {
  const docId = await createPlainPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(panelUrl('pages', docId));

  // The columns open in the document, then their cells open the editor.
  await page.locator('.rz-block__title-button', { hasText: 'Columns' }).click();
  await page.locator('[data-focus-open="plain.1.cells"]').click();

  const focus = page.locator('.rz-focus');
  const panel = focus.locator('.rz-focus__panel');
  const top = focus.locator('.rz-focus__renders > .rz-renders > .rz-renders__item');
  await expect(page).toHaveURL(/[?&]focus=plain\.1(&|$)/);
  await expect(top).toHaveCount(1);
  await expect(top.nth(0)).toHaveAttribute('data-selected', '');
  await expect(panel.getByRole('tab', { name: 'Inspector' })).toHaveAttribute(
    'data-state',
    'active'
  );
  await expect(panel.locator('input.rz-input')).toHaveValue('Cols');
});

test('A nested block opened in the editor shows the whole way down', async ({ page, request }) => {
  const docId = await createPlainPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(panelUrl('pages', docId));
  await page.waitForLoadState('networkidle');

  await page.locator('.rz-block__title-button', { hasText: 'Columns' }).click();
  const cells = page.locator('fieldset[data-path="plain.1.cells"]');
  await cells.locator('.rz-repeatable-actions button').first().click();
  await page.locator('[data-focus-block]').click();

  const crumbs = page.locator('.rz-focus__crumbs');
  await expect(crumbs.locator('.rz-focus__crumb--current')).toHaveText(/Cells/);
  await expect(crumbs.getByRole('button', { name: 'Columns' })).toBeVisible();
  await expect(page.locator('.rz-layers__root-title')).toHaveText('Columns');
});

/** A page whose `plain` list holds a shelf: a note in its `more` tab, a note in its `extra` group. */
async function createShelfPage(request: APIRequestContext) {
  const response = await request.post(`${API_BASE_URL}/pages`, {
    headers: await signInSuperAdmin(request),
    data: {
      title: 'Lists in a block',
      plain: [
        {
          type: 'shelf',
          title: 'Top',
          more: { cards: [{ type: 'note', text: 'In the tab' }] },
          extra: { labels: [{ type: 'note', text: 'In the group' }] }
        }
      ]
    }
  });
  expect(response.status()).toBe(200);
  return (await response.json()).doc.id as string;
}

test('A list in a tab of a block is on the stage and in the layers, and takes a new block', async ({
  page,
  request
}) => {
  const docId = await createShelfPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=plain`);

  const focus = page.locator('.rz-focus');
  const shelf = focus.locator('.rz-focus__renders > .rz-renders > [data-type="shelf"]');
  const cards = shelf.locator('.rz-renders[data-list="plain.0.more.cards"]');
  const cardItems = cards.locator(':scope > .rz-renders__item');

  // The tab's list is under its shelf, with its note. The group's list is not on the stage.
  await expect(cardItems).toHaveCount(1);
  await expect(shelf.locator('.rz-renders')).toHaveCount(1);
  // Rows: the shelf, then the note of its tab.
  await expect(rows(page)).toHaveCount(2);
  await expect(
    page.locator('.rz-layers__list[data-list="plain.0.more.cards"] > .rz-layers__item')
  ).toHaveCount(1);

  // The shelf selected, its list has a +. The list takes notes only: one is added at once.
  await shelf.locator(':scope > .rz-default-render > .rz-default-render__row').click();
  await cards.locator(':scope > .rz-renders__add').click();
  await expect(cardItems).toHaveCount(2);
  await expect(cardItems.nth(1)).toHaveAttribute('data-selected', '');
  await expect(rows(page)).toHaveCount(3);

  await save(page);
  await expect.poll(async () => (await readPlain(page, docId))[0].more.cards.length).toBe(2);
});

test('"Open the editor" on a list in a group of a block opens that list alone', async ({
  page,
  request
}) => {
  const docId = await createShelfPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(panelUrl('pages', docId));

  // The shelf opens in the document, then its group, whose list opens the editor.
  const plain = page.locator('fieldset[data-path="plain"]');
  await plain.locator('.rz-block__title-button', { hasText: 'Shelf' }).click();
  await plain.locator('.rz-group-field__trigger', { hasText: 'Extra' }).click();
  await page.locator('[data-focus-open="plain.0.extra.labels"]').click();

  // The list is the stage: its note alone, not the shelf it sits in.
  const list = page.locator('.rz-focus__renders > .rz-renders');
  const items = list.locator(':scope > .rz-renders__item');
  await expect(page).toHaveURL(/[?&]focus=plain\.0\.extra\.labels(&|$)/);
  await expect(list).toHaveAttribute('data-list', 'plain.0.extra.labels');
  await expect(items).toHaveCount(1);
  await expect(items).toHaveAttribute('data-type', 'note');
  await expect(rows(page)).toHaveCount(1);
  // The root of the layers names the shelf and the list: the list is not the shelf's own slot.
  await expect(page.locator('.rz-layers__root-title')).toHaveText('Shelf › Labels');

  // The way down names the shelf, then the list.
  const crumbs = page.locator('.rz-focus__crumbs');
  await expect(crumbs.locator('.rz-focus__crumb--current')).toHaveText(/Labels/);
  await expect(crumbs.getByRole('button', { name: 'Shelf', exact: true })).toBeVisible();
});

/**
 * The first-level lists of `pages`, in config order, each under its label on the document's
 * stage. The banner before them and the footer after them, groups, have no label.
 */
const DOCUMENT_LISTS = ['Sections', 'Extras', 'Plain', 'Twins', 'Layout'];

test('The view switch opens the editor on the document: its lists under their labels, a block drags from one to another', async ({
  page,
  request
}) => {
  const docId = await createPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(panelUrl('pages', docId));

  await showView(page, 'Editor');
  const focus = page.locator('.rz-focus');
  await expect(focus).toBeVisible();
  await expect(page).toHaveURL(/[?&]focus=(&|$)/);

  // Every list of the document, each under its label.
  const renders = focus.locator('.rz-focus__renders');
  await expect(renders.locator(':scope > .rz-renders')).toHaveCount(5);
  await expect(renders.locator(':scope > .rz-stage__label')).toHaveText(DOCUMENT_LISTS);
  await expect(renders.locator(':scope > .rz-renders').first()).toHaveAttribute(
    'data-list',
    'sections'
  );

  // The title is the root of the layers and the last crumb, with no count after it.
  await expect(page.locator('.rz-layers__root-title')).toHaveText('Focus mode');
  await expect(page.locator('.rz-layers__child-label')).toHaveText(DOCUMENT_LISTS);
  // The banner's row, the four of the sections, then the footer's.
  await expect(rows(page)).toHaveCount(6);
  const crumbs = focus.locator('.rz-focus__crumbs');
  await expect(crumbs.locator('.rz-focus__crumb--current')).toHaveText('Focus mode');
  await expect(crumbs.locator('button')).toHaveCount(0);
  await expect(crumbs.locator('.rz-focus__count')).toHaveCount(0);

  // Beta drags from the sections into the extras, which take paragraphs too.
  const extras = page.locator('.rz-layers__list[data-list="extras"]');
  await page
    .locator('.rz-layers__list[data-list="sections"] > .rz-layers__item')
    .last()
    .locator(':scope > .rz-layers__row')
    .dragTo(extras);
  await expect(extras.locator(':scope > .rz-layers__item')).toHaveCount(1);
  await expect(
    renders.locator(':scope > .rz-renders[data-list="extras"] > .rz-renders__item')
  ).toHaveCount(1);

  await save(page);
  await expect.poll(async () => (await readExtras(page, docId)).map(labelOf)).toEqual(['Beta']);
  await expect
    .poll(async () => (await readSections(page, docId)).map(labelOf))
    .toEqual(['Alpha', 'grid']);
});

test('The title crumb opens the document from a list, a reload reopens it, and Escape closes it', async ({
  page,
  request
}) => {
  const docId = await createPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=sections`);

  const focus = page.locator('.rz-focus');
  const crumbs = focus.locator('.rz-focus__crumbs');
  const lists = focus.locator('.rz-focus__renders > .rz-renders');
  await expect(lists).toHaveCount(1);

  // From the list, the title opens the document's stage.
  await crumbs.getByRole('button', { name: 'Focus mode' }).click();
  await expect(page).toHaveURL(/[?&]focus=(&|$)/);
  await expect(lists).toHaveCount(5);
  await expect(crumbs.locator('.rz-focus__crumb--current')).toHaveText('Focus mode');

  // The address reopens it.
  await page.reload();
  await expect(focus).toBeVisible();
  await expect(lists).toHaveCount(5);
  await expect(page.locator('.rz-layers__root-title')).toHaveText('Focus mode');

  // Nothing selected, Escape closes focus: the document is the top.
  await page.keyboard.press('Escape');
  await expect(focus).toHaveCount(0);
  await expect(page).not.toHaveURL(/focus=/);
});

test('Escape goes back as the back button does: from the document the title crumb opened, to the list', async ({
  page,
  request
}) => {
  const docId = await createPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(panelUrl('pages', docId));

  // The page has no slug, so its form opens with one change, the slug filled from the title: the
  // steps back below go through with unsaved changes.
  // "Open the editor" on the sections, then the title crumb: two entries of the history.
  await page.locator('[data-focus-open="sections"]').click();
  const focus = page.locator('.rz-focus');
  const lists = focus.locator('.rz-focus__renders > .rz-renders');
  await expect(page).toHaveURL(/[?&]focus=sections(&|$)/);
  await focus.locator('.rz-focus__crumbs').getByRole('button', { name: 'Focus mode' }).click();
  await expect(page).toHaveURL(/[?&]focus=(&|$)/);
  await expect(lists).toHaveCount(5);

  // Nothing selected, Escape steps back one entry: the list.
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/[?&]focus=sections(&|$)/);
  await expect(lists).toHaveCount(1);
  await expect(lists).toHaveAttribute('data-list', 'sections');

  // Then the form.
  await page.keyboard.press('Escape');
  await expect(focus).toHaveCount(0);
  await expect(page).not.toHaveURL(/focus=/);
});

test('On the document, each list has an add under it that adds to it, and / adds to the first', async ({
  page,
  request
}) => {
  const docId = await createPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=`);

  const renders = page.locator('.rz-focus__renders');
  const listOf = (list: string) => renders.locator(`:scope > .rz-renders[data-list="${list}"]`);
  const addUnder = (list: string) =>
    renders.locator(`:scope > .rz-renders[data-list="${list}"] + .rz-stage-add`);

  // One add per list, the empty ones included.
  await expect(renders.locator(':scope > .rz-stage-add')).toHaveCount(5);
  await expect(addUnder('sections')).toHaveCount(1);
  await expect(addUnder('layout')).toHaveCount(1);

  // `layout` takes one type: its add puts a call to action in it at once.
  await addUnder('layout').getByRole('button').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(listOf('layout').locator(':scope > .rz-renders__item')).toHaveCount(1);
  await expect(listOf('sections').locator(':scope > .rz-renders__item')).toHaveCount(3);

  // `twins` takes two: its add opens the picker on them.
  await addUnder('twins').getByRole('button').click();
  await expect(dialog(page).locator('.rz-block-tile')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);

  // Nothing selected, / picks among the types of the first list, the sections.
  await renders.click({ position: { x: 4, y: 4 } });
  await expect(page.locator('.rz-layers__root')).toHaveClass(/rz-layers__root--selected/);
  await page.keyboard.press('/');
  await expect(dialog(page).locator('.rz-block-tile')).toHaveCount(5);
  await dialog(page).locator('.rz-block-tile', { hasText: 'Paragraph' }).click();
  await expect(listOf('sections').locator(':scope > .rz-renders__item')).toHaveCount(4);
});

/**
 * The `banner` group of `pages` has a render: its heading edited in place, its `tiles` placed by
 * `children('tiles')`, its `wide` in the inspector. It is a piece of the document's stage.
 */
async function createBannerPage(request: APIRequestContext, banner: object = {}) {
  const response = await request.post(`${API_BASE_URL}/pages`, {
    headers: await signInSuperAdmin(request),
    data: { title: 'Banner page', banner: { heading: 'Hi', ...banner } }
  });
  expect(response.status()).toBe(200);
  return (await response.json()).doc.id as string;
}

async function readBanner(page: Page, docId: string) {
  const response = await page.request.get(`${API_BASE_URL}/pages/${docId}`);
  expect(response.status()).toBe(200);
  return (await response.json()).doc.banner as any;
}

/** The banner on the stage: a node out of any list. */
const bannerOnStage = (page: Page) =>
  page.locator('.rz-focus__renders > .rz-renders__item[data-kind="group"][data-path="banner"]');

/** The banner's card in the form. */
const bannerCard = (page: Page) =>
  page.locator('.rz-group-field__wrapper', { has: page.locator('[data-focus-open="banner"]') });

test('A group with a render is a card of its values that opens the document, the group selected', async ({
  page,
  request
}) => {
  const docId = await createBannerPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(panelUrl('pages', docId));

  // The card: its name, the way in where the chevron is, the rows of its values; not the render.
  const card = bannerCard(page);
  const head = card.locator('.rz-group-field__trigger');
  await expect(head).toContainText('Banner');
  await expect(head).not.toHaveAttribute('aria-expanded');
  await expect(
    card.locator('.rz-render-fields-preview__row', { hasText: 'Heading' })
  ).toContainText('Hi');
  await expect(page.locator('.site-banner')).toHaveCount(0);

  // It never unfolds: a click opens the document's stage, the banner selected, its fields shown.
  await head.click();
  const focus = page.locator('.rz-focus');
  const panel = focus.locator('.rz-focus__panel');
  await expect(focus).toBeVisible();
  await expect(page).toHaveURL(/[?&]focus=(&|$)/);
  const banner = bannerOnStage(page);
  await expect(banner).toHaveAttribute('data-path', 'banner');
  await expect(banner).toHaveAttribute('data-selected', '');
  await expect(banner.locator('.site-banner__heading')).toHaveText('Hi');
  await expect(panel.getByRole('tab', { name: 'Inspector' })).toHaveAttribute(
    'data-state',
    'active'
  );
  await expect(panel.locator('input[name="banner.heading"]')).toHaveValue('Hi');

  // Closed, the card is the same: its preview, no field. A click on the preview opens it too.
  await showView(page, 'Document');
  await expect(focus).toHaveCount(0);
  await expect(card.locator('input[name="banner.heading"]')).toHaveCount(0);
  await card.locator('.rz-group-field__preview').click();
  await expect(bannerOnStage(page)).toHaveAttribute('data-selected', '');
});

test('The banner is edited in its render and in the inspector, each showing the other', async ({
  page,
  request
}) => {
  const docId = await createBannerPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=`);

  const panel = page.locator('.rz-focus__panel');
  const banner = bannerOnStage(page);
  const heading = banner.locator('.site-banner__heading');
  const input = panel.locator('input[name="banner.heading"]');

  // Typed in the render, it shows in the inspector.
  await heading.click();
  await expect(banner).toHaveAttribute('data-selected', '');
  await page.keyboard.press('End');
  await page.keyboard.type(' there');
  await expect(input).toHaveValue('Hi there');

  // Typed in the inspector, it shows in the render; so does the toggle.
  await input.click();
  await page.keyboard.press('End');
  await page.keyboard.type('!');
  await expect(heading).toHaveText('Hi there!');
  await expect(banner.locator('.site-banner__wide')).toHaveCount(0);
  await panel.locator('fieldset[data-path="banner.wide"] .rz-switch').click();
  await expect(banner.locator('.site-banner__wide')).toBeVisible();

  await save(page);
  await expect
    .poll(async () => {
      const saved = await readBanner(page, docId);
      return [saved.heading, saved.wide];
    })
    .toEqual(['Hi there!', true]);
});

test('The banner places its list, adds to it, keeps its other fields in the inspector, and never moves', async ({
  page,
  request
}) => {
  const docId = await createBannerPage(request, { tiles: [{ type: 'note', text: 'T1' }] });
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=`);

  const focus = page.locator('.rz-focus');
  const panel = focus.locator('.rz-focus__panel');
  const banner = bannerOnStage(page);
  const tiles = banner.locator('.site-banner__tiles');
  const tileItems = tiles.locator(':scope > .rz-renders__item');

  // The render places the tiles where it says. In the layers, the banner is a row with no grip,
  // outside the sortable lists, its tile under it.
  await expect(tiles).toHaveAttribute('data-list', 'banner.tiles');
  await expect(tileItems).toHaveCount(1);
  const bannerRow = page.locator(
    '.rz-layers__item[data-kind="group"][data-path="banner"] > .rz-layers__row'
  );
  await expect(bannerRow).toContainText('Banner');
  await expect(bannerRow.locator('.rz-layers__grip')).toHaveCount(0);
  await expect(page.locator('.rz-layers__list > .rz-layers__item[data-kind="group"]')).toHaveCount(
    0
  );
  await expect(
    page.locator('.rz-layers__list[data-list="banner.tiles"] > .rz-layers__item')
  ).toHaveCount(1);

  // Selected: no bar, its fields without its list, and a + after its tiles. Tiles take notes
  // only: the + adds one at once.
  await banner.click({ position: { x: 4, y: 4 } });
  await expect(banner).toHaveAttribute('data-selected', '');
  await expect(banner.locator(':scope > .rz-renders__toolbar')).toHaveCount(0);
  await expect(panel.locator('input[name="banner.heading"]')).toHaveValue('Hi');
  await expect(panel.locator('fieldset[data-path="banner.wide"]')).toHaveCount(1);
  await expect(panel.locator('.rz-field-blocks')).toHaveCount(0);
  await tiles.locator(':scope > .rz-renders__add').click();
  await expect(tileItems).toHaveCount(2);
  await expect(panel.locator('.rz-inspector__list')).toHaveCount(0);

  // The banner selected again: / adds to its first list, its tiles.
  await banner.click({ position: { x: 4, y: 4 } });
  await expect(panel.locator('.rz-inspector__list')).toHaveText(/Tiles\s*2 blocks/);
  await page.keyboard.press('/');
  await expect(tileItems).toHaveCount(3);

  // Backspace leaves the banner where it is, and asks nothing.
  await banner.click({ position: { x: 4, y: 4 } });
  await page.keyboard.press('Backspace');
  await expect(dialog(page)).toHaveCount(0);
  await expect(banner).toHaveCount(1);
  await expect(tileItems).toHaveCount(3);

  // ⌘K offers it no block operation, only a paste into its tiles and the folds, and goes to it.
  await page.keyboard.press('Control+k');
  await expect(dialog(page)).toBeVisible();
  await expect(
    dialog(page)
      .locator('.rz-command-group', {
        has: page.locator('.rz-command-group__heading', { hasText: /^Block$/ })
      })
      .locator('.rz-command-palette__label')
  ).toHaveText(['Paste after', 'Collapse all', 'Expand all']);
  const goTo = dialog(page)
    .locator('.rz-command-group', {
      has: page.locator('.rz-command-group__heading', { hasText: 'Go to' })
    })
    .locator('.rz-command-palette__item', {
      has: page.locator('.rz-command-palette__label', { hasText: /^Banner$/ })
    });
  await expect(goTo).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);

  await save(page);
  await expect.poll(async () => (await readBanner(page, docId)).tiles.length).toBe(3);
});

test('?focus= on the banner narrows to it, Escape goes to the document, and its list names it in the crumbs', async ({
  page,
  request
}) => {
  const docId = await createBannerPage(request, { tiles: [{ type: 'note', text: 'T1' }] });
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=banner`);

  const focus = page.locator('.rz-focus');
  const panel = focus.locator('.rz-focus__panel');
  const renders = focus.locator('.rz-focus__renders');
  const crumbs = focus.locator('.rz-focus__crumbs');

  // The banner alone, selected, its fields in the panel; its tile is the one row.
  await expect(bannerOnStage(page)).toHaveAttribute('data-selected', '');
  await expect(renders.locator(':scope > .rz-renders')).toHaveCount(0);
  await expect(page.locator('.rz-layers__root-title')).toHaveText('Banner');
  await expect(rows(page)).toHaveCount(1);
  await expect(crumbs.locator('.rz-focus__crumb--current')).toContainText('Banner');
  await expect(panel.locator('input[name="banner.heading"]')).toHaveValue('Hi');

  // Escape clears the selection, then goes to the document's stage.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/[?&]focus=(&|$)/);
  await expect(renders.locator(':scope > .rz-renders')).toHaveCount(5);
  await expect(bannerOnStage(page)).toHaveCount(1);

  // The banner's list opened alone: Focus mode › Banner › Tiles, and Banner narrows to it.
  await page.goto(`${panelUrl('pages', docId)}?focus=banner.tiles`);
  await expect(renders.locator(':scope > .rz-renders')).toHaveAttribute(
    'data-list',
    'banner.tiles'
  );
  await expect(crumbs.locator('.rz-focus__crumb--current')).toContainText('Tiles');
  await expect(page.locator('.rz-layers__root-title')).toHaveText('Banner');
  await crumbs.getByRole('button', { name: 'Banner', exact: true }).click();
  await expect(page).toHaveURL(/[?&]focus=banner(&|$)/);
  await expect(bannerOnStage(page)).toHaveAttribute('data-selected', '');
});

test('A required field of the banner left empty marks its card invalid', async ({
  page,
  request
}) => {
  const docId = await createBannerPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=`);

  const focus = page.locator('.rz-focus');
  await bannerOnStage(page).click({ position: { x: 4, y: 4 } });
  const input = focus.locator('.rz-focus__panel input[name="banner.heading"]');
  await input.fill('');
  await input.blur();

  // The save is held; in the form, the card carries the mark its fields would.
  await expect(focus.locator('button[type="submit"]').first()).toBeDisabled();
  await showView(page, 'Document');
  await expect(focus).toHaveCount(0);
  await expect(bannerCard(page)).toHaveClass(/rz-group-field__wrapper--invalid/);
});

test('A render on a group inside a block or a group is not used, and the console says so once for each', async ({
  page,
  request
}) => {
  const notUsed = (path: string) =>
    `pages: group at ${path}: render() is not used. Focus mode draws a group placed in the document or in a tab.`;

  // A homepage hides the banner, as it hides the slug.
  const response = await request.post(`${API_BASE_URL}/pages`, {
    headers: await signInSuperAdmin(request),
    data: {
      title: 'Home with a quote',
      isHome: true,
      plain: [{ type: 'quote', text: 'Hello', source: { author: 'Ann' } }]
    }
  });
  expect(response.status()).toBe(200);
  const docId = (await response.json()).doc.id as string;
  await loginAs(page, ADMIN_EMAIL, PASSWORD);

  // Every warning of the one page load below.
  const warnings: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'warning') warnings.push(message.text());
  });
  await page.goto(`${panelUrl('pages', docId)}?focus=plain`);

  // Focus mode stands in for the form: its fields, the banner's card among them, are not drawn.
  const focus = page.locator('.rz-focus');
  await expect(focus).toBeVisible();
  await expect(page.locator('[data-focus-open="banner"]')).toHaveCount(0);

  // The quote's source unfolds in the inspector, as a group of the form; it is no row.
  await focus.locator('.rz-focus__renders > .rz-renders > .rz-renders__item').click();
  const source = focus
    .locator('.rz-focus__panel .rz-group-field__trigger')
    .filter({ hasText: 'Source' });
  await expect(source).toHaveAttribute('aria-expanded', 'false');
  await expect(rows(page)).toHaveCount(1);
  await source.click();
  await expect(focus.locator('input[name="plain.0.source.author"]')).toHaveValue('Ann');
  await expect(focus.locator('.site-source')).toHaveCount(0);

  // One warning per place in the config, named after the document type and the block type. The
  // banner, a group of the document hidden by its condition, says nothing.
  await expect
    .poll(() => warnings.filter((text) => text === notUsed('plain.quote.source')))
    .toHaveLength(1);
  await expect
    .poll(() => warnings.filter((text) => text === notUsed('banner.credit')))
    .toHaveLength(1);
  expect(warnings.filter((text) => text.includes('render() is not used'))).toHaveLength(2);
});

test('An address opens no list behind a group its condition hides', async ({ page, request }) => {
  // A homepage hides the banner, and the tiles in it.
  const response = await request.post(`${API_BASE_URL}/pages`, {
    headers: await signInSuperAdmin(request),
    data: { title: 'Home without banner', isHome: true }
  });
  expect(response.status()).toBe(200);
  const docId = (await response.json()).doc.id as string;
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=banner.tiles`);

  await expect(page.locator('fieldset[data-path="sections"]')).toBeVisible();
  await expect(page.locator('.rz-focus')).toHaveCount(0);
  await expect(page).not.toHaveURL(/focus=/);
});

/** The footer on the stage: a group with a render and no list, last of the document's pieces. */
const footerOnStage = (page: Page) =>
  page.locator('.rz-focus__renders > .rz-renders__item[data-kind="group"][data-path="footer"]');

test('The footer, a group with no list, adds to the first list of the stage', async ({
  page,
  request
}) => {
  const docId = await createPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=`);

  const focus = page.locator('.rz-focus');
  const panel = focus.locator('.rz-focus__panel');
  const sections = focus.locator(
    '.rz-focus__renders > .rz-renders[data-list="sections"] > .rz-renders__item'
  );
  await expect(sections).toHaveCount(3);

  // Selected from its row, it offers the types of the sections in the Blocks tab.
  await page.locator('.rz-layers__item[data-path="footer"] > .rz-layers__row').click();
  await expect(footerOnStage(page)).toHaveAttribute('data-selected', '');
  await panel.getByRole('tab', { name: 'Blocks' }).click();
  await expect(panel.locator('.rz-palette__item')).toHaveCount(5);

  // "/" picks among them, and the block goes last in the sections.
  await page.keyboard.press('/');
  await expect(dialog(page).locator('.rz-block-tile')).toHaveCount(5);
  await dialog(page).locator('.rz-block-tile', { hasText: 'Paragraph' }).click();
  await expect(sections).toHaveCount(4);
  await expect(sections.last()).toHaveAttribute('data-selected', '');
});

test('The stage brings the selected node into view: from its card, and from its row', async ({
  page,
  request
}) => {
  const docId = await createPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(panelUrl('pages', docId));

  // The footer is last on the document's stage, below its five lists: its card opens the stage
  // scrolled down to it, selected.
  await page.locator('[data-focus-open="footer"]').click();
  const footer = footerOnStage(page);
  await expect(footer).toHaveAttribute('data-selected', '');
  await expect(footer).toBeInViewport();

  // The first block selected from its row, the stage goes back up; the footer's row, down again.
  // Rows: the banner, the four of the sections, the footer.
  const alpha = page
    .locator('.rz-focus__renders > .rz-renders[data-list="sections"] > .rz-renders__item')
    .first();
  await page.locator('.rz-focus__panel').getByRole('tab', { name: 'Layers' }).click();
  await rows(page).nth(1).click();
  await expect(alpha).toHaveAttribute('data-selected', '');
  await expect(alpha).toBeInViewport();
  await expect(footer).not.toBeInViewport();
  await page.locator('.rz-layers__item[data-path="footer"] > .rz-layers__row').click();
  await expect(footer).toBeInViewport();
});

test('A block with no list, narrowed: no Blocks tab, "/" adds nothing, the panel rests on Layers', async ({
  page,
  request
}) => {
  const docId = await createPlainPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=plain.0`);

  // The note alone, selected, its fields in the panel; nothing to add to.
  const focus = page.locator('.rz-focus');
  const panel = focus.locator('.rz-focus__panel');
  const tab = (name: string) => panel.getByRole('tab', { name });
  await expect(focus.locator('.rz-focus__renders > .rz-renders > .rz-renders__item')).toHaveCount(
    1
  );
  await expect(tab('Inspector')).toHaveAttribute('data-state', 'active');
  await expect(tab('Blocks')).toHaveCount(0);

  // Nothing selected: the panel turns to Layers, not to Blocks, and "/" opens no picker.
  await page.keyboard.press('Escape');
  await expect(tab('Layers')).toHaveAttribute('data-state', 'active');
  await page.keyboard.press('/');
  await expect(dialog(page)).toHaveCount(0);
  await expect(tab('Blocks')).toHaveCount(0);
});

test('The list in the document adds, duplicates, moves and deletes its blocks', async ({
  page,
  request
}) => {
  const docId = await createPlainPage(request);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(panelUrl('pages', docId));

  const plain = page.locator('fieldset[data-path="plain"]');
  const blocks = plain.locator(':scope > .rz-blocks__list > .rz-block');
  const headingOf = (index: number) =>
    blocks.nth(index).locator(':scope > .rz-block__header .rz-block__heading');
  /** Picks one line of the ⋯ menu of the block at `index`. */
  const act = async (index: number, name: string) => {
    await blocks
      .nth(index)
      .locator(':scope > .rz-block__header')
      .getByRole('button', { name: 'Block actions' })
      .click();
    await page.getByRole('menuitem', { name }).click();
  };

  // One, Columns, then the note "Add a block" adds last
  await plain
    .locator(':scope > .rz-blocks__actions-bottom')
    .getByRole('button', { name: 'Add a block' })
    .click();
  await dialog(page).locator('.rz-block-tile', { hasText: 'Note' }).click();
  await expect(blocks).toHaveCount(3);

  // One, Columns, the new note, its copy
  await act(2, 'Duplicate');
  await expect(blocks).toHaveCount(4);

  // One, the new note, Columns, the copy: the move takes the note past the columns
  await act(2, 'Move up');
  await expect(headingOf(1)).toHaveText('Note');
  await expect(headingOf(2)).toHaveText('Columns');

  // The new note, Columns, the copy
  await act(0, 'Delete block');
  await expect(blocks).toHaveCount(3);

  // A note reads as its text, '' when empty
  await save(page);
  await expect
    .poll(async () =>
      (await readPlain(page, docId)).map((block) =>
        block.type === 'note' ? (block.text ?? '') : block.type
      )
    )
    .toEqual(['', 'columns', '']);
});

test('Two types with one label are two tiles in the picker, each picked on its own', async ({
  page,
  request
}) => {
  const response = await request.post(`${API_BASE_URL}/pages`, {
    headers: await signInSuperAdmin(request),
    data: { title: 'Twins' }
  });
  expect(response.status()).toBe(200);
  const docId = (await response.json()).doc.id as string;
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(panelUrl('pages', docId));

  // `twins` takes heroA and heroB, both labelled "Hero"
  await page
    .locator('fieldset[data-path="twins"] > .rz-blocks__actions-bottom')
    .getByRole('button', { name: 'Add a block' })
    .click();
  const tiles = dialog(page).locator('.rz-block-tile');
  await expect(tiles.filter({ hasText: 'Hero' })).toHaveCount(2);

  // One tile lit at a time: the arrow moves the light from the first to the second
  await expect(tiles.nth(0)).toHaveAttribute('data-selected', '');
  await expect(tiles.nth(1)).not.toHaveAttribute('data-selected');
  // The tiles show before the dialog has moved the focus into its search, which takes the keys
  await expect(dialog(page).locator('input')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(tiles.nth(1)).toHaveAttribute('data-selected', '');
  await expect(tiles.nth(0)).not.toHaveAttribute('data-selected');

  // Enter adds the lit type
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await save(page);
  await expect
    .poll(async () => {
      const read = await page.request.get(`${API_BASE_URL}/pages/${docId}`);
      return ((await read.json()).doc.twins ?? []).map((block: any) => block.type);
    })
    .toEqual(['heroB']);
});

test.describe('On a narrow screen', () => {
  test.use({ viewport: { width: 700, height: 900 } });

  test('the stage stays, the panel is a sheet', async ({ page, request }) => {
    const docId = await createPage(request);
    await loginAs(page, ADMIN_EMAIL, PASSWORD);
    await page.goto(`${panelUrl('pages', docId)}?focus=sections`);

    const focus = page.locator('.rz-focus');
    const renders = focus.locator('.rz-focus__renders');
    const sheet = page.locator('.rz-focus__panel-sheet');
    await expect(renders).toBeVisible();
    await expect(sheet).toHaveCount(0);

    // The header button opens the panel; picking a layer puts it away, to see the block.
    await focus.locator('.rz-focus__panel-toggle').click();
    await expect(sheet).toBeVisible();
    await sheet.locator('.rz-layers__row').first().click();
    await expect(sheet).toHaveCount(0);

    // A click on a render opens the panel on its fields.
    await renders.locator('.rz-renders__item').first().click();
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('tab', { name: 'Inspector' })).toHaveAttribute(
      'data-state',
      'active'
    );

    // Escape closes the sheet and nothing else.
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(focus).toBeVisible();
  });
});
