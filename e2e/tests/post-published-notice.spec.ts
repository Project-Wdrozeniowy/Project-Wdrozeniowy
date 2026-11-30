import type { Locator, Page } from '@playwright/test';
import { test, expect, signIn } from '../support/fixtures.js';

// PWDRZ-101 follow-up: publishing a post closes the dialog by itself, and a notice outside it says so
// for five seconds, with a cross to dismiss it at once and a "View post" button. The notice is the
// app's own toast, so it is looked for by its text.

const NOTICE_TEXT = 'Post published!';

async function publishThroughDialog(page: Page, title: string) {
  await page.goto('/forum');
  const create = page.getByRole('button', { name: 'Create Post', exact: true });
  await create.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: /^Title/ }).fill(title);
  await dialog.getByRole('combobox', { name: /^Category/ }).selectOption({ label: 'AI / Tech' });
  await dialog
    .getByRole('textbox', { name: /^Body/ })
    .fill('A post published to look at its notice.');
  const published = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/forum/posts' &&
      response.request().method() === 'POST'
  );
  await dialog.getByRole('button', { name: 'Publish post', exact: true }).click();
  expect((await published).status()).toBe(201);
  return { dialog, create };
}

const noticeOf = (page: Page): Locator =>
  page.locator('[data-sonner-toast]').filter({ hasText: NOTICE_TEXT });

test('publishing closes the dialog by itself and shows a notice that goes away after five seconds', async ({
  page,
  account,
}, testInfo) => {
  await signIn(page, account);

  const { dialog, create } = await publishThroughDialog(page, `Notice timed ${account.username}`);

  // No click on Close: the dialog is gone, the focus is back on the button that opened it, and the
  // notice says what happened, and offers the post.
  await expect(dialog).toHaveCount(0);
  await expect(create).toBeFocused();
  const notice = noticeOf(page);
  await expect(notice).toBeVisible();
  // Taken at once, before anything else is looked at, so the time is not measured from later.
  const shownAt = Date.now();
  await expect(notice).toContainText('Your post is now live and visible to the community.');
  await expect(notice.getByRole('button', { name: 'View post' })).toBeVisible();
  await expect(notice.getByRole('button', { name: 'Close toast' })).toBeVisible();
  await testInfo.attach('notice.png', { body: await page.screenshot(), contentType: 'image/png' });

  // It stays about five seconds (and leaves with its exit animation), not for ever: the bounds are wide
  // enough for a slow runner, and far from the four seconds of the other toasts and from "never".
  await expect(notice).toBeHidden({ timeout: 12_000 });
  const stayed = Date.now() - shownAt;
  expect(stayed).toBeGreaterThanOrEqual(4300);
  expect(stayed).toBeLessThan(9000);

  // The next dialog starts empty.
  await create.click();
  await expect(page.getByRole('textbox', { name: /^Title/ })).toHaveValue('');
});

test('the cross dismisses the notice at once', async ({ page, account }) => {
  await signIn(page, account);
  await publishThroughDialog(page, `Notice cross ${account.username}`);
  const notice = noticeOf(page);
  await expect(notice).toBeVisible();

  const closedAt = Date.now();
  await notice.getByRole('button', { name: 'Close toast' }).click();

  await expect(notice).toBeHidden({ timeout: 3000 });
  expect(Date.now() - closedAt).toBeLessThan(3000);
});

test('"View post" opens the post that was just published', async ({ page, account }) => {
  await signIn(page, account);
  const title = `Notice view ${account.username}`;
  await publishThroughDialog(page, title);

  await noticeOf(page).getByRole('button', { name: 'View post' }).click();

  await expect(page).toHaveURL(/\/forum\/[^/]+$/);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
});

test('the notice waits while the pointer is over it', async ({ page, account }) => {
  await signIn(page, account);
  await publishThroughDialog(page, `Notice paused ${account.username}`);
  const notice = noticeOf(page);
  await expect(notice).toBeVisible();

  // It is still there well after the five seconds, and goes once the pointer leaves. (A notice
  // that only holds the keyboard focus is not kept: see the frontend guide.)
  await notice.hover();
  await page.waitForTimeout(6500);
  await expect(notice).toBeVisible();
  await page.mouse.move(5, 5);
  await expect(notice).toBeHidden({ timeout: 10_000 });
});
