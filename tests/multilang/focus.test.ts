import test, { expect } from '@playwright/test';
import { loginAs, panelUrl } from '../util.js';

const PASSWORD = process.env.TESTS_ADMIN_PASSWORD || 'a&1Aa&1A';
const ADMIN_EMAIL = process.env.TESTS_ADMIN_EMAIL || 'admin@email.com';

// Wide enough for focus mode's panel column.
test.use({ viewport: { width: 1600, height: 900 } });

/**
 * The focus mode of the `infos` area: its stage holds one group, `social`, and no list. The panel
 * speaks French: Calques, Inspecteur, Blocs.
 */

test('A stage with no list offers no Blocks tab, and "/" adds nothing, the group selected or not', async ({
  page
}) => {
  await loginAs(page, ADMIN_EMAIL, PASSWORD);
  await page.goto(`${panelUrl('infos')}?focus=`);

  const focus = page.locator('.rz-focus');
  const panel = focus.locator('.rz-focus__panel');
  const tab = (name: string) => panel.getByRole('tab', { name });
  const dialog = page.locator('[role="dialog"][data-state="open"]');
  const social = focus.locator('.rz-focus__renders > .rz-renders__item[data-path="social"]');

  // Nothing selected: the panel rests on Layers, with no Blocks tab, and "/" opens no picker. The
  // group's render draws its handle, empty here: it is counted, not seen.
  await expect(social).toHaveCount(1);
  await expect(tab('Calques')).toHaveAttribute('data-state', 'active');
  await expect(tab('Blocs')).toHaveCount(0);
  await page.keyboard.press('/');
  await expect(dialog).toHaveCount(0);

  // The group selected, which holds no list: still nothing to add.
  await page.locator('.rz-layers__item[data-path="social"] > .rz-layers__row').click();
  await expect(social).toHaveAttribute('data-selected', '');
  await expect(tab('Blocs')).toHaveCount(0);
  await page.keyboard.press('/');
  await expect(dialog).toHaveCount(0);

  // Its fields, then back to nothing selected: the panel turns to Layers, not to Blocks.
  await tab('Inspecteur').click();
  await expect(panel.locator('input[name="social.handle"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tab('Calques')).toHaveAttribute('data-state', 'active');
});
