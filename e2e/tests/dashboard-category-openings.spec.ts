import { randomUUID } from 'node:crypto';
import type { APIRequestContext, Locator, Page } from '@playwright/test';
import type { PublicActivityComparisonDto } from '../../frontend/src/shared/api/generated/models/publicActivityComparisonDto.dto.js';
import type { PublicActivityDto } from '../../frontend/src/shared/api/generated/models/publicActivityDto.dto.js';
import { parseCsv, readDownload } from '../support/csv.js';
import { test, expect, gatewayURL, apiSignIn, csrfHeaders } from '../support/fixtures.js';

// PWDRZ-208: the dashboard's category selection and openings metric, on the real stack. The fixture
// is made through the API (posts in two categories, comments, real openings), and what the page shows
// is compared with the API's own answers for the same selection, never with constants.

type Period = '7d' | '30d';
type Category = { id: number; name: string };
const API = `${gatewayURL}/api`;

const query = (period: Period, scope: Record<string, string | number | boolean> = {}) =>
  new URLSearchParams({
    period,
    ...Object.fromEntries(Object.entries(scope).map(([k, v]) => [k, String(v)])),
  }).toString();

async function read<T>(request: APIRequestContext, path: string): Promise<T> {
  const response = await request.get(`${API}${path}`);
  expect(response.status()).toBe(200);
  return (await response.json()) as T;
}
const activityOf = (request: APIRequestContext, scope = {}, period: Period = '7d') =>
  read<PublicActivityDto>(request, `/analytics/public/activity?${query(period, scope)}`);
const comparisonOf = (request: APIRequestContext, scope = {}, period: Period = '7d') =>
  read<PublicActivityComparisonDto>(
    request,
    `/analytics/public/comparison?${query(period, scope)}`
  );

const answerOf = (
  page: Page,
  endpoint: 'activity' | 'comparison',
  params: Record<string, string>
) =>
  page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === `/api/analytics/public/${endpoint}` &&
      response.request().method() === 'GET' &&
      [...Object.entries(params)].every(([key, value]) => url.searchParams.get(key) === value) &&
      [...url.searchParams.keys()].every((key) => key in params)
    );
  });

/** Posts, comments and real openings in two categories, made through the API. */
async function fixture(request: APIRequestContext, account: Parameters<typeof apiSignIn>[1]) {
  const headers = await apiSignIn(request, account);
  const categories = (await (await request.get(`${API}/forum/categories`)).json()) as Category[];
  const [science, gaming] = [
    categories.find((c) => c.name === 'Science') ?? categories[2],
    categories.find((c) => c.name === 'Gaming') ?? categories[1],
  ];
  const marker = randomUUID().slice(0, 8);
  const posts: Array<{ slug: string; categoryId: number }> = [];
  for (const [category, count] of [
    [science, 3],
    [gaming, 1],
  ] as const) {
    for (let index = 0; index < count; index++) {
      const created = await request.post(`${API}/forum/posts`, {
        headers,
        data: {
          title: `Filtered ${category.name} ${index} ${marker}`,
          content: 'A post for the filter.',
          categoryId: category.id,
        },
      });
      expect(created.status()).toBe(201);
      posts.push({ slug: (await created.json()).slug, categoryId: category.id });
    }
  }
  const sciencePost = posts.find((post) => post.categoryId === science.id)!;
  for (let index = 0; index < 2; index++) {
    const comment = await request.post(`${API}/forum/posts/${sciencePost.slug}/comments`, {
      headers,
      data: { content: `Counted ${index}` },
    });
    expect(comment.status()).toBe(201);
  }
  // Five real openings of a Science post, one of a Gaming post.
  const guestHeaders = await csrfHeaders(request);
  for (const slug of [
    ...Array(5).fill(sciencePost.slug),
    posts.find((post) => post.categoryId === gaming.id)!.slug,
  ]) {
    const opened = await request.post(`${API}/forum/posts/${slug}/openings`, {
      headers: guestHeaders,
      data: { openingId: randomUUID() },
    });
    expect(opened.status()).toBe(204);
  }
  return { science, gaming, posts, sciencePost };
}

const select = (page: Page) => page.getByLabel('Category', { exact: true });
async function choose(page: Page, label: string) {
  const control = select(page);
  await expect(control.locator('option', { hasText: label })).toHaveCount(1);
  await control.selectOption({ label });
}
/** The card shows the number once the answer is in: a retrying check, not a snapshot of the text. */
const cardNumber = (locator: Locator, label: string, value: number | string) =>
  expect(locator).toContainText(new RegExp(`${label}\\s*${value}(?!\\d)`));

test('a guest selects a category: the key figures, the comparison and the chart follow it, and the address holds it', async ({
  page,
  request,
  account,
}, testInfo) => {
  const { science, gaming } = await fixture(request, account);
  const sciencePosts = await activityOf(request, { categoryId: science.id });
  const scienceComparison = await comparisonOf(request, { categoryId: science.id });
  await testInfo.attach('science-activity.json', {
    body: JSON.stringify(sciencePosts, null, 2),
    contentType: 'application/json',
  });

  const requests: string[] = [];
  page.on('request', (call) => {
    const url = new URL(call.url());
    if (url.pathname.startsWith('/api/analytics/') || url.pathname === '/api/forum/categories')
      requests.push(`${url.pathname}?${url.searchParams}`);
  });

  // All categories first: no category in the questions, and the platform-wide figures.
  const all = answerOf(page, 'comparison', { period: '7d' });
  await page.goto('/dashboard');
  const allComparison = (await (await all).json()) as PublicActivityComparisonDto;
  const keyFigures = page.getByRole('region', { name: 'Key figures' });
  await expect(keyFigures).toContainText('All categories');
  await cardNumber(keyFigures, 'Posts', allComparison.posts.current);
  expect(allComparison.posts.current).toBeGreaterThan(scienceComparison.posts.current);

  // Choosing a category asks both blocks for it, and shows its figures with the words that say so.
  const askedComparison = answerOf(page, 'comparison', {
    period: '7d',
    categoryId: String(science.id),
  });
  const askedActivity = answerOf(page, 'activity', {
    period: '7d',
    categoryId: String(science.id),
  });
  await choose(page, 'Science');
  const seen = (await (await askedComparison).json()) as PublicActivityComparisonDto;
  const seenActivity = (await (await askedActivity).json()) as PublicActivityDto;
  expect(seen.posts.current).toBe(scienceComparison.posts.current);
  expect(seenActivity.categoryId).toBe(science.id);
  await expect(page).toHaveURL(new RegExp(`categoryId=${science.id}$`));
  await expect(keyFigures).toContainText('Category: Science');
  await cardNumber(keyFigures, 'Posts', seen.posts.current);
  await cardNumber(keyFigures, 'Comments', seen.comments.current);
  const comparisonCard = page.getByRole('region', { name: 'Compared with the previous period' });
  await expect(comparisonCard).toContainText('Category: Science');
  const postsRow = comparisonCard
    .getByRole('table')
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: 'Posts', exact: true }) });
  await expect(postsRow.getByRole('cell').nth(0)).toHaveText(String(seen.posts.current));
  await expect(postsRow.getByRole('cell').nth(1)).toHaveText(String(seen.posts.previous));
  await expect(page.getByRole('region', { name: 'Community activity' })).toContainText(
    'Category: Science'
  );

  // The chart: the same posts per day as the API, and the global blocks say they are global.
  const chart = page.getByRole('region', { name: 'Posts and comments by day' });
  await expect(chart).toContainText('Category: Science');
  await chart.getByRole('button', { name: 'Data table' }).click();
  const rows = chart.getByRole('table').getByRole('row');
  await expect(rows).toHaveCount(seenActivity.days.length + 1);
  for (const [index, day] of seenActivity.days.entries())
    await expect(rows.nth(index + 1).getByRole('cell')).toHaveText(String(day.posts));
  for (const name of ['Posts by category', 'Most active posts']) {
    await expect(page.getByRole('region', { name })).toContainText(
      'Not filtered by category: this block covers all categories.'
    );
  }
  expect(
    requests.filter(
      (entry) => /categories\?|trending-posts\?/.test(entry) && entry.includes('categoryId')
    )
  ).toEqual([]);

  // A reload and a shared link show the same view.
  await page.reload();
  await expect(select(page)).toHaveValue(String(science.id));
  await expect(keyFigures).toContainText('Category: Science');
  await cardNumber(keyFigures, 'Posts', seen.posts.current);

  // Another category is another answer, and all categories bring the platform back.
  await choose(page, 'Gaming');
  await expect(page).toHaveURL(new RegExp(`categoryId=${gaming.id}$`));
  await expect(keyFigures).toContainText('Category: Gaming');
  await choose(page, 'All categories');
  await expect(page).not.toHaveURL(/categoryId/);
  await expect(page.getByText('Not filtered by category')).toHaveCount(0);
});

test('the openings: a measured quiet day is not an unavailable one, and a window with partial or no collection is never compared', async ({
  page,
  request,
  account,
}, testInfo) => {
  const { science } = await fixture(request, account);
  const answered = answerOf(page, 'activity', { period: '7d', categoryId: String(science.id) });
  const compared = answerOf(page, 'comparison', { period: '7d', categoryId: String(science.id) });
  await page.goto(`/dashboard?metric=openings&categoryId=${science.id}`);
  const activity = (await (await answered).json()) as PublicActivityDto;
  const comparison = (await (await compared).json()) as PublicActivityComparisonDto;
  await testInfo.attach('openings-comparison.json', {
    body: JSON.stringify(comparison, null, 2),
    contentType: 'application/json',
  });
  expect(activity.days.some((day) => day.openings !== null && day.openings > 0)).toBe(true);

  // The chart's table: the openings of each day, "Not measured" before the collection, 0 after it.
  const chart = page.getByRole('region', { name: 'Posts and comments by day' });
  await expect(chart.getByRole('radio', { name: 'Openings' })).toBeChecked();
  await chart.getByRole('button', { name: 'Data table' }).click();
  const rows = chart.getByRole('table').getByRole('row');
  await expect(rows).toHaveCount(activity.days.length + 1);
  for (const [index, day] of activity.days.entries()) {
    await expect(rows.nth(index + 1).getByRole('cell')).toHaveText(
      day.openingsMeasured && day.openings !== null ? String(day.openings) : 'Not measured'
    );
  }
  const collectedFrom = new Date(activity.openingsCollectedFrom).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  if (activity.days.some((day) => !day.openingsMeasured)) {
    await expect(chart).toContainText(
      `Openings are counted from ${collectedFrom} UTC. Earlier days are not zero.`
    );
  }
  await expect(chart.getByRole('link')).toHaveCount(0);
  await expect(chart).toContainText(
    `${activity.totalOpenings} ${activity.totalOpenings === 1 ? 'opening' : 'openings'} on the days measured`
  );

  // The comparison: what the contract allows, in the page's words, and never invented growth.
  const table = page
    .getByRole('region', { name: 'Compared with the previous period' })
    .getByRole('table');
  const cells = table
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: 'Openings', exact: true }) })
    .getByRole('cell');
  const window = (coverage: string, value: number | null) =>
    coverage === 'NONE'
      ? 'Not collected'
      : coverage === 'PARTIAL'
        ? `${value} (counted from ${collectedFrom} UTC)`
        : String(value);
  await expect(cells.nth(0)).toContainText(
    window(comparison.current.openingsCoverage, comparison.current.openings)
  );
  await expect(cells.nth(1)).toContainText(
    window(comparison.previous.openingsCoverage, comparison.previous.openings)
  );
  if (comparison.openings.comparable) {
    expect(comparison.openings.change).not.toBeNull();
  } else {
    await expect(cells.nth(2)).toHaveText('Not comparable');
    await expect(cells.nth(3)).toHaveText('Not comparable');
    expect(comparison.openings.change).toBeNull();
    expect(comparison.openings.changePercent).toBeNull();
    await expect(
      page
        .getByRole('region', { name: 'Key figures' })
        .getByText(/Not comparable with the previous period/)
    ).toBeVisible();
  }
  const text = (await page.getByRole('region', { name: 'Key figures' }).innerText()).replace(
    /\s+/g,
    ' '
  );
  if (comparison.current.openingsCoverage !== 'NONE')
    expect(text).toMatch(new RegExp(`Openings ${comparison.current.openings}\\b`));
  else expect(text).toContain('Not collected');
});

test('a list opened from a filtered day matches the day and the category, Back keeps the selection, and a change does not pile up history', async ({
  page,
  request,
  account,
}) => {
  const { science } = await fixture(request, account);
  await page.goto('/forum');
  await page.goto('/dashboard');
  await choose(page, 'Science');
  await expect(page).toHaveURL(new RegExp(`categoryId=${science.id}$`));

  // One entry for the dashboard, however many choices were made: Back leaves for where the reader came from.
  await choose(page, 'Gaming');
  await choose(page, 'Science');
  await page.locator('label', { hasText: 'Last 30 days' }).click();
  await page.locator('label', { hasText: 'Last 7 days' }).click();
  await expect(page).toHaveURL(
    new RegExp(`period=7d&categoryId=${science.id}$|categoryId=${science.id}&period=7d$|period=7d$`)
  );
  await page.goBack();
  await expect(page).toHaveURL(/\/forum$/);
  await page.goForward();
  await expect(select(page)).toHaveValue(String(science.id));

  // The day link of the posts carries the category, and the list is the API's list for both.
  const week = await activityOf(request, { categoryId: science.id });
  const today = week.days.at(-1)!;
  expect(today.posts).toBeGreaterThanOrEqual(3);
  const graph = page.getByRole('group', { name: /^Posts per day/ });
  const link = graph
    .getByRole('link', {
      name: `Open ${today.posts} ${today.posts === 1 ? 'post' : 'posts'} in Science on`,
      exact: false,
    })
    .last();
  await link.click();
  await expect(page).toHaveURL(/\/forum\?/);
  const url = new URL(page.url());
  expect(url.searchParams.get('categoryId')).toBe(String(science.id));
  expect(url.searchParams.get('createdFrom')).toBe(`${today.date}T00:00:00Z`);
  const listed = await read<{ totalElements: number }>(
    request,
    `/forum/posts?categoryId=${science.id}&createdFrom=${url.searchParams.get('createdFrom')}&createdTo=${url.searchParams.get('createdTo')}&size=1`
  );
  expect(listed.totalElements).toBe(today.posts);
  await expect(page.getByRole('article').first()).toBeVisible();
  for (const chip of await page
    .getByRole('article')
    .getByRole('link', { name: 'Science', exact: true })
    .all())
    await expect(chip).toBeVisible();

  // Back: the same selection, the same window.
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`categoryId=${science.id}`));
  await expect(select(page)).toHaveValue(String(science.id));
  await expect(page.getByRole('region', { name: 'Key figures' })).toContainText(
    'Category: Science'
  );
});

test('an address that asks for a category that does not exist, or makes no sense, shows all categories and says so', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (call) => {
    const url = new URL(call.url());
    if (url.pathname.startsWith('/api/analytics/public/'))
      requests.push(`${url.pathname}?${url.searchParams}`);
  });

  await page.goto('/dashboard?categoryId=99999999');
  await expect(
    page.getByText('That category is not available. Showing all categories.')
  ).toBeVisible();
  await expect(select(page)).toHaveValue('all');
  await expect(page.getByRole('region', { name: 'Key figures' })).toContainText('All categories');

  await page.goto('/dashboard?categoryId=abc');
  await expect(
    page.getByText('That category selection is not valid. Showing all categories.')
  ).toBeVisible();
  await page.goto('/dashboard?categoryId=3&uncategorized=true');
  await expect(
    page.getByText('That category selection is not valid. Showing all categories.')
  ).toBeVisible();
  await expect(page.getByRole('group', { name: /^Posts per day/ })).toBeVisible();
  // The API is never asked for what makes no sense: no 400 and no 404 behind the notice.
  expect(
    requests.filter(
      (entry) =>
        /categoryId=(abc|99999999)/.test(entry) ||
        /categoryId=3.*uncategorized|uncategorized.*categoryId=3/.test(entry)
    )
  ).toEqual([]);
});

test('the posts without a category are a selection of their own, with real zeros and not made-up figures', async ({
  page,
  request,
}) => {
  const control = await comparisonOf(request, { uncategorized: true });
  const answered = answerOf(page, 'comparison', { period: '7d', uncategorized: 'true' });
  await page.goto('/dashboard');
  await choose(page, 'Uncategorized');
  const seen = (await (await answered).json()) as PublicActivityComparisonDto;

  expect(seen.uncategorized).toBe(true);
  expect(seen.posts.current).toBe(control.posts.current);
  await expect(page).toHaveURL(/uncategorized=true$/);
  const keyFigures = page.getByRole('region', { name: 'Key figures' });
  await expect(keyFigures).toContainText('Uncategorized');
  await cardNumber(keyFigures, 'Posts', seen.posts.current);
  await expect(page.getByRole('region', { name: 'Posts by category' })).toContainText(
    'Not filtered by category'
  );
});

test('the selection, the openings and the table are usable by keyboard and fit narrow screens in both themes', async ({
  page,
  request,
  account,
}, testInfo) => {
  const { science } = await fixture(request, account);
  await page.goto(`/dashboard?metric=openings&categoryId=${science.id}&activityTable=1`);
  const chart = page.getByRole('region', { name: 'Posts and comments by day' });
  await expect(chart.getByRole('table')).toBeVisible();

  // The select follows the window choice in the tab order and takes the keyboard.
  await page.getByRole('radio', { name: 'Last 7 days' }).focus();
  await page.keyboard.press('Tab');
  await expect(select(page)).toBeFocused();
  await expect(select(page)).toHaveValue(String(science.id));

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
      const box = (await select(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      // The complete numeric table is readable: every row of the chart's table is on screen width.
      const table = (await chart.getByRole('table').boundingBox())!;
      expect(table.x + table.width).toBeLessThanOrEqual(width + 1);
      await page.screenshot({
        path: testInfo.outputPath(`dashboard-category-${theme}-${width}.png`),
        fullPage: true,
      });
    }
  }
});

test('the downloaded activity file carries the selection and the openings of what is shown', async ({
  page,
  request,
  account,
}) => {
  const { science } = await fixture(request, account);
  const answered = answerOf(page, 'activity', { period: '7d', categoryId: String(science.id) });
  await page.goto(`/dashboard?categoryId=${science.id}`);
  const week = (await (await answered).json()) as PublicActivityDto;
  const button = page.getByRole('button', { name: 'Download CSV of the daily activity' });
  await button.focus();
  const [download] = await Promise.all([page.waitForEvent('download'), button.press('Enter')]);
  const file = await readDownload(download);
  const [header, ...rows] = parseCsv(file.text);

  expect(file.filename).toBe(
    `orbita-activity-7d-category-${science.id}-${week.generatedAt.slice(0, 10)}.csv`
  );
  expect(header.slice(0, 2)).toEqual(['Period', 'Category selection']);
  expect(rows.every((row) => row[1] === 'Category: Science')).toBe(true);
  expect(rows.map((row) => row.slice(5, 9))).toEqual(
    week.days.map((day) => [
      day.date,
      String(day.posts),
      String(day.comments),
      day.openingsMeasured && day.openings !== null ? String(day.openings) : 'Not measured',
    ])
  );
});
