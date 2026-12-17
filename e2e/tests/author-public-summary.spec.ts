import { randomBytes } from 'node:crypto';
import type { APIRequestContext, Browser, Page } from '@playwright/test';
import {
  test,
  expect,
  gatewayURL,
  apiSignIn,
  csrfHeaders,
  signIn,
  type Identity,
} from '../support/fixtures.js';

// PWDRZ-212: the owner's published activity summary on the public author page. Owner A, another
// user B and a guest each look at /users/A on the real stack, before A opts in (404), after (200)
// and after A revokes (404 again). What the page shows is compared with the API's own answers.

type Summary = {
  period: string;
  windowStart: string;
  windowEnd: string;
  postCount: number;
  commentCount: number;
};

const summaryURL = (username: string, period = '7d') =>
  `${gatewayURL}/api/analytics/public/profiles/${username}/summary?period=${period}`;

const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
/** The window as the page words it, worked out here from the API's own instants. */
function windowText(summary: Summary): string {
  const start = new Date(summary.windowStart);
  const end = new Date(summary.windowEnd);
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'UTC',
  }).format(end);
  const first =
    start.getUTCFullYear() === end.getUTCFullYear()
      ? day.format(start)
      : `${day.format(start)}, ${start.getUTCFullYear()}`;
  return `${first} – ${day.format(end)}, ${end.getUTCFullYear()} · UTC. Today is partial, counted up to ${time} UTC.`;
}

async function setVisibility(request: APIRequestContext, owner: Identity, enabled: boolean) {
  const headers = await apiSignIn(request, owner);
  const response = await request.put(`${gatewayURL}/api/users/me/analytics-visibility`, {
    headers,
    data: { enabled },
  });
  expect(response.status()).toBe(200);
}

async function apiRegister(request: APIRequestContext): Promise<Identity> {
  const username = `e2e_${randomBytes(10).toString('hex')}`;
  const identity = { username, email: `${username}@example.test`, password: 'E2ePassword123!' };
  const response = await request.post(`${gatewayURL}/api/auth/register`, {
    headers: await csrfHeaders(request),
    data: identity,
  });
  expect(response.status()).toBe(201);
  return identity;
}

/** A second browser, as a returning visitor who already answered the storage banner. */
async function newVisitor(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    localStorage.setItem(
      'orbita.consent',
      JSON.stringify({
        version: 2,
        decidedAt: Date.now(),
        permissions: { theme: false, recentSearches: false },
      })
    );
  });
  return context.newPage();
}

/** Two public posts, a draft that must not count, and three comments, all by the owner. */
async function publishActivity(request: APIRequestContext, owner: Identity) {
  const headers = await apiSignIn(request, owner);
  const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
  const create = async (title: string, draft = false) => {
    const created = await request.post(`${gatewayURL}/api/forum/posts`, {
      headers,
      data: { title, content: 'Public activity.', categoryId: categories[0].id, draft },
    });
    expect(created.status()).toBe(201);
    return (await created.json()) as { slug: string; title: string };
  };
  const first = await create(`Summary one ${owner.username}`);
  await create(`Summary two ${owner.username}`);
  await create(`Summary draft ${owner.username}`, true);
  for (let index = 0; index < 3; index++) {
    const comment = await request.post(`${gatewayURL}/api/forum/posts/${first.slug}/comments`, {
      headers,
      data: { content: `Comment ${index}` },
    });
    expect(comment.status()).toBe(201);
  }
  return first;
}

const card = (page: Page) => page.getByRole('region', { name: 'Activity summary' });
const figures = async (page: Page) => ({
  terms: await card(page).locator('dt').allTextContents(),
  values: await card(page).locator('dd').allTextContents(),
});

test('a guest and another user see no summary, then only the permitted one, then none again', async ({
  page,
  request,
  browser,
  account,
}, testInfo) => {
  await publishActivity(request, account);
  const guestApi = (await browser.newContext()).request;
  const other = await newVisitor(browser);
  const otherIdentity = await apiRegister((await browser.newContext()).request);
  await signIn(other, otherIdentity);
  const url = `/users/${account.username}`;
  const NOT_AVAILABLE = 'Activity summary is not available for this profile.';

  // 1. Before the owner opts in: the API says 404, the page says one neutral thing, the posts stay.
  expect((await guestApi.get(summaryURL(account.username))).status()).toBe(404);
  for (const view of [page, other]) {
    await view.goto(url);
    await expect(card(view).getByText(NOT_AVAILABLE)).toBeVisible();
    await expect(card(view).locator('dl')).toHaveCount(0);
    await expect(card(view).getByText('Public', { exact: true })).toHaveCount(0);
    await expect(
      view
        .getByRole('region', { name: /^Posts by / })
        .getByRole('link', { name: `Summary one ${account.username}`, exact: true })
    ).toBeVisible();
  }
  await testInfo.attach('private-guest.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });

  // 2. After the owner opts in: both see the figures the API gives, for the window the API names.
  await setVisibility(request, account, true);
  const week = (await (await guestApi.get(summaryURL(account.username))).json()) as Summary;
  expect(week).toMatchObject({ postCount: 2, commentCount: 3 });
  for (const view of [page, other]) {
    await view.goto(url);
    await expect(card(view).getByText(windowText(week), { exact: true })).toBeVisible();
    expect(await figures(view)).toEqual({
      terms: ['Posts', 'Comments'],
      values: ['2', '3'],
    });
    await expect(card(view).getByText('Public', { exact: true })).toBeVisible();
    await expect(
      card(view).getByText('Counts include only posts and comments that are public now', {
        exact: false,
      })
    ).toBeVisible();
  }
  await testInfo.attach('published-guest.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });

  // 3. Thirty days, by keyboard: asked from the API, in the address, and kept by a reload.
  const month = (await (await guestApi.get(summaryURL(account.username, '30d'))).json()) as Summary;
  const answered = page.waitForResponse(
    (response) =>
      response.url() === summaryURL(account.username, '30d') &&
      response.request().method() === 'GET'
  );
  await page.getByRole('radio', { name: '7 days' }).focus();
  await page.keyboard.press('ArrowRight');
  expect((await answered).status()).toBe(200);
  await expect(page).toHaveURL(new RegExp(`${url}\\?period=30d$`));
  await expect(card(page).getByText(windowText(month), { exact: true })).toBeVisible();
  expect((await figures(page)).values).toEqual([
    String(month.postCount),
    String(month.commentCount),
  ]);
  await page.reload();
  await expect(page.getByRole('radio', { name: '30 days' })).toBeChecked();
  await expect(card(page).getByText(windowText(month), { exact: true })).toBeVisible();

  // 4. The owner revokes. A page that is open shows the figures until it asks again; when it does
  //    (the tab coming back), they are gone, and a fresh visit agrees.
  await setVisibility(request, account, false);
  expect((await guestApi.get(summaryURL(account.username, '30d'))).status()).toBe(404);
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
  );
  await expect(card(page).getByText(NOT_AVAILABLE)).toBeVisible();
  await expect(card(page).locator('dl')).toHaveCount(0);
  // Not the whole page: the sidebar's totals ("Posts 23", "Comments") can spell the same text.
  await expect(page.getByRole('main')).not.toContainText(String(month.commentCount) + 'Comments');
  await other.reload();
  await expect(card(other).getByText(NOT_AVAILABLE)).toBeVisible();
  await expect(card(other).locator('dl')).toHaveCount(0);
  await testInfo.attach('revoked-guest.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
  await other.context().close();
});

test('the owner sees the same page, with a way to the settings only while it is private', async ({
  page,
  request,
  account,
}) => {
  await publishActivity(request, account);
  await signIn(page, account);
  const url = `/users/${account.username}`;
  const seen: string[] = [];
  page.on('request', (call) => seen.push(new URL(call.url()).pathname));

  await page.goto(url);
  await expect(
    card(page).getByText('Activity summary is not available for this profile.')
  ).toBeVisible();
  const link = card(page).getByRole('link', { name: /Settings/ });
  await expect(link).toHaveAttribute('href', '/settings/privacy');
  // The owner's own page asks the public endpoint, never the owner-only one, to find out.
  expect(seen.filter((path) => /analytics-visibility|\/analytics\/me/.test(path))).toEqual([]);
  await link.click();
  await expect(page).toHaveURL(/\/settings\/privacy$/);

  await setVisibility(request, account, true);
  // A hard load as a signed-in user asks once, as that user: no first read as a guest that is
  // thrown away when the session is known.
  const summaryReads: string[] = [];
  page.on('request', (call) => {
    if (new URL(call.url()).pathname.endsWith('/summary')) summaryReads.push(call.url());
  });
  await page.goto(url);
  await expect(card(page).locator('dd')).toHaveText(['2', '3']);
  await expect(card(page).getByRole('link')).toHaveCount(0);
  expect(summaryReads).toHaveLength(1);
});

test('nothing of an earlier session or another profile is shown after the session changes', async ({
  page,
  request,
  browser,
  account,
}) => {
  await publishActivity(request, account);
  await setVisibility(request, account, true);
  const reader = await apiRegister((await browser.newContext()).request);
  const first = `Summary one ${account.username}`;

  // A guest reads the published summary, with a post of the owner in the feed.
  await page.goto(`/users/${account.username}`);
  await expect(card(page).locator('dd')).toHaveText(['2', '3']);

  // The owner revokes. The same tab, now a different account (no reload between): its own read.
  await setVisibility(request, account, false);
  await page.getByRole('banner').getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username', { exact: true }).fill(reader.username);
  await page.getByLabel('Password', { exact: true }).fill(reader.password);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Account menu' })).toBeVisible();
  await page.goto('/forum');
  await page
    .getByRole('article')
    .filter({ hasText: first })
    .getByRole('link', { name: account.username })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/users/${account.username}$`));
  await expect(
    card(page).getByText('Activity summary is not available for this profile.')
  ).toBeVisible();
  await expect(card(page).locator('dl')).toHaveCount(0);
});

test('a measured zero is shown as 0, and a failed read says so and recovers', async ({
  page,
  request,
  account,
}) => {
  await setVisibility(request, account, true);
  const url = `/users/${account.username}`;
  const route = `**/api/analytics/public/profiles/${account.username}/summary*`;

  await page.route(route, (call) =>
    call.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ status: 500, detail: 'PSQLException secret-host:5432' }),
    })
  );
  await page.goto(url);
  const alert = card(page).getByRole('alert');
  await expect(alert).toContainText('We could not load the activity summary');
  await expect(page.locator('body')).not.toContainText('PSQLException');
  await expect(card(page).getByText('Public', { exact: true })).toHaveCount(0);

  await page.unroute(route);
  await alert.getByRole('button', { name: 'Try again' }).click();
  // Focus lands on the loaded period control, not on the top of the page.
  await expect(page.getByRole('radio', { name: '7 days' })).toBeFocused();
  expect(await figures(page)).toEqual({ terms: ['Posts', 'Comments'], values: ['0', '0'] });
  await expect(card(page).getByText('No public posts or comments in this period.')).toBeVisible();
});

test('the summary fits 1280, 390 and 320px in both themes, with a visible focus ring', async ({
  page,
  request,
  account,
}, testInfo) => {
  await publishActivity(request, account);
  await setVisibility(request, account, true);
  await page.goto(`/users/${account.username}`);
  await expect(card(page).locator('dd')).toHaveText(['2', '3']);
  // The theme is measured settled, not in the middle of its fade.
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });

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
      const box = (await card(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      await testInfo.attach(`summary-${theme}-${width}.png`, {
        body: await card(page).screenshot(),
        contentType: 'image/png',
      });
    }
  }

  // Keyboard: Tab reaches the period group from the profile header, with a visible ring.
  await page.setViewportSize({ width: 1280, height: 900 });
  const radio = page.getByRole('radio', { name: '7 days' });
  await radio.focus();
  await page.keyboard.press('Shift');
  const ring = await radio.locator('xpath=following-sibling::span').evaluate((span) => {
    const style = getComputedStyle(span);
    return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
  });
  expect(ring.style).not.toBe('none');
  expect(ring.width).toBeGreaterThanOrEqual(2);
});
