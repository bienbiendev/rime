import test, { expect } from '@playwright/test';
import { loginAs, panelPath, panelUrl } from '../util.js';

const PASSWORD = process.env.TESTS_ADMIN_PASSWORD || 'a&1Aa&1A';
const ADMIN_EMAIL = process.env.TESTS_ADMIN_EMAIL || 'admin@email.com';

test.beforeEach(async ({ page }) => {
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(panelUrl());
});

// The config sets `panel.components.widgets` to the same Widget.svelte twice: once with no
// placement, once at 'bottom-right'.
test('The dashboard shows each widget of the config in its corner', async ({ page }) => {
  const left = page.locator('.rz-dashboard__collections > *');
  await expect(left.first().locator('.rz-comp-widget')).toHaveText('A widget of the dashboard');

  const right = page.locator('.rz-dashboard__areas > *');
  await expect(right.last().locator('.rz-comp-widget')).toHaveText('A widget of the dashboard');

  await expect(page.locator('.rz-comp-widget')).toHaveCount(2);
});

test('A collection card offers a labelled button to create a document', async ({ page }) => {
  const card = page.locator('.rz-dashboard-card', {
    has: page.locator('.rz-dashboard-card__title', { hasText: 'News' })
  });
  const create = card.getByRole('link', { name: 'Create News' });
  await expect(create).toHaveText(/Create/);
  await expect(create).toHaveAttribute('href', panelPath('news', 'create'));
});

// The staff card always lists a document: the admin the suite signs in as. `users` is titled
// "Users" too, so the card is found by where its "View all" leads.
test('A collection card leads to its list from its title and from "View all"', async ({ page }) => {
  const viewAll = page.locator(`.rz-dashboard-collection__more[href="${panelPath('staff')}"]`);
  const card = page.locator('.rz-dashboard-card', { has: viewAll });

  await expect(viewAll).toHaveAccessibleName('View all Users');
  await expect(card.locator('.rz-dashboard-card__title a')).toHaveAttribute(
    'href',
    panelPath('staff')
  );
});
