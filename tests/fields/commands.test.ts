import test, { expect, type APIRequestContext, type Page } from '@playwright/test';
import { API_BASE_URL, loginAs, panelUrl, signIn } from '../util.js';

const PASSWORD = process.env.TESTS_ADMIN_PASSWORD || 'a&1Aa&1A';
const ADMIN_EMAIL = process.env.TESTS_ADMIN_EMAIL || 'admin@email.com';
const signInSuperAdmin = signIn(ADMIN_EMAIL, PASSWORD);

// Wide enough for focus mode's three columns
test.use({ viewport: { width: 1600, height: 900 } });

/**
 * The command palette: ⌘K lists what the page offers first, what the panel offers below, and the
 * documents the query finds. On the `pages` fixture, whose `paragraph` block has a render.
 */

const richTextOf = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }]
});

/**
 * A page with its slug set: an empty slug fills itself from the title when the document opens,
 * which leaves the form with a change and holds any navigation on the unsaved-changes dialog.
 */
async function createPage(request: APIRequestContext, title: string) {
  const slug = `${title.toLowerCase().replace(/\W+/g, '-')}-${Date.now()}`;
  const response = await request.post(`${API_BASE_URL}/pages`, {
    headers: await signInSuperAdmin(request),
    data: { title, slug, sections: [{ type: 'paragraph', text: richTextOf('Alpha') }] }
  });
  expect(response.status()).toBe(200);
  return (await response.json()).doc.id as string;
}

async function readSections(page: Page, docId: string) {
  const response = await page.request.get(`${API_BASE_URL}/pages/${docId}`);
  expect(response.status()).toBe(200);
  return (await response.json()).doc.sections as any[];
}

const dialog = (page: Page) => page.locator('[role="dialog"][data-state="open"]');
const lines = (page: Page) => dialog(page).locator('.rz-command-palette__item');
const input = (page: Page) => dialog(page).locator('input');
/** The lines under one heading. */
const group = (page: Page, heading: string) =>
  dialog(page)
    .locator('.rz-command-group', {
      has: page.locator('.rz-command-group__heading', { hasText: heading })
    })
    .locator('.rz-command-palette__item');
/**
 * One line, by its heading and its label. The label is read on its own span: a line's whole text
 * carries the spaces around its icon and its keys, which an anchored pattern would trip on.
 */
const line = (page: Page, heading: string, label: RegExp) =>
  group(page, heading).filter({
    has: page.locator('.rz-command-palette__label', { hasText: label })
  });

test('⌘K puts the page on top, the panel below, and goes there', async ({ page, request }) => {
  const docId = await createPage(request, 'Commands');
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(panelUrl('pages', docId));
  // The shortcut listens once the panel is mounted
  await expect(page.locator('main')).toBeVisible();

  await page.keyboard.press('Control+k');
  await expect(dialog(page)).toBeVisible();
  await expect(input(page)).toHaveAttribute('placeholder', /command/);
  // The document's own commands come before the panel's.
  const headings = dialog(page).locator('.rz-command-group__heading');
  await expect(headings.first()).toHaveText('Document');
  await expect(line(page, 'Document', /^Save$/)).toHaveCount(1);
  await expect(headings.last()).not.toHaveText('Document');

  await line(page, 'Go to', /^Pages$/).click();
  await expect(dialog(page)).toHaveCount(0);
  await page.waitForURL(panelUrl('pages'));
});

test('⌘K opens the editor on the whole document, a line it drops once the editor is open', async ({
  page,
  request
}) => {
  const docId = await createPage(request, 'Editor command');
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(panelUrl('pages', docId));
  await expect(page.locator('main')).toBeVisible();

  await page.keyboard.press('Control+k');
  await expect(dialog(page)).toBeVisible();
  await line(page, 'Document', /^Open the editor$/).click();
  await expect(dialog(page)).toHaveCount(0);
  const focus = page.locator('.rz-blocks-focus');
  await expect(focus).toBeVisible();
  await expect(page).toHaveURL(/[?&]focus=(&|$)/);
  await expect(focus.locator('.rz-blocks-focus__renders > .rz-renders')).toHaveCount(5);

  await page.keyboard.press('Control+k');
  await expect(dialog(page)).toBeVisible();
  await expect(line(page, 'Document', /^Save$/)).toHaveCount(1);
  await expect(line(page, 'Document', /^Open the editor$/)).toHaveCount(0);
});

test('⌘K searches the documents by their title', async ({ page, request }) => {
  // A title no other test writes: pages created in parallel cannot crowd it out of the results
  const title = `Palette ${Date.now()}`;
  // Among the newest pages too, but its title does not hold the query
  await createPage(request, 'Decoy');
  const docId = await createPage(request, title);
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(panelUrl());
  // The shortcut listens once the panel is mounted
  await expect(page.locator('main')).toBeVisible();

  await page.keyboard.press('Control+k');
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.type(title);
  const found = group(page, 'Pages').filter({ hasText: title });
  await expect(found).toHaveCount(1);
  await expect(group(page, 'Pages').filter({ hasText: 'Decoy' })).toHaveCount(0);
  await found.click();
  await page.waitForURL(panelUrl('pages', docId));
});

test('The collection list offers a document, the search and the display', async ({
  page,
  request
}) => {
  await createPage(request, 'Listed');
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(panelUrl('pages'));
  // The shortcut listens once the panel is mounted
  await expect(page.locator('main')).toBeVisible();

  await page.keyboard.press('Control+k');
  await expect(dialog(page)).toBeVisible();
  await line(page, 'Pages', /grid/).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('.rz-page-collection__grid')).toBeVisible();

  await page.keyboard.press('Control+k');
  await line(page, 'Pages', /^Search in/).click();
  await expect(page.locator('.rz-header-search-input input')).toBeFocused();

  await page.keyboard.press('Control+k');
  await line(page, 'Pages', /^Create/).click();
  await page.waitForURL(`${panelUrl('pages')}/create`);
});

test('In focus mode, ⌘K in the editor lists the text first, and Escape closes one thing at a time', async ({
  page,
  request
}) => {
  const docId = await createPage(request, 'Focus commands');
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('pages', docId)}?focus=sections`);
  const focus = page.locator('.rz-blocks-focus');
  await expect(focus).toBeVisible();

  // Nothing selected: the types to add come first, before the document's own.
  await page.keyboard.press('Control+k');
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).locator('.rz-command-group__heading').first()).toHaveText('Add');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);

  const row = page.locator('.rz-layers__row').first();
  await row.click();
  await expect(row).toHaveClass(/rz-layers__row--selected/);
  // The row's pencil turns the panel to the block's fields.
  await row.getByRole('button', { name: 'Edit' }).click();
  const editor = focus.locator('.rz-blocks-focus__panel .ProseMirror');
  await editor.click();

  // The editor's items come first, the blocks' after them.
  await page.keyboard.press('Control+k');
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).locator('.rz-command-group__heading').first()).toHaveText('Text');
  await expect(line(page, 'Add', /^Paragraph$/)).toHaveCount(1);

  // The arrows move in the list, not in the layers, once the palette's search has the focus.
  await expect(dialog(page).locator('input')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(lines(page).nth(1)).toHaveAttribute('data-selected', '');
  await expect(row).toHaveClass(/rz-layers__row--selected/);

  // Escape closes the palette and nothing else.
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(focus).toBeVisible();

  // ⌘S from the editor saves.
  await editor.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' saved');
  await page.keyboard.press('Control+s');
  await expect
    .poll(async () => (await readSections(page, docId))[0].text.content[0].content[0].text)
    .toBe('Alpha saved');

  // Escape on a row steps back: the selection, then focus mode.
  await focus.getByRole('tab', { name: 'Layers' }).click();
  await row.click();
  await page.keyboard.press('Escape');
  await expect(focus).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(focus).toHaveCount(0);
});

test('⌘K in a "Create new" sheet lists one Save, which saves the sheet\'s document', async ({
  page,
  request
}) => {
  const docId = await createPage(request, 'Sheet commands');
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(panelUrl('pages', docId));
  await expect(page.locator('main')).toBeVisible();

  const tags = page.locator('fieldset[data-path="tags"]');
  await tags.getByRole('button', { name: /Create new/ }).click();
  const title = `Sheet target ${Date.now()}`;
  await page.locator('.rz-sheet-content input[name="title"]').fill(title);

  // Both documents offer Save: the palette lists the sheet's only
  await page.keyboard.press('Control+k');
  const palette = dialog(page).filter({ has: page.locator('.rz-command-palette__list') });
  await expect(palette).toBeVisible();
  await expect(line(page, 'Document', /^Save$/)).toHaveCount(1);
  await line(page, 'Document', /^Save$/).click();

  await expect(tags.locator('.rz-relation__item', { hasText: title })).toHaveCount(1);
  const response = await request.get(
    `${API_BASE_URL}/targets?where[title][equals]=${encodeURIComponent(title)}`,
    { headers: await signInSuperAdmin(request) }
  );
  expect(response.status()).toBe(200);
  expect((await response.json()).docs).toHaveLength(1);
});

test('⌘K in a "Create new" sheet does not offer the page\'s "Open the editor"', async ({
  page,
  request
}) => {
  const docId = await createPage(request, 'Sheet editor');
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(panelUrl('pages', docId));
  await expect(page.locator('main')).toBeVisible();

  // On the page, the line is there.
  await page.keyboard.press('Control+k');
  await expect(dialog(page)).toBeVisible();
  await expect(line(page, 'Document', /^Open the editor$/)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);

  // Over the sheet's document, which has no focus mode, it is not.
  const tags = page.locator('fieldset[data-path="tags"]');
  await tags.getByRole('button', { name: /Create new/ }).click();
  await expect(page.locator('.rz-sheet-content[data-state="open"]')).toBeVisible();
  await page.keyboard.press('Control+k');
  const palette = dialog(page).filter({ has: page.locator('.rz-command-palette__list') });
  await expect(palette).toBeVisible();
  await expect(line(page, 'Document', /^Save$/)).toHaveCount(1);
  await expect(line(page, 'Document', /^Open the editor$/)).toHaveCount(0);
});

test('⌘K in a "Create new" sheet opens the page\'s delete dialog over the sheet, and Escape closes the dialog alone', async ({
  page,
  request
}) => {
  const docId = await createPage(request, 'Sheet delete');
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(panelUrl('pages', docId));
  await expect(page.locator('main')).toBeVisible();

  const tags = page.locator('fieldset[data-path="tags"]');
  await tags.getByRole('button', { name: /Create new/ }).click();
  const sheet = page.locator('.rz-sheet-content[data-state="open"]');
  await expect(sheet).toBeVisible();

  // The page's Delete, from the sheet's palette
  await page.keyboard.press('Control+k');
  await line(page, 'Document', /^Delete the document$/).click();

  // The dialog is drawn over the sheet: the point at its centre is inside it
  const confirm = page.locator('.rz-dialog-content[data-state="open"]', {
    hasText: 'Delete Sheet delete'
  });
  await expect(confirm).toBeVisible();
  await expect
    .poll(() =>
      confirm.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return !!hit && element.contains(hit);
      })
    )
    .toBe(true);

  // Escape closes the dialog; the sheet stays, and so does the page
  await page.keyboard.press('Escape');
  await expect(confirm).toHaveCount(0);
  await expect(sheet).toBeVisible();
  expect((await page.request.get(`${API_BASE_URL}/pages/${docId}`)).status()).toBe(200);
});
