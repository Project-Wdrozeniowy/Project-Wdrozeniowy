import { test, expect, signIn } from '../support/fixtures.js';

// PWDRZ-163: the core journey by keyboard on the real stack, and dated values in a real table.

test('a member skips the header, publishes by keyboard and reads dated values from a table', async ({
  page,
  account,
}) => {
  await page.goto('/login');
  await expect(page).toHaveTitle('Sign in · Orbita');
  await expect(page.getByRole('main')).toHaveCount(1);
  await signIn(page, account);

  await page.goto('/forum');
  await expect(page).toHaveTitle('Forum · Orbita');
  const skip = page.getByRole('link', { name: 'Skip to main content' });
  await skip.focus();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();

  await page.getByRole('button', { name: /Create Post/ }).press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Create a post' });
  await expect(dialog.getByLabel('Title')).toBeFocused();
  const title = `Keyboard ${account.username}`;
  await page.keyboard.type(title);
  const category = dialog.getByLabel('Category');
  await expect(category.getByRole('option', { name: 'Gaming' })).toBeAttached();
  await page.keyboard.press('Tab');
  // A native select takes typed letters.
  await page.keyboard.type('Gaming');
  await expect(category.locator('option:checked')).toHaveText('Gaming');
  await page.keyboard.press('Tab');
  await dialog.getByLabel('Body').focus();
  await page.keyboard.type('Written without a mouse.');
  await page.keyboard.press('Tab');
  await expect(dialog.getByLabel('Tags')).toBeFocused();
  await expect(dialog.getByLabel('Tags').locator('..')).toHaveCSS('outline-style', 'solid');
  await dialog.getByRole('button', { name: 'Publish post' }).press('Enter');
  await expect(page.getByRole('link', { name: title, exact: true })).toBeVisible();

  await page.goto('/dashboard');
  await expect(page).toHaveTitle('Analytics · Orbita');
  await page.getByRole('button', { name: 'Data table', exact: true }).press('Enter');
  const table = page.getByRole('table', { name: /Posts per day/ });
  await expect(table.getByRole('columnheader', { name: 'Date (UTC)' })).toBeVisible();
  await expect(table.getByRole('rowheader').first()).toHaveText(/\w{3} \d{1,2}, \d{4}/);
});
