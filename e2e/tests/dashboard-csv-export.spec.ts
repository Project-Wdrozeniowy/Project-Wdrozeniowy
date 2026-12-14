import { randomUUID } from 'node:crypto';
import type { Locator, Page, Response } from '@playwright/test';
import type { PublicActivityDto } from '../../frontend/src/shared/api/generated/models/publicActivityDto.dto.js';
import type { PublicCategoryDistributionDto } from '../../frontend/src/shared/api/generated/models/publicCategoryDistributionDto.dto.js';
import { parseCsv, readDownload } from '../support/csv.js';
import { test, expect, gatewayURL, apiSignIn } from '../support/fixtures.js';

// PWDRZ-192: the tables of the public dashboard (daily activity and categories) are downloaded as
// CSV, client side, from the very response the page shows. The file is read back as a spreadsheet
// would read it and compared with the page's own answers and with the rows on screen.

type Period = '7d' | '30d';
const PUBLIC = `${gatewayURL}/api/analytics/public`;

const answerOf = (page: Page, endpoint: string, period: Period) =>
  page.waitForResponse(
    (response) =>
      response.url() === `${PUBLIC}/${endpoint}?period=${period}` &&
      response.request().method() === 'GET'
  );

async function download(page: Page, button: Locator) {
  const [file] = await Promise.all([page.waitForEvent('download'), button.press('Enter')]);
  return readDownload(file);
}

const UTC_DAY = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

test('a guest downloads the daily activity and the categories of the window they see, by keyboard', async ({
  page,
  request,
  account,
}, testInfo) => {
  // Real public activity, with a category whose name has characters a CSV must carry.
  const headers = await apiSignIn(request, account);
  const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
  const created = await request.post(`${gatewayURL}/api/forum/posts`, {
    headers,
    data: {
      title: `Exported ${randomUUID().slice(0, 8)}`,
      content: 'Counted by the export.',
      categoryId: categories[0].id,
    },
  });
  expect(created.status()).toBe(201);

  const requests: string[] = [];
  page.on('request', (call) => {
    if (call.url().includes('/api/'))
      requests.push(`${call.method()} ${new URL(call.url()).pathname}`);
  });

  const activityAnswer = answerOf(page, 'activity', '7d');
  const categoryAnswer = answerOf(page, 'categories', '7d');
  await page.goto('/dashboard');
  const week = (await (await activityAnswer).json()) as PublicActivityDto;
  const byCategory = (await (await categoryAnswer).json()) as PublicCategoryDistributionDto;

  const activityCard = page.getByRole('region', { name: 'Posts and comments by day' });
  const categoryCard = page.getByRole('region', { name: 'Posts by category' });
  const activityButton = activityCard.getByRole('button', {
    name: 'Download CSV of the daily activity',
  });
  const categoryButton = categoryCard.getByRole('button', {
    name: 'Download CSV of the posts by category',
  });
  await expect(activityButton).toBeVisible();
  await expect(categoryButton).toBeVisible();

  // The activity file: reached with the keyboard, UTF-8 with a BOM, one row per displayed day.
  await activityButton.focus();
  await expect(activityButton).toBeFocused();
  const before = requests.length;
  const file = await download(page, activityButton);
  await testInfo.attach(file.filename, { body: file.text, contentType: 'text/csv' });
  expect(file.filename).toBe(`orbita-activity-7d-all-${week.generatedAt.slice(0, 10)}.csv`);
  expect([...file.bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const [header, ...rows] = parseCsv(file.text);
  expect(header).toEqual([
    'Period',
    'Category selection',
    'Window start (UTC)',
    'Window end (UTC, exclusive)',
    'Read at (UTC)',
    'Date (UTC)',
    'Posts',
    'Comments',
    'Openings',
    'Day status',
  ]);
  expect(rows).toHaveLength(week.days.length);
  expect(rows.map((row) => row.slice(5, 8))).toEqual(
    week.days.map((day) => [day.date, String(day.posts), String(day.comments)])
  );
  expect(rows.map((row) => row[8])).toEqual(
    week.days.map((day) =>
      day.openingsMeasured && day.openings !== null ? String(day.openings) : 'Not measured'
    )
  );
  for (const row of rows) {
    expect([row[0], row[1], ...row.slice(2, 5)]).toEqual([
      'Last 7 days',
      'All categories',
      week.windowStart,
      week.windowEnd,
      week.generatedAt,
    ]);
  }
  expect(rows.map((row) => row[9]).slice(0, -1)).toEqual(Array(rows.length - 1).fill('Complete'));
  expect(rows.at(-1)![9]).toBe('Partial (counted up to the read time)');
  // The total of the file is the total the page states for the window.
  expect(rows.reduce((sum, row) => sum + Number(row[6]), 0)).toBe(week.totalPosts);
  expect(rows.reduce((sum, row) => sum + Number(row[7]), 0)).toBe(week.totalComments);

  // The same days and counts as the table on the page.
  await activityCard.getByRole('button', { name: 'Data table' }).click();
  const shown = activityCard.getByRole('table').getByRole('row');
  await expect(shown).toHaveCount(rows.length + 1);
  for (const [index, row] of rows.entries()) {
    const line = shown.nth(index + 1);
    await expect(line.getByRole('rowheader')).toContainText(
      UTC_DAY.format(new Date(`${row[5]}T00:00:00Z`))
    );
    await expect(line.getByRole('cell')).toHaveText(row[6]);
  }

  // Exporting asks the server for nothing and writes nothing.
  expect(
    requests.slice(before).filter((entry) => !entry.startsWith('POST /api/forum/posts/'))
  ).toEqual([]);
  expect(requests.some((entry) => entry.startsWith('PUT') || entry.startsWith('DELETE'))).toBe(
    false
  );

  // The category file: every row of the table, "No category" last, shares as the API gives them.
  await categoryButton.focus();
  const categoryFile = await download(page, categoryButton);
  expect(categoryFile.filename).toBe(
    `orbita-categories-7d-${byCategory.generatedAt.slice(0, 10)}.csv`
  );
  const [categoryHeader, ...categoryRows] = parseCsv(categoryFile.text);
  expect(categoryHeader.slice(4)).toEqual([
    'Category',
    'Category slug',
    'Posts',
    'Share of public posts (fraction 0 to 1)',
  ]);
  expect(categoryRows.map((row) => [row[4], row[5], row[6], row[7]])).toEqual(
    byCategory.categories.map((row) => [
      row.category?.name ?? 'No category',
      row.category?.slug ?? '',
      String(row.posts),
      row.share === null ? 'Not applicable' : String(row.share),
    ])
  );
  expect(categoryRows.at(-1)![4]).toBe('No category');
  expect(categoryRows.reduce((sum, row) => sum + Number(row[6]), 0)).toBe(byCategory.totalPosts);
  await categoryCard.getByRole('button', { name: 'Category data table' }).click();
  const table = categoryCard.getByRole('table');
  for (const row of categoryRows) {
    await expect(
      table
        .getByRole('row')
        .filter({ has: page.getByRole('rowheader', { name: row[4], exact: true }) })
    ).toContainText(Number(row[6]).toLocaleString('en-US'));
  }

  // Another window: the keyboard chooses it, and the file is the new selection, from the new answer.
  const monthActivity = answerOf(page, 'activity', '30d');
  await page.getByRole('radio', { name: 'Last 30 days' }).press('Space');
  await expect(page.getByRole('radio', { name: 'Last 30 days' })).toBeChecked();
  const monthBody = (await (await monthActivity).json()) as PublicActivityDto;
  await expect(activityButton).toBeEnabled();
  await expect(activityCard).toContainText('30 days');
  await activityButton.focus();
  const monthFile = await download(page, activityButton);
  expect(monthFile.filename).toBe(
    `orbita-activity-30d-all-${monthBody.generatedAt.slice(0, 10)}.csv`
  );
  const monthRows = parseCsv(monthFile.text).slice(1);
  expect(monthRows).toHaveLength(30);
  expect(monthRows.map((row) => row.slice(5, 8))).toEqual(
    monthBody.days.map((day) => [day.date, String(day.posts), String(day.comments)])
  );
  expect(monthRows[0][0]).toBe('Last 30 days');
  expect(monthRows[0][1]).toBe('All categories');
});

test('nothing is offered while a table is loading or has failed, and a failure never exports made-up rows', async ({
  page,
}) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(`${PUBLIC}/activity?*`, async (route) => {
    await held;
    await route.continue();
  });
  await page.route(`${PUBLIC}/categories?*`, (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ status: 500, detail: 'PSQLException secret-host:5432' }),
    })
  );
  await page.goto('/dashboard');
  const activityCard = page.getByRole('region', { name: 'Posts and comments by day' });
  const categoryCard = page.getByRole('region', { name: 'Posts by category' });

  // Loading and failed: no control at all, so no file can be made.
  await expect(categoryCard.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: /Download CSV/ })).toHaveCount(0);
  release();
  await expect(
    activityCard.getByRole('button', { name: 'Download CSV of the daily activity' })
  ).toBeVisible();
  await expect(categoryCard.getByRole('button', { name: /Download CSV/ })).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('PSQLException');
});

test('the download controls fit narrow screens in both themes', async ({ page }, testInfo) => {
  await page.goto('/dashboard');
  const activityCard = page.getByRole('region', { name: 'Posts and comments by day' });
  await expect(activityCard.getByRole('button', { name: /Download CSV/ })).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Posts by category' })
      .getByRole('button', { name: /Download CSV/ })
  ).toBeVisible();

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
      const box = (await activityCard.getByRole('button', { name: /Download CSV/ }).boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: testInfo.outputPath(`csv-${theme}-${width}.png`),
        fullPage: true,
      });
    }
  }
});
