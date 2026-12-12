import { randomBytes } from 'node:crypto';
import { request as apiRequest, type APIRequestContext } from '@playwright/test';
import {
  test,
  expect,
  gatewayURL,
  apiSignIn,
  csrfHeaders,
  signIn,
  signOutThroughMenu,
  type Identity,
} from '../support/fixtures.js';

// PWDRZ-214: the Comments tab of the profile on the real stack.

async function newMember(context: APIRequestContext): Promise<Identity> {
  const username = `e2e_${randomBytes(10).toString('hex')}`;
  const identity = { username, email: `${username}@example.test`, password: 'E2ePassword123!' };
  const registered = await context.post(`${gatewayURL}/api/auth/register`, {
    headers: await csrfHeaders(context),
    data: identity,
  });
  expect(registered.status()).toBe(201);
  return identity;
}

async function publish(
  context: APIRequestContext,
  headers: Record<string, string>,
  title: string
): Promise<string> {
  const categories = await (await context.get(`${gatewayURL}/api/forum/categories`)).json();
  const created = await context.post(`${gatewayURL}/api/forum/posts`, {
    headers,
    data: { title, content: 'A discussion to revisit.', categoryId: categories[0].id },
  });
  expect(created.status()).toBe(201);
  return (await created.json()).slug;
}

async function write(
  context: APIRequestContext,
  headers: Record<string, string>,
  slug: string,
  content: string
): Promise<number> {
  const created = await context.post(`${gatewayURL}/api/forum/posts/${slug}/comments`, {
    headers,
    data: { content },
  });
  expect(created.status()).toBe(201);
  return (await created.json()).id;
}

test('a member pages through their comments, opens one deep in a thread, and loses nothing to another account', async ({
  page,
  request,
  account,
}) => {
  const other = await apiRequest.newContext();
  try {
    const stranger = await newMember(other);
    const theirs = await apiSignIn(other, stranger);
    const mine = await apiSignIn(request, account);
    const gone = `Removed ${account.username}`;
    const kept = `Kept ${account.username}`;
    const goneSlug = await publish(other, theirs, gone);
    await write(request, mine, goneSlug, 'On a post that goes away.');
    const keptSlug = await publish(other, theirs, kept);
    let newest = 0;
    // 21 top-level comments: a thread page holds 20, oldest first, so the newest is on the second.
    for (let number = 1; number <= 21; number += 1) {
      newest = await write(request, mine, keptSlug, `Remark number ${number}.`);
    }
    const removed = await other.delete(`${gatewayURL}/api/forum/posts/${goneSlug}`, {
      headers: theirs,
    });
    expect(removed.status()).toBe(204);

    await signIn(page, account);
    await page.goto('/profile');
    await page.getByRole('link', { name: 'Comments', exact: true }).click();
    await expect(page).toHaveURL(/\/profile\?tab=comments$/);
    const list = page.getByRole('region', { name: 'Comments' });
    await expect(list.getByText('22 comments')).toBeVisible();
    await expect(list.getByRole('article')).toHaveCount(10);
    await list.getByRole('button', { name: 'Load more' }).click();
    await expect(list.getByRole('article')).toHaveCount(20);
    await list.getByRole('button', { name: 'Load more' }).click();
    await expect(list.getByRole('article')).toHaveCount(22);
    await expect(list.getByRole('button', { name: 'Load more' })).toHaveCount(0);

    const unavailable = list.getByRole('article').filter({ hasText: 'On a post that goes away.' });
    await expect(unavailable.getByText('The post is no longer available.')).toBeVisible();
    await expect(unavailable.getByRole('link')).toHaveCount(0);
    await expect(list).not.toContainText(gone);

    await page.reload();
    await expect(list.getByRole('article')).toHaveCount(10);
    await list.getByRole('article').first().getByRole('link', { name: kept }).click();
    await expect(page).toHaveURL(new RegExp(`/forum/${keptSlug}#comment-${newest}$`));
    const target = page.locator(`#comment-${newest}`);
    await expect(target).toBeFocused();
    await expect(target).toBeInViewport();
    await expect(target).toContainText('Remark number 21.');

    // Deleting it in the thread takes it out of the list.
    await target.getByRole('button', { name: 'Delete' }).click();
    await expect(target).toContainText('[comment deleted]');
    await page.goto('/profile?tab=comments');
    await expect(list.getByText('21 comments')).toBeVisible();
    await expect(list).not.toContainText('Remark number 21.');

    await signOutThroughMenu(page);
    await signIn(page, stranger);
    await page.goto('/profile?tab=comments');
    await expect(list.getByText('You have not written a comment yet.')).toBeVisible();
    await expect(page.getByText('Remark number')).toHaveCount(0);
  } finally {
    await other.dispose();
  }
});

test('the Comments tab recovers from a failed read, works by keyboard and fits 320 and 390 px', async ({
  page,
  request,
  account,
}) => {
  const mine = await apiSignIn(request, account);
  const title = `A rather long discussion title that has to wrap ${account.username}`;
  const slug = await publish(request, mine, title);
  const id = await write(request, mine, slug, `Unbroken-${'x'.repeat(200)}`);
  await signIn(page, account);

  const list = page.getByRole('region', { name: 'Comments' });
  // The network drops the request once; nothing is mocked as a success.
  await page.route('**/api/users/me/comments**', (route) => route.abort(), { times: 1 });
  await page.goto('/profile?tab=comments');
  await expect(list.getByRole('alert')).toContainText('We could not load your comments.');
  await list.getByRole('button', { name: 'Try again' }).click();
  await expect(list.getByRole('article')).toHaveCount(1);

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 720 });
    await expect(list.getByRole('article')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    ).toBeLessThanOrEqual(0);
  }

  const link = list.getByRole('link', { name: title });
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator(`#comment-${id}`)).toBeFocused();
});
