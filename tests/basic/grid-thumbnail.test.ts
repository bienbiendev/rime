import test, { expect } from '@playwright/test';
import { API_BASE_URL, loginAs, panelUrl, signIn } from '../util.js';

const PASSWORD = process.env.TESTS_ADMIN_PASSWORD || 'a&1Aa&1A';
const ADMIN_EMAIL = process.env.TESTS_ADMIN_EMAIL || 'admin@email.com';
const signInSuperAdmin = signIn(ADMIN_EMAIL, PASSWORD);

// `news` sets `panel.grid.thumbnail` to NewsDate.svelte, which shows `attributes.published`.
test('A grid card shows the thumbnail component of its collection', async ({ page, request }) => {
  const headers = await signInSuperAdmin(request);
  const run = Date.now();

  const created = await request.post(`${API_BASE_URL}/news`, {
    headers,
    data: {
      attributes: {
        title: `Grid thumbnail ${run}`,
        slug: `grid-thumbnail-${run}`,
        published: '2026-03-12T12:00:00.000Z'
      }
    }
  });
  expect(created.status()).toBe(200);
  const news = (await created.json()).doc;

  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.addInitScript(() => localStorage.setItem('collection.news.display', 'display_grid'));
  await page.goto(panelUrl('news'));

  const card = page.locator('.rz-grid-item', { hasText: `Grid thumbnail ${run}` });
  const thumbnail = card.locator('.rz-grid-item__thumb');
  await expect(thumbnail.locator('.rz-comp-news-date__day')).toHaveText('12');
  await expect(thumbnail.locator('.rz-comp-news-date__month')).toHaveText('Mar 2026');
  // The component stands in place of the collection icon
  await expect(thumbnail.locator('svg')).toHaveCount(0);

  await request.delete(`${API_BASE_URL}/news/${news.id}`, { headers });
});
