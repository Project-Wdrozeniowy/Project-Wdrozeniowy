import { randomBytes } from 'node:crypto';
import { request as apiRequest } from '@playwright/test';
import {
  test,
  expect,
  gatewayURL,
  apiResponse,
  apiSignIn,
  csrfHeaders,
  signIn,
  signOutThroughMenu,
} from '../support/fixtures.js';

// PWDRZ-211: the owner makes and reverses a choice about the public analytics summary, against the
// real stack and the real backend (PWDRZ-210). Two accounts: A decides, B must never see A's state.
test('the owner enables and disables the public summary; another account sees none of it', async ({
  page,
  request,
  account,
}) => {
  const guest = await apiRequest.newContext();
  const other = await apiRequest.newContext();
  const summaryUrl = `${gatewayURL}/api/analytics/public/profiles/${account.username}/summary?period=7d`;
  const toggle = page.getByRole('switch', { name: 'Make my analytics summary public' });
  const save = page.getByRole('button', { name: 'Save changes', exact: true });
  const form = page.getByRole('form', { name: 'Public analytics summary' });

  try {
    // A has one public post, so the published counts are not all zero.
    const headers = await apiSignIn(request, account);
    const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
    const created = await request.post(`${gatewayURL}/api/forum/posts`, {
      headers,
      data: {
        title: `Visibility ${account.username}`,
        content: 'A post that the public summary counts.',
        categoryId: categories[0].id,
      },
    });
    expect(created.status()).toBe(201);

    // B is a second account that stays private.
    const second = `e2e_${randomBytes(10).toString('hex')}`;
    const secondAccount = {
      username: second,
      email: `${second}@example.test`,
      password: account.password,
    };
    expect(
      (
        await other.post(`${gatewayURL}/api/auth/register`, {
          headers: await csrfHeaders(other),
          data: secondAccount,
        })
      ).status()
    ).toBe(201);

    // Private by default: the page says so, explains before enabling, and the same URL is a 404.
    await signIn(page, account);
    await page.goto('/settings');
    await page.getByRole('link', { name: 'Privacy' }).click();
    await expect(page).toHaveURL(/\/settings\/privacy$/);
    await expect(form).toBeVisible();
    await expect(form.getByText('Currently private')).toBeVisible();
    await expect(toggle).not.toBeChecked();
    await expect(save).toBeDisabled();
    await expect(form).toContainText(
      'Anyone who opens it can see it, including visitors who are not signed in'
    );
    await expect(form).toContainText('the number of your public posts');
    await expect(form).toContainText('cannot be recalled');
    expect((await guest.get(summaryUrl)).status()).toBe(404);

    // Choosing is not saving: nothing changes on the server until Save.
    await toggle.check();
    await expect(form.getByText('Unsaved change')).toBeVisible();
    expect((await guest.get(summaryUrl)).status()).toBe(404);

    // Save: the server answers, the page reports it and shows what a visitor really gets.
    const saved = apiResponse(page, '/users/me/analytics-visibility', 'PUT');
    await save.click();
    expect((await saved).status()).toBe(200);
    await expect(page.getByRole('status').filter({ hasText: 'now public' })).toBeVisible();
    await expect(form.getByText('Currently public')).toBeVisible();
    const published = await guest.get(summaryUrl);
    expect(published.status()).toBe(200);
    const counts = (await published.json()) as { postCount: number; commentCount: number };
    expect(counts.postCount).toBe(1);
    const preview = form.getByRole('group', { name: 'What visitors see now' });
    await expect(preview.getByText('Public posts').locator('..')).toContainText(
      String(counts.postCount)
    );

    // Reload: the form follows the server.
    await page.reload();
    await expect(toggle).toBeChecked();
    await expect(form.getByText('Currently public')).toBeVisible();

    // The other account never sees A's choice, also when it takes over the browser.
    await signOutThroughMenu(page);
    await signIn(page, secondAccount);
    await page.goto('/settings/privacy');
    await expect(form.getByText('Currently private')).toBeVisible();
    await expect(toggle).not.toBeChecked();
    await expect(form.getByRole('group', { name: 'What visitors see now' })).toHaveCount(0);
    await signOutThroughMenu(page);

    // Back as A: disable. The same URL is denied at once, own analytics stays available.
    await signIn(page, account);
    await page.goto('/settings/privacy');
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    const disabled = apiResponse(page, '/users/me/analytics-visibility', 'PUT');
    await save.click();
    expect((await disabled).status()).toBe(200);
    await expect(form.getByText('Currently private')).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'now private' })).toBeVisible();
    await expect(form.getByRole('group', { name: 'What visitors see now' })).toHaveCount(0);
    expect((await guest.get(summaryUrl)).status()).toBe(404);
    expect((await request.get(`${gatewayURL}/api/analytics/me`)).status()).toBe(200);

    // Reload: still private; the choice survives.
    await page.reload();
    await expect(toggle).not.toBeChecked();
  } finally {
    await guest.dispose();
    await other.dispose();
  }
});

test('the privacy section works by keyboard and fits 320 and 390 px', async ({ page, account }) => {
  await signIn(page, account);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/settings/privacy');
    await expect(page.getByRole('form', { name: 'Public analytics summary' })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow, `no horizontal scroll at ${width}px`).toBeLessThanOrEqual(0);
  }

  const toggle = page.getByRole('switch', { name: 'Make my analytics summary public' });
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(toggle).toBeChecked();
  const saved = apiResponse(page, '/users/me/analytics-visibility', 'PUT');
  await page.getByRole('button', { name: 'Save changes', exact: true }).focus();
  await page.keyboard.press('Enter');
  expect((await saved).status()).toBe(200);
  await expect(page.getByRole('status').filter({ hasText: 'now public' })).toBeVisible();
});
