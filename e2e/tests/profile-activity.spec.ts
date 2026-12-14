import { randomBytes } from 'node:crypto';
import type { APIRequestContext, Locator, Page, Response } from '@playwright/test';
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

type Day = { date: string; measured: boolean; posts: number | null; comments: number | null };
type Series = {
  period: string;
  windowStart: string;
  windowEnd: string;
  generatedAt: string;
  collectedFrom: string;
  postsInWindow: number;
  commentsInWindow: number;
  days: Day[];
};

// PWDRZ-153: the profile's Activity section draws the owner's own daily series (PWDRZ-209) and
// keeps the all-time totals (PWDRZ-145) apart. What is shown is compared with the API's own answer
// and with what the browser received, never with constants. The account is created by the test, so
// its history starts today: earlier days of the window are "Not measured", and only today has counts.

const seriesPath = '/api/analytics/me/activity';
const isSeries = (response: Response, period: string) => {
  const url = new URL(response.url());
  return (
    response.request().method() === 'GET' &&
    url.pathname === seriesPath &&
    url.searchParams.get('period') === period
  );
};
const seriesAnswer = (page: Page, period: string) =>
  page.waitForResponse((response) => isSeries(response, period));

const dayFormat = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

async function publishWithComments(request: APIRequestContext, author: Identity, comments = 2) {
  const headers = await apiSignIn(request, author);
  const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
  const created = await request.post(`${gatewayURL}/api/forum/posts`, {
    headers,
    data: {
      title: `Daily activity ${author.username}`,
      content: 'A post that shows up in the daily activity.',
      categoryId: categories[0].id,
    },
  });
  expect(created.status()).toBe(201);
  const { slug } = await created.json();
  const ids: number[] = [];
  for (let index = 0; index < comments; index++) {
    const comment = await request.post(`${gatewayURL}/api/forum/posts/${slug}/comments`, {
      headers,
      data: { content: `A comment ${index} the daily activity counts.` },
    });
    expect(comment.status()).toBe(201);
    ids.push((await comment.json()).id);
  }
  return { headers, ids };
}

const readSeries = async (request: APIRequestContext, period: string) =>
  (await (
    await request.get(`${gatewayURL}/api/analytics/me/activity?period=${period}`)
  ).json()) as Series;

/** WCAG contrast ratio of an element's text against the first opaque background behind it. */
const contrastOf = (target: Locator) =>
  target.evaluate((element) => {
    const luminance = (color: string) => {
      const [r, g, b] = color
        .match(/[\d.]+/g)!
        .slice(0, 3)
        .map(Number)
        .map((value) => {
          const unit = value / 255;
          return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
        });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    let background = 'rgb(255, 255, 255)';
    for (let node: Element | null = element; node; node = node.parentElement) {
      const value = getComputedStyle(node).backgroundColor;
      if (!/rgba\(.*, 0\)|transparent/.test(value)) {
        background = value;
        break;
      }
    }
    const [light, dark] = [luminance(getComputedStyle(element).color), luminance(background)].sort(
      (a, b) => b - a
    );
    return (light + 0.05) / (dark + 0.05);
  });

const figure = (card: Locator, label: string) =>
  card.locator('dt', { hasText: label }).locator('xpath=following-sibling::dd');

/** The table's rows as [date, value] pairs, read from the page. */
async function tableRows(card: Locator, days: number): Promise<string[][]> {
  const rows = card.getByRole('table').getByRole('row');
  await expect(rows).toHaveCount(days + 1);
  const count = days + 1;
  const result: string[][] = [];
  for (let index = 1; index < count; index++) {
    const row = rows.nth(index);
    result.push([
      (await row.getByRole('rowheader').innerText()).trim(),
      (await row.getByRole('cell').innerText()).trim(),
    ]);
  }
  return result;
}

/** What the table must say for each day of the response: the day, and its count or "Not measured". */
const expectedRows = (series: Series, metric: 'posts' | 'comments') =>
  series.days.map((day, index) => [
    index === series.days.length - 1 ? `${day.date} (today, partial)` : day.date,
    day.measured ? String(day[metric]) : 'Not measured',
  ]);

test('the owner sees the daily series of the API for each window, as chart, table and totals', async ({
  page,
  request,
  account,
}, testInfo) => {
  await publishWithComments(request, account);
  await signIn(page, account);

  const week = seriesAnswer(page, '7d');
  await page.goto('/profile?tab=activity');
  const weekBody = (await (await week).json()) as Series;
  await testInfo.attach('own-activity-7d.json', {
    body: JSON.stringify(weekBody, null, 2),
    contentType: 'application/json',
  });
  const card = page.getByRole('region', { name: 'Daily activity' });
  await expect(card.getByText('Only you')).toBeVisible();

  // The source: the same answer outside the page, and its shape for a member of today.
  expect(await readSeries(request, '7d')).toMatchObject({
    postsInWindow: weekBody.postsInWindow,
    commentsInWindow: weekBody.commentsInWindow,
  });
  expect(weekBody.days).toHaveLength(7);
  expect(weekBody.days.at(-1)).toMatchObject({ measured: true, posts: 1, comments: 2 });
  expect(weekBody.days.filter((day) => !day.measured)).toHaveLength(6);

  // Window, read time and the totals of the window are the response's.
  const first = dayFormat.format(new Date(weekBody.windowStart)).replace(/, \d{4}$/, '');
  const last = dayFormat.format(new Date(Date.parse(weekBody.windowEnd) - 86_400_000));
  await expect(card).toContainText(`${first} – ${last} · UTC. Today is partial, counted up to `);
  await expect(figure(card, 'Posts in this period')).toHaveText('1');
  await expect(figure(card, 'Comments in this period')).toHaveText('2');

  // Days before the history are not zero.
  await expect(card).toContainText(
    `Your history starts on ${dayFormat.format(new Date(weekBody.collectedFrom))} UTC. Earlier days are not zero.`
  );
  await card.getByRole('button', { name: 'Data table' }).click();
  expect(await tableRows(card, 7)).toEqual(expectedRows(weekBody, 'posts'));
  await expect(card.getByRole('img', { name: /^Posts per day, Last 7 days, UTC\./ })).toBeVisible();

  // Comments, by keyboard: the arrow keys move the choice of a native radio group.
  await card.getByRole('radio', { name: 'Posts' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(card.getByRole('radio', { name: 'Comments' })).toBeChecked();
  expect(await tableRows(card, 7)).toEqual(expectedRows(weekBody, 'comments'));
  await expect(page).toHaveURL(/metric=comments/);

  // 30 days: asked from the API, again by keyboard, and kept by a reload.
  const month = seriesAnswer(page, '30d');
  await card.getByRole('radio', { name: '7 days' }).focus();
  await page.keyboard.press('ArrowRight');
  const monthBody = (await (await month).json()) as Series;
  expect(monthBody.days).toHaveLength(30);
  await expect(card.getByRole('radio', { name: '30 days' })).toBeChecked();
  expect(await tableRows(card, 30)).toEqual(expectedRows(monthBody, 'comments'));
  await expect(figure(card, 'Posts in this period')).toHaveText(String(monthBody.postsInWindow));

  const reloaded = seriesAnswer(page, '30d');
  await page.reload();
  expect((await reloaded).status()).toBe(200);
  await expect(page).toHaveURL(/period=30d/);
  await expect(page.getByRole('region', { name: 'Daily activity' })).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Daily activity' }).getByRole('radio', { name: '30 days' })
  ).toBeChecked();

  // The totals are a separate card and equal the API's own totals, not the window's.
  const summary = await (await request.get(`${gatewayURL}/api/analytics/me`)).json();
  const totals = page.getByRole('region', { name: 'All-time totals' });
  await expect(figure(totals, 'Posts')).toHaveText(String(summary.totalPosts));
  await expect(figure(totals, 'Comments')).toHaveText(String(summary.totalComments));
  await expect(figure(totals, 'Upvotes received')).toHaveText(String(summary.totalUpvotesReceived));
  await expect(figure(totals, 'Votes cast')).toHaveText(String(summary.totalVotesCast));
  await expect(totals).toContainText('These totals cover all time, not the period above.');
});

test('a deleted comment leaves the series, and a refresh shows the new counts', async ({
  page,
  request,
  account,
}) => {
  const { headers, ids } = await publishWithComments(request, account);
  await signIn(page, account);
  await page.goto('/profile?tab=activity');
  const card = page.getByRole('region', { name: 'Daily activity' });
  await expect(figure(card, 'Comments in this period')).toHaveText('2');

  const deleted = await request.delete(`${gatewayURL}/api/forum/comments/${ids[0]}`, { headers });
  expect(deleted.status()).toBe(204);
  const refreshed = seriesAnswer(page, '7d');
  await page.reload();
  const body = (await (await refreshed).json()) as Series;

  expect(body.commentsInWindow).toBe(1);
  await expect(figure(card, 'Comments in this period')).toHaveText('1');
  await expect(figure(card, 'Posts in this period')).toHaveText('1');
});

test('private series: another account never sees it, a guest asks for nothing, and sign-out clears it', async ({
  page,
  request,
  account,
  browser,
}) => {
  await publishWithComments(request, account);

  // A guest has no session: the section needs one, and no series is requested for it.
  const guestCalls: string[] = [];
  page.on('request', (call) => {
    if (new URL(call.url()).pathname === seriesPath) guestCalls.push(call.url());
  });
  await page.goto('/profile?tab=activity');
  await expect(page.getByRole('region', { name: 'Daily activity' })).toHaveCount(0);
  expect(guestCalls).toHaveLength(0);

  // The owner sees their numbers; after sign-out they are gone from the page.
  await signIn(page, account);
  await page.goto('/profile?tab=activity');
  const card = page.getByRole('region', { name: 'Daily activity' });
  await expect(figure(card, 'Comments in this period')).toHaveText('2');
  await signOutThroughMenu(page);
  await expect(page.getByRole('region', { name: 'Daily activity' })).toHaveCount(0);

  // Another account in the same browser starts from its own, empty series.
  const username = `e2e_${randomBytes(10).toString('hex')}`;
  const other: Identity = {
    username,
    email: `${username}@example.test`,
    password: 'E2ePassword123!',
  };
  const context = await browser.newContext();
  const registered = await context.request.post(`${gatewayURL}/api/auth/register`, {
    headers: await csrfHeaders(context.request),
    data: other,
  });
  expect(registered.status()).toBe(201);
  await context.close();
  await signIn(page, other);
  const answered = seriesAnswer(page, '7d');
  await page.goto('/profile?tab=activity');
  const theirs = (await (await answered).json()) as Series;
  const theirCard = page.getByRole('region', { name: 'Daily activity' });

  expect(theirs.postsInWindow).toBe(0);
  expect(theirs.commentsInWindow).toBe(0);
  await expect(figure(theirCard, 'Posts in this period')).toHaveText('0');
  await expect(figure(theirCard, 'Comments in this period')).toHaveText('0');
  await expect(theirCard.getByText('No posts recorded in this period.')).toBeVisible();
  await expect(page.locator('body')).not.toContainText(account.username);
});

test('failures are fixed messages with a retry, each card on its own', async ({
  page,
  request,
  account,
}) => {
  await publishWithComments(request, account);
  await signIn(page, account);
  const series = '**/api/analytics/me/activity?*';
  const failing = (route: Parameters<Parameters<Page['route']>[1]>[0]) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ status: 500, detail: 'PSQLException secret-host:5432' }),
    });

  await page.route(series, failing);
  await page.goto('/profile?tab=activity');
  const card = page.getByRole('region', { name: 'Daily activity' });
  const totals = page.getByRole('region', { name: 'All-time totals' });
  await expect(card.getByRole('alert')).toContainText('We could not load your daily activity');
  await expect(page.locator('body')).not.toContainText('PSQLException');
  await expect(card.getByRole('img')).toHaveCount(0);
  // The totals do not depend on the series.
  await expect(figure(totals, 'Posts')).toHaveText('1');

  await page.unroute(series);
  const answered = seriesAnswer(page, '7d');
  await card.getByRole('button', { name: /try again|retry/i }).click();
  expect((await answered).status()).toBe(200);
  await expect(card.getByRole('alert')).toHaveCount(0);
  await expect(figure(card, 'Posts in this period')).toHaveText('1');

  // The other way round: only the totals fail.
  const totalsRoute = '**/api/analytics/me';
  await page.route(totalsRoute, failing);
  await page.reload();
  await expect(totals.getByRole('alert')).toContainText('We could not load your totals');
  await expect(
    figure(page.getByRole('region', { name: 'Daily activity' }), 'Posts in this period')
  ).toHaveText('1');
});

test('the section fits narrow screens in both themes, and the profile editing still works', async ({
  page,
  request,
  account,
}, testInfo) => {
  await publishWithComments(request, account);
  await signIn(page, account);
  const answered = seriesAnswer(page, '30d');
  await page.goto('/profile?tab=activity&period=30d&activityTable=1');
  await answered;
  const card = page.getByRole('region', { name: 'Daily activity' });
  await expect(card.getByRole('table')).toBeVisible();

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
      // Text on the tiles and in the notes keeps AA contrast (4.5:1) in both themes.
      for (const text of [
        card.locator('dt', { hasText: 'Posts in this period' }),
        card.getByText('Days are UTC days.'),
        card.getByText(/^[A-Z][a-z]{2} \d+ – /).first(),
        page.getByRole('region', { name: 'All-time totals' }).locator('dt').first(),
      ]) {
        expect(await contrastOf(text)).toBeGreaterThanOrEqual(4.5);
      }
      const box = (await card.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: testInfo.outputPath(`profile-activity-${theme}-${width}.png`),
        fullPage: true,
      });
    }
  }

  // Editing is intact: the card still leads to the settings.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('link', { name: 'Edit profile' }).click();
  await expect(page).toHaveURL(/\/settings\/profile$/);
});
