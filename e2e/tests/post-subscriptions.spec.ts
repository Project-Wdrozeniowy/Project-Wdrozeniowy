import { randomBytes } from 'node:crypto';
import type { APIRequestContext, Browser, Page } from '@playwright/test';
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

type Listed = { content: Array<{ slug: string; title: string }>; totalElements: number };
type Notification = {
  type: string;
  senderUsername: string | null;
  destination: { available: boolean; postSlug: string | null } | null;
};

// PWDRZ-188: a member follows a discussion, finds it again in the profile's Subscriptions section
// (10 shown) and on the page of all of them, and a real comment on a followed post reaches the
// follower's REST notifications (no WebSocket involved). What is shown is compared with the API's
// own list (`GET /users/me/subscriptions`), never with constants.

const subscriptionPath = (slug: string) => `/api/forum/posts/${slug}/subscription`;
const listPath = '/api/users/me/subscriptions';

async function newMember(
  browser: Browser
): Promise<{ identity: Identity; api: APIRequestContext }> {
  const username = `e2e_${randomBytes(10).toString('hex')}`;
  const identity = { username, email: `${username}@example.test`, password: 'E2ePassword123!' };
  const context = await browser.newContext();
  const registered = await context.request.post(`${gatewayURL}/api/auth/register`, {
    headers: await csrfHeaders(context.request),
    data: identity,
  });
  expect(registered.status()).toBe(201);
  return { identity, api: context.request };
}

async function publish(request: APIRequestContext, headers: Record<string, string>, title: string) {
  const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
  const created = await request.post(`${gatewayURL}/api/forum/posts`, {
    headers,
    data: { title, content: 'A discussion to follow.', categoryId: categories[0].id },
  });
  expect(created.status()).toBe(201);
  return (await created.json()).slug as string;
}

const mine = async (request: APIRequestContext, size = 50) =>
  (await (await request.get(`${gatewayURL}${listPath}?page=0&size=${size}`)).json()) as Listed;

const subscribed = (page: Page, slug: string, method: 'PUT' | 'DELETE') =>
  page.waitForResponse(
    (response) =>
      response.request().method() === method &&
      new URL(response.url()).pathname === subscriptionPath(slug)
  );

test('a member follows a discussion, keeps it after a reload, and sees it only in their own list', async ({
  page,
  request,
  account,
  browser,
}, testInfo) => {
  // An author's post, and a member who reads it.
  const authorHeaders = await apiSignIn(request, account);
  const title = `Followed ${account.username}`;
  const slug = await publish(request, authorHeaders, title);
  const { identity: reader, api: readerApi } = await newMember(browser);
  const readerHeaders = await apiSignIn(readerApi, reader);

  // A guest is sent to sign in, and nothing is sent to the server.
  const guestCalls: string[] = [];
  page.on('request', (call) => {
    if (new URL(call.url()).pathname === subscriptionPath(slug)) guestCalls.push(call.method());
  });
  await page.goto(`/forum/${slug}`);
  await page.getByRole('button', { name: 'Subscribe', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(guestCalls).toEqual([]);

  // The member subscribes by keyboard, with one request, and the state is the server's.
  await signIn(page, reader);
  await page.goto(`/forum/${slug}`);
  const button = page.getByRole('button', { name: 'Subscribe', exact: true });
  await button.focus();
  const put = subscribed(page, slug, 'PUT');
  await page.keyboard.press('Enter');
  expect((await put).status()).toBe(204);
  await expect(page.getByRole('button', { name: 'Subscribed', exact: true })).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: 'You will be notified' })).toBeAttached();
  let listed = await mine(readerApi);
  expect(listed.content.map((post) => post.slug)).toEqual([slug]);
  await testInfo.attach('subscriptions-after-subscribe.json', {
    body: JSON.stringify(listed, null, 2),
    contentType: 'application/json',
  });

  // It survives a reload, and a repeat of the same action cannot duplicate the row.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Subscribed', exact: true })).toBeVisible();
  for (let attempt = 0; attempt < 3; attempt++) {
    const repeat = await readerApi.put(`${gatewayURL}${subscriptionPath(slug)}`, {
      headers: readerHeaders,
    });
    expect(repeat.status()).toBe(204);
  }
  listed = await mine(readerApi);
  expect(listed.totalElements).toBe(1);
  expect(listed.content).toHaveLength(1);

  // The profile section lists it and the title opens the post.
  await page.goto('/profile?tab=subscriptions');
  const section = page.getByRole('region', { name: 'Subscriptions' });
  await expect(section.getByText('1 subscription', { exact: true })).toBeVisible();
  await section.getByRole('link', { name: title, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/forum/${slug}$`));

  // Another account sees only its own list, and nothing of this one.
  const { identity: other, api: otherApi } = await newMember(browser);
  await apiSignIn(otherApi, other);
  expect((await mine(otherApi)).totalElements).toBe(0);
  await signOutThroughMenu(page);
  await signIn(page, other);
  await page.goto('/profile?tab=subscriptions');
  await expect(
    page
      .getByRole('region', { name: 'Subscriptions' })
      .getByText('You are not subscribed to any discussion yet.')
  ).toBeVisible();
  await expect(page.locator('body')).not.toContainText(title);
  await page.goto(`/forum/${slug}`);
  await expect(page.getByRole('button', { name: 'Subscribe', exact: true })).toBeVisible();
});

test('the profile shows 10, the page lists all of them in pages, and unsubscribing updates both', async ({
  page,
  request,
  account,
  browser,
}) => {
  const authorHeaders = await apiSignIn(request, account);
  const { identity: reader, api: readerApi } = await newMember(browser);
  const readerHeaders = await apiSignIn(readerApi, reader);
  const slugs: string[] = [];
  for (let index = 0; index < 22; index++) {
    const slug = await publish(request, authorHeaders, `Many ${index} ${account.username}`);
    slugs.push(slug);
    expect(
      (
        await readerApi.put(`${gatewayURL}${subscriptionPath(slug)}`, { headers: readerHeaders })
      ).status()
    ).toBe(204);
  }
  const ten = await mine(readerApi, 10);
  expect(ten.totalElements).toBe(22);
  await signIn(page, reader);

  // The section: the 10 most recent, with the count and the link to all of them.
  const listRequests: string[] = [];
  page.on('request', (call) => {
    const url = new URL(call.url());
    if (url.pathname === listPath) listRequests.push(url.search);
  });
  await page.goto('/profile?tab=subscriptions');
  const section = page.getByRole('region', { name: 'Subscriptions' });
  await expect(section.getByText('22 subscriptions', { exact: true })).toBeVisible();
  await expect(section.getByRole('article')).toHaveCount(10);
  for (const [index, post] of ten.content.entries()) {
    await expect(section.getByRole('article').nth(index).getByRole('heading')).toHaveText(
      post.title
    );
  }
  await expect(section.getByRole('button', { name: 'Load more' })).toHaveCount(0);
  expect(listRequests).toEqual(['?page=0&size=10']);

  // The page of all: 20, then the rest by "Load more".
  await section.getByRole('link', { name: 'View all subscriptions' }).click();
  await expect(page).toHaveURL(/\/subscriptions$/);
  await expect(page.getByRole('heading', { level: 1, name: 'My subscriptions' })).toBeVisible();
  const all = page.getByRole('region', { name: 'All subscriptions' });
  await expect(all.getByRole('article')).toHaveCount(20);
  await all.getByRole('button', { name: 'Load more' }).click();
  await expect(all.getByRole('article')).toHaveCount(22);
  await expect(all.getByRole('button', { name: 'Load more' })).toHaveCount(0);
  const twenty = await mine(readerApi, 20);
  for (const [index, post] of twenty.content.entries()) {
    await expect(all.getByRole('article').nth(index).getByRole('heading')).toHaveText(post.title);
  }

  // Unsubscribe from the page: one DELETE, the row and the count go, the focus stays on the list.
  const target = all.getByRole('article').first().getByRole('heading');
  const targetTitle = (await target.innerText()).trim();
  const slug = twenty.content[0].slug;
  const del = subscribed(page, slug, 'DELETE');
  await all.getByRole('button', { name: `Unsubscribe from ${targetTitle}` }).click();
  expect((await del).status()).toBe(204);
  await expect(all.getByText('21 subscriptions', { exact: true })).toBeVisible();
  await expect(all.getByRole('link', { name: targetTitle, exact: true })).toHaveCount(0);
  await expect(all).toBeFocused();
  expect((await mine(readerApi)).totalElements).toBe(21);

  // The post page, the profile section and the API agree.
  await page.goto(`/forum/${slug}`);
  await expect(page.getByRole('button', { name: 'Subscribe', exact: true })).toBeVisible();
  await page.goto('/profile?tab=subscriptions');
  await expect(
    page
      .getByRole('region', { name: 'Subscriptions' })
      .getByText('21 subscriptions', { exact: true })
  ).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Subscriptions' })
      .getByRole('link', { name: targetTitle, exact: true })
  ).toHaveCount(0);
});

test('a real comment on a followed post reaches the follower REST notifications, and nobody else', async ({
  page,
  request,
  account,
  browser,
}, testInfo) => {
  const authorHeaders = await apiSignIn(request, account);
  const slug = await publish(request, authorHeaders, `Notify ${account.username}`);
  const { identity: follower, api: followerApi } = await newMember(browser);
  await apiSignIn(followerApi, follower);
  const { identity: bystander, api: bystanderApi } = await newMember(browser);
  await apiSignIn(bystanderApi, bystander);

  // The follower subscribes in the browser; the bystander does not.
  await signIn(page, follower);
  await page.goto(`/forum/${slug}`);
  const put = subscribed(page, slug, 'PUT');
  await page.getByRole('button', { name: 'Subscribe', exact: true }).click();
  expect((await put).status()).toBe(204);

  // The author writes a real comment.
  const comment = await request.post(`${gatewayURL}/api/forum/posts/${slug}/comments`, {
    headers: authorHeaders,
    data: { content: 'A comment for the followers.' },
  });
  expect(comment.status()).toBe(201);

  // Found in the follower's REST notifications, pointing at this post, from the author.
  const read = async (api: APIRequestContext) =>
    (
      (await (await api.get(`${gatewayURL}/api/notifications`)).json()) as {
        content: Notification[];
      }
    ).content;
  await expect
    .poll(
      async () =>
        (await read(followerApi)).filter((entry) => entry.type === 'COMMENT_ON_POST').length
    )
    .toBe(1);
  const [found] = (await read(followerApi)).filter((entry) => entry.type === 'COMMENT_ON_POST');
  expect(found.senderUsername).toBe(account.username);
  expect(found.destination).toMatchObject({ available: true, postSlug: slug });
  await testInfo.attach('follower-notifications.json', {
    body: JSON.stringify(await read(followerApi), null, 2),
    contentType: 'application/json',
  });
  // Neither the author (their own comment) nor an account that did not subscribe is told.
  expect((await read(bystanderApi)).filter((entry) => entry.type === 'COMMENT_ON_POST')).toEqual(
    []
  );
  expect((await read(request)).filter((entry) => entry.type === 'COMMENT_ON_POST')).toEqual([]);

  // The notification center leads back to the discussion.
  await page.goto('/notifications');
  await expect(page.getByText('New comment').first()).toBeVisible();
  await page
    .getByRole('link', { name: /open|view/i })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/forum/${slug}`));

  // After unsubscribing, the next comment notifies no one.
  await page.getByRole('button', { name: 'Subscribed', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Subscribe', exact: true })).toBeVisible();
  const second = await request.post(`${gatewayURL}/api/forum/posts/${slug}/comments`, {
    headers: authorHeaders,
    data: { content: 'Another comment, after the unsubscribe.' },
  });
  expect(second.status()).toBe(201);
  expect(
    (await read(followerApi)).filter((entry) => entry.type === 'COMMENT_ON_POST')
  ).toHaveLength(1);
});

test('an unavailable post leaves the list, and a failed change says so in fixed words', async ({
  page,
  request,
  account,
  browser,
}) => {
  const authorHeaders = await apiSignIn(request, account);
  const keep = await publish(request, authorHeaders, `Kept ${account.username}`);
  const gone = await publish(request, authorHeaders, `Gone ${account.username}`);
  const { identity: reader, api: readerApi } = await newMember(browser);
  const readerHeaders = await apiSignIn(readerApi, reader);
  for (const slug of [keep, gone]) {
    expect(
      (
        await readerApi.put(`${gatewayURL}${subscriptionPath(slug)}`, { headers: readerHeaders })
      ).status()
    ).toBe(204);
  }
  expect((await mine(readerApi)).totalElements).toBe(2);

  // The author deletes one: it is not listed for the follower any more.
  expect(
    (
      await request.delete(`${gatewayURL}/api/forum/posts/${gone}`, { headers: authorHeaders })
    ).status()
  ).toBe(204);
  const afterDelete = await mine(readerApi);
  expect(afterDelete.content.map((post) => post.slug)).toEqual([keep]);

  await signIn(page, reader);
  await page.goto('/profile?tab=subscriptions');
  const section = page.getByRole('region', { name: 'Subscriptions' });
  await expect(section.getByText('1 subscription', { exact: true })).toBeVisible();
  await expect(section.getByRole('article')).toHaveCount(1);

  // A failing gateway: a fixed message, no server text, and the row stays.
  await page.route(`**${subscriptionPath(keep)}`, (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ status: 500, detail: 'PSQLException secret-host:5432' }),
    })
  );
  await section.getByRole('button', { name: /^Unsubscribe from Kept/ }).click();
  await expect(
    page.getByText('We could not update your subscription. Please try again.')
  ).toBeVisible();
  await expect(page.locator('body')).not.toContainText('PSQLException');
  await expect(section.getByRole('article')).toHaveCount(1);
  await page.unroute(`**${subscriptionPath(keep)}`);

  // A post that went away under an open page: the click says so and the page is refreshed.
  await page.goto(`/forum/${keep}`);
  await expect(page.getByRole('button', { name: 'Subscribed', exact: true })).toBeVisible();
  expect(
    (
      await request.delete(`${gatewayURL}/api/forum/posts/${keep}`, { headers: authorHeaders })
    ).status()
  ).toBe(204);
  await page.getByRole('button', { name: 'Subscribed', exact: true }).click();
  await expect(
    page.getByText('This discussion is no longer available. The lists were refreshed.')
  ).toBeVisible();
});

test('the pages fit narrow screens in both themes', async ({
  page,
  request,
  account,
  browser,
}, testInfo) => {
  const authorHeaders = await apiSignIn(request, account);
  const { identity: reader, api: readerApi } = await newMember(browser);
  const readerHeaders = await apiSignIn(readerApi, reader);
  const slug = await publish(
    request,
    authorHeaders,
    `Narrow ${'W'.repeat(90)} ${account.username}`
  );
  expect(
    (
      await readerApi.put(`${gatewayURL}${subscriptionPath(slug)}`, { headers: readerHeaders })
    ).status()
  ).toBe(204);
  await signIn(page, reader);

  for (const path of ['/profile?tab=subscriptions', '/subscriptions', `/forum/${slug}`]) {
    await page.goto(path);
    await expect(page.getByRole('main')).toBeVisible();
    for (const theme of ['light', 'dark']) {
      await page.evaluate(
        (value) => document.documentElement.setAttribute('data-theme', value),
        theme
      );
      for (const width of [1280, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
        ).toBe(true);
        await page.screenshot({
          path: testInfo.outputPath(`${path.replace(/[^a-z]+/gi, '-')}-${theme}-${width}.png`),
          fullPage: true,
        });
      }
    }
  }
});

test('a guest is sent to sign in from the page of all subscriptions', async ({ page }) => {
  await page.goto('/subscriptions');
  await expect(page).toHaveURL(/\/login/);
});
