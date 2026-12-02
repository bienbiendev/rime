import test, { expect, type Page } from '@playwright/test';
import { API_BASE_URL, loginAs, panelUrl, signIn } from '../util.js';

const PASSWORD = process.env.TESTS_ADMIN_PASSWORD || 'a&1Aa&1A';
const ADMIN_EMAIL = process.env.TESTS_ADMIN_EMAIL || 'admin@email.com';

/**
 * The `accordions` fixture: groups folded to their name alone, `preview(false)`. Those that follow
 * each other make an accordion, joined into one block, one group open at a time. A text field ends
 * one, a group hidden by its condition is left out, a group with a render stays alone.
 */

// The tests open the document the first test creates: one failing skips the rest
test.describe.configure({ mode: 'serial' });

let documentUrl: string;

/** A group's card, by its label. The fixture nests no group in another. */
const card = (page: Page, label: string) =>
  page.locator('.rz-group-field__wrapper', {
    has: page.locator('.rz-group-field__title', { hasText: new RegExp(`^${label}$`) })
  });

/** The card's head: it opens and folds the group, or opens focus mode on a group with a render. */
const trigger = (page: Page, label: string) =>
  card(page, label).locator('.rz-group-field__trigger');

test('Should create a document with bare groups', async ({ request }) => {
  const headers = await signIn(ADMIN_EMAIL, PASSWORD)(request);
  const created = await request.post(`${API_BASE_URL}/accordions`, {
    headers,
    data: {
      title: 'Groups',
      seo: { metaTitle: 'Meta' },
      social: { handle: '@rime' },
      summary: 'Short',
      links: { url: 'https://rime.test' },
      footer: { note: 'Bye' }
    }
  });
  expect(created.status()).toBe(200);
  documentUrl = panelUrl('accordions', (await created.json()).doc.id);
});

test('Groups that follow each other make one accordion; a text field ends it, a render stays alone', async ({
  page
}) => {
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(documentUrl);

  // Folded, every group shows its name alone, the card with a render too
  for (const label of ['Seo', 'Social', 'Links', 'Footer']) {
    await expect(card(page, label)).toBeVisible();
  }
  await expect(page.locator('.rz-group-field__preview')).toHaveCount(0);

  // Press is hidden by its condition: Seo and Social are the accordion's ends
  await expect(card(page, 'Press')).toBeHidden();
  await expect(card(page, 'Seo')).toHaveAttribute('data-accordion', 'first');
  await expect(card(page, 'Social')).toHaveAttribute('data-accordion', 'last');

  // Joined: Social starts on Seo's bottom edge, the two sharing one hairline
  const seo = (await card(page, 'Seo').boundingBox())!;
  const social = (await card(page, 'Social').boundingBox())!;
  expect(Math.abs(social.y - (seo.y + seo.height))).toBeLessThanOrEqual(1);
  // One card draws that hairline: folded, Social cuts its top edge
  await expect(card(page, 'Social')).toHaveAttribute('data-cut', 'top');
  await expect(card(page, 'Seo')).not.toHaveAttribute('data-cut');

  // After the summary, Links is alone, and so is Footer, which has a render
  await expect(card(page, 'Links')).not.toHaveAttribute('data-accordion');
  await expect(card(page, 'Footer')).not.toHaveAttribute('data-accordion');
  await expect(trigger(page, 'Footer')).toHaveAttribute('data-focus-open', 'footer');
});

test('A group shown by its condition takes its place in the accordion', async ({ page }) => {
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(documentUrl);

  await page.locator('input[name="title"]').fill('Press');
  await expect(card(page, 'Press')).toBeVisible();
  await expect(card(page, 'Seo')).toHaveAttribute('data-accordion', 'first');
  await expect(card(page, 'Press')).toHaveAttribute('data-accordion', 'middle');
  await expect(card(page, 'Social')).toHaveAttribute('data-accordion', 'last');

  await page.locator('input[name="title"]').fill('Groups');
  await expect(card(page, 'Press')).toBeHidden();
  await expect(card(page, 'Social')).toHaveAttribute('data-accordion', 'last');
});

test('Opening a group folds the others of its accordion, not those of another', async ({
  page
}) => {
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(documentUrl);

  await trigger(page, 'Seo').click();
  await expect(trigger(page, 'Seo')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('input[name="seo.metaTitle"]')).toHaveValue('Meta');

  await trigger(page, 'Links').click();
  await expect(trigger(page, 'Links')).toHaveAttribute('aria-expanded', 'true');
  await expect(trigger(page, 'Seo')).toHaveAttribute('aria-expanded', 'true');

  await trigger(page, 'Social').click();
  await expect(trigger(page, 'Social')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('input[name="social.handle"]')).toHaveValue('@rime');
  await expect(trigger(page, 'Seo')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('input[name="seo.metaTitle"]')).toHaveCount(0);
  await expect(trigger(page, 'Links')).toHaveAttribute('aria-expanded', 'true');
  // Open, Social cuts nothing: Seo, folded above it, cuts its bottom edge instead
  await expect(card(page, 'Social')).not.toHaveAttribute('data-cut');
  await expect(card(page, 'Seo')).toHaveAttribute('data-cut', 'bottom');

  // The browser remembers the open ones
  await page.reload();
  await expect(trigger(page, 'Social')).toHaveAttribute('aria-expanded', 'true');
  await expect(trigger(page, 'Seo')).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger(page, 'Links')).toHaveAttribute('aria-expanded', 'true');
});

test('Two groups of an accordion remembered open: the second loads folded', async ({ page }) => {
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(documentUrl);

  // A group's open state is kept under `group-` and the names of its fields
  await page.evaluate(() => {
    localStorage.setItem('group-metaTitle', 'true');
    localStorage.setItem('group-handle', 'true');
  });
  await page.reload();

  await expect(trigger(page, 'Seo')).toHaveAttribute('aria-expanded', 'true');
  await expect(trigger(page, 'Social')).toHaveAttribute('aria-expanded', 'false');
});
