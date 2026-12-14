import { randomUUID } from 'node:crypto';
import type { Page, Response } from '@playwright/test';
import type { PublicActivityComparisonDto } from '../../frontend/src/shared/api/generated/models/publicActivityComparisonDto.dto.js';
import type { PublicActivityDto } from '../../frontend/src/shared/api/generated/models/publicActivityDto.dto.js';
import type { PublicCategoryDistributionDto } from '../../frontend/src/shared/api/generated/models/publicCategoryDistributionDto.dto.js';
import { test, expect, gatewayURL, apiSignIn } from '../support/fixtures.js';
import { fixtureSql } from '../support/managedDatabase.js';

type Period = '7d' | '30d';
const PUBLIC = `${gatewayURL}/api/analytics/public`;
const publicUrl = (endpoint: string, period: Period) => `${PUBLIC}/${endpoint}?period=${period}`;

function holdRequest() {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { pending, release };
}

const answerOf = (page: Page, endpoint: string, period: Period) =>
  page.waitForResponse(
    (response) =>
      response.url() === publicUrl(endpoint, period) && response.request().method() === 'GET'
  );

/** The three public answers the dashboard asks for one window, read from the browser's own calls. */
async function answersOf(responses: Response[]) {
  const [activity, comparison, categories] = await Promise.all(
    responses.map((response) => response.json())
  );
  return {
    activity: activity as PublicActivityDto,
    comparison: comparison as PublicActivityComparisonDto,
    categories: categories as PublicCategoryDistributionDto,
    bodies: await Promise.all(responses.map((response) => response.text())),
  };
}

function countsInWindows(comparison: PublicActivityComparisonDto) {
  const timestamp = (value: string) => `'${new Date(value).toISOString()}'::timestamptz`;
  const bounds = [comparison.current, comparison.previous]
    .map(({ start, end }, i) => `(${i}, ${timestamp(start)}, ${timestamp(end)})`)
    .join(', ');
  return JSON.parse(
    fixtureSql(`SELECT json_agg(json_build_object(
      'posts', (SELECT count(*) FROM posts p
        WHERE p.status IN ('PUBLISHED', 'LOCKED') AND p.created_at >= w.from_utc AND p.created_at < w.to_utc),
      'comments', (SELECT count(*) FROM comments c JOIN posts p ON p.id = c.post_id
        WHERE p.status IN ('PUBLISHED', 'LOCKED') AND c.status = 'VISIBLE'
        AND c.created_at >= w.from_utc AND c.created_at < w.to_utc)
    ) ORDER BY w.position) FROM (VALUES ${bounds}) w(position, from_utc, to_utc);`)
  ) as Array<{ posts: number; comments: number }>;
}

test('a guest opens the dashboard directly and after a reload, and sees what the public API counts', async ({
  page,
  request,
  account,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  // The earlier posts land in the previous 7d and previous 30d respectively.
  const marker = randomUUID().replaceAll('-', '').slice(0, 12);
  const headers = await apiSignIn(request, account);
  const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
  for (const [title, draft, daysAgo] of [
    [`Guest dashboard ${marker}`, false, 0],
    [`Previous week ${marker}`, false, 9],
    [`Previous month ${marker}`, false, 38],
    [`Private draft ${marker}`, true, 0],
  ] as const) {
    const created = await request.post(`${gatewayURL}/api/forum/posts`, {
      headers,
      data: {
        title,
        content: 'Counted by the guest dashboard.',
        categoryId: categories[0].id,
        draft,
      },
    });
    expect(created.status()).toBe(201);
    if (!draft) {
      const { id, slug } = (await created.json()) as { id: number; slug: string };
      const comment = await request.post(`${gatewayURL}/api/forum/posts/${slug}/comments`, {
        headers,
        data: { content: 'A comment the guest dashboard counts.' },
      });
      expect(comment.status()).toBe(201);
      expect(Number.isSafeInteger(id) && id > 0).toBe(true);
      if (daysAgo > 0) {
        fixtureSql(`UPDATE posts SET created_at=now()-interval '${daysAgo} days' WHERE id=${id};
          UPDATE comments SET created_at=now()-interval '${daysAgo} days' WHERE post_id=${id};`);
      } else {
        const hidden = await request.post(`${gatewayURL}/api/forum/posts/${slug}/comments`, {
          headers,
          data: { content: 'Hidden comparison control row.' },
        });
        expect(hidden.status()).toBe(201);
        const { id: commentId } = (await hidden.json()) as { id: number };
        expect(Number.isSafeInteger(commentId) && commentId > 0).toBe(true);
        fixtureSql(`UPDATE comments SET status='HIDDEN' WHERE id=${commentId} AND post_id=${id};`);
      }
    }
  }

  const calls: string[] = [];
  page.on('request', (call) => {
    if (call.url().includes('/api/'))
      calls.push(`${call.method()} ${new URL(call.url()).pathname}`);
  });

  const figures = page.getByRole('region', { name: 'Key figures' });
  const detail = page.getByRole('region', { name: 'Compared with the previous period' });
  const chart = page.getByRole('region', { name: 'Posts and comments by day' });
  const categoryCard = page.getByRole('region', { name: 'Posts by category' });

  async function checkWindow(period: Period, responses: Response[]) {
    const { activity, comparison, categories: byCategory, bodies } = await answersOf(responses);
    await testInfo.attach(`${period}-activity.json`, {
      body: JSON.stringify(activity, null, 2),
      contentType: 'application/json',
    });

    // The control data: the same operations, asked outside the page. Nothing else is counting.
    const control = (await (
      await request.get(publicUrl('activity', period))
    ).json()) as PublicActivityDto;
    expect(control.totalPosts).toBe(activity.totalPosts);
    expect(control.totalComments).toBe(activity.totalComments);
    expect(activity.totalPosts).toBeGreaterThanOrEqual(1);
    expect(activity.totalComments).toBeGreaterThanOrEqual(1);

    // One total for the window everywhere it appears.
    expect(comparison.posts.current).toBe(activity.totalPosts);
    expect(comparison.comments.current).toBe(activity.totalComments);
    expect(byCategory.totalPosts).toBe(activity.totalPosts);
    const [current, previous] = countsInWindows(comparison);
    expect(comparison.period).toBe(period);
    expect(comparison.current.end).toBe(comparison.generatedAt);
    expect(comparison.previous.end).toBe(comparison.current.start);
    const length = (window: { start: string; end: string }) =>
      Date.parse(window.end) - Date.parse(window.start);
    expect(length(comparison.current)).toBe(length(comparison.previous));
    const comparisonTable = detail.getByRole('table');
    for (const [key, name] of [
      ['posts', 'Posts'],
      ['comments', 'Comments'],
    ] as const) {
      expect(comparison[key].current).toBe(current[key]);
      expect(comparison[key].previous).toBe(previous[key]);
      expect(comparison[key].change).toBe(current[key] - previous[key]);
      const row = comparisonTable
        .getByRole('row')
        .filter({ has: page.getByRole('rowheader', { name }) });
      const cells = row.getByRole('cell');
      await expect(cells.nth(0)).toHaveText(current[key].toLocaleString('en-US'));
      await expect(cells.nth(1)).toHaveText(previous[key].toLocaleString('en-US'));
      const delta = current[key] - previous[key];
      await expect(cells.nth(2)).toContainText(
        `${delta > 0 ? '+' : ''}${delta.toLocaleString('en-US').replace('-', '−')}`
      );
      if (previous[key] === 0) {
        expect(comparison[key].changePercent).toBeNull();
        await expect(cells.nth(3)).toContainText('n/a');
      } else {
        const rounded =
          (Math.sign(delta) * Math.round(Math.abs((delta * 1000) / previous[key]))) / 10;
        expect(comparison[key].changePercent).toBe(rounded || 0);
        // Grouped as the reader sees it: a large change reads "+2,000.0%", not "+2000.0%".
        const magnitude = Math.abs(rounded).toLocaleString('en-US', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        });
        const displayed = `${rounded > 0 ? '+' : rounded < 0 ? '−' : ''}${magnitude}%`;
        await expect(cells.nth(3)).toHaveText(displayed);
      }
    }
    const times = detail.getByRole('region', { name: 'Comparison windows' }).locator('time');
    for (const [index, utc] of [
      comparison.current.start,
      comparison.current.end,
      comparison.previous.start,
      comparison.previous.end,
    ].entries()) {
      await expect(times.nth(index)).toHaveAttribute('datetime', utc);
    }
    await expect(detail).toContainText('The current UTC day is still in progress');
    await testInfo.attach(`${period}-comparison.json`, {
      body: JSON.stringify({ expected: { current, previous }, observed: comparison }, null, 2),
      contentType: 'application/json',
    });
    // The figure itself, not any text that happens to contain the digits.
    await expect(
      figures.getByText(activity.totalPosts.toLocaleString('en-US'), { exact: true }).first()
    ).toBeVisible();
    await expect(
      figures.getByText(activity.totalComments.toLocaleString('en-US'), { exact: true }).first()
    ).toBeVisible();
    await expect(chart).toContainText(
      `${activity.totalPosts.toLocaleString('en-US')} public ${activity.totalPosts === 1 ? 'post' : 'posts'} and ${activity.totalComments.toLocaleString('en-US')} ${activity.totalComments === 1 ? 'comment' : 'comments'} in this window`
    );
    await expect(categoryCard).toContainText(
      `${activity.totalPosts.toLocaleString('en-US')} public ${activity.totalPosts === 1 ? 'post' : 'posts'}`
    );

    // The window and the read time are the response's, in UTC, and nothing says it is live.
    await expect(chart.locator('time[datetime]', { hasText: 'UTC' })).toHaveAttribute(
      'datetime',
      activity.generatedAt
    );
    await expect(chart).toContainText('(end exclusive), UTC');
    await expect(chart).toContainText('Counts for today may grow.');
    // The page's own words (the top posts list holds other people's titles).
    for (const region of [figures, chart, categoryCard]) {
      await expect(region).not.toContainText(/real-time|realtime|\blive\b/i);
    }

    // One bar per day of the window, as in the design.
    await expect(chart.locator('rect[data-point="measured"]')).toHaveCount(activity.days.length);

    // The table lists the response's days and adds up to the same total.
    const toggle = chart.getByRole('button', { name: 'Data table' });
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
    const table = chart.getByRole('table');
    await expect(table.getByRole('row')).toHaveCount(activity.days.length + 1);
    const posts = await table.locator('tbody td').allTextContents();
    expect(posts.map(Number).reduce((sum, value) => sum + value, 0)).toBe(activity.totalPosts);
    await chart.getByRole('radio', { name: 'Posts' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(chart.getByRole('radio', { name: 'Comments' })).toBeChecked();
    await expect(table.getByRole('columnheader', { name: 'Comments' })).toBeVisible();
    const comments = await table.locator('tbody td').allTextContents();
    expect(comments.map(Number).reduce((sum, value) => sum + value, 0)).toBe(
      activity.totalComments
    );
    await chart.getByRole('radio', { name: 'Comments' }).focus();
    await page.keyboard.press('ArrowLeft');
    await expect(chart.getByRole('radio', { name: 'Posts' })).toBeChecked();

    // Public data only: no draft, no reader or author identity.
    for (const body of bodies) {
      expect(body).not.toContain(marker);
      expect(body).not.toContain(account.username);
      expect(body).not.toContain(account.email);
    }
    return activity;
  }

  // Direct entry: no sign-in, no redirect.
  let answered = [
    answerOf(page, 'activity', '7d'),
    answerOf(page, 'comparison', '7d'),
    answerOf(page, 'categories', '7d'),
  ];
  await page.goto('/dashboard');
  expect(new URL(page.url()).pathname).toBe('/dashboard');
  await expect(page.getByRole('heading', { name: 'Analytics Dashboard', level: 1 })).toBeVisible();
  const week = await checkWindow('7d', await Promise.all(answered));

  // The longer notes fit narrow screens, in both themes: nothing pushes the page sideways.
  for (const theme of ['light', 'dark']) {
    await page.evaluate(
      (value) => document.documentElement.setAttribute('data-theme', value),
      theme
    );
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
      ).toBe(true);
      await page.screenshot({
        path: testInfo.outputPath(`dashboard-guest-${theme}-${width}.png`),
        fullPage: true,
      });
    }
  }
  await page.setViewportSize({ width: 1280, height: 720 });

  // A reload is the same page, again for a guest and again with the week.
  answered = [
    answerOf(page, 'activity', '7d'),
    answerOf(page, 'comparison', '7d'),
    answerOf(page, 'categories', '7d'),
  ];
  await page.reload();
  expect(new URL(page.url()).pathname).toBe('/dashboard');
  expect(new URL(page.url()).searchParams.get('activityTable')).toBe('1');
  expect(new URL(page.url()).searchParams.get('metric')).toBe('posts');
  const reloaded = await checkWindow('7d', await Promise.all(answered));
  expect(reloaded.totalPosts).toBe(week.totalPosts);

  // The 30 day window is chosen with the keyboard and asked from the API.
  answered = [
    answerOf(page, 'activity', '30d'),
    answerOf(page, 'comparison', '30d'),
    answerOf(page, 'categories', '30d'),
  ];
  const month = page.getByRole('radio', { name: 'Last 30 days' });
  await page.getByRole('radio', { name: 'Last 7 days' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(month).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Last 7 days' })).not.toBeChecked();
  const longWindow = await checkWindow('30d', await Promise.all(answered));
  expect(longWindow.totalPosts).toBeGreaterThanOrEqual(week.totalPosts);
  expect(longWindow.days).toHaveLength(30);

  // A guest asked for the public figures only, with reads only.
  expect(calls).not.toContain('GET /api/analytics/me');
  expect(calls.filter((entry) => entry.startsWith('GET /api/analytics/'))).toEqual(
    expect.arrayContaining([
      'GET /api/analytics/public/activity',
      'GET /api/analytics/public/comparison',
      'GET /api/analytics/public/categories',
    ])
  );
  expect(calls.some((entry) => !entry.startsWith('GET '))).toBe(false);
});

test('a failing analytics backend shows fixed failure states and never a success figure', async ({
  page,
}) => {
  const fail = (endpoint: string) =>
    page.route(`${PUBLIC}/${endpoint}?*`, (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ status: 500, detail: 'PSQLException secret-host:5432' }),
      })
    );
  await fail('activity');
  await fail('comparison');

  await page.goto('/dashboard');
  const figures = page.getByRole('region', { name: 'Key figures' });
  const chart = page.getByRole('region', { name: 'Posts and comments by day' });

  // No number, no graph and no server text: fixed words, an alert and a way to retry.
  await expect(figures.getByText('Comparison could not be loaded')).toBeVisible();
  await expect(figures.getByText(/^\d[\d,]*$/)).toHaveCount(0);
  await expect(chart.getByRole('alert')).toContainText('We could not load this. Please try again.');
  await expect(chart.getByRole('group', { name: /^Posts per day,/ })).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('PSQLException');
  await expect(page.locator('body')).not.toContainText('secret-host');

  // The category card is a separate source: it still answers.
  await expect(page.getByRole('region', { name: 'Posts by category' })).toContainText(
    /public posts?/
  );

  // Once the backend answers again, Retry shows the real chart.
  await page.unroute(`${PUBLIC}/activity?*`);
  const answered = answerOf(page, 'activity', '7d');
  await chart.getByRole('button', { name: 'Try again' }).click();
  expect((await answered).status()).toBe(200);
  await expect(chart.getByRole('group', { name: /^Posts per day,/ })).toBeVisible();
  await expect(chart.getByRole('alert')).toHaveCount(0);
});

test('comparison recovers independently and stays readable at 390px in both themes', async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  const url = publicUrl('comparison', '7d');
  const detail = page.getByRole('region', { name: 'Compared with the previous period' });
  const save = async (name: string) => {
    await testInfo.attach(name, {
      body: await page.screenshot({ fullPage: true, animations: 'disabled' }),
      contentType: 'image/png',
    });
  };
  const saveBothWidths = async (state: string) => {
    await save(`PWDRZ-181-desktop-${state}`);
    await page.setViewportSize({ width: 390, height: 844 });
    await save(`PWDRZ-181-390-${state}`);
    await page.setViewportSize({ width: 1440, height: 1000 });
  };
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });

  const initial = holdRequest();
  const retryResponse = holdRequest();
  let requests = 0;
  await page.route(url, async (route) => {
    requests++;
    if (requests === 1) {
      await initial.pending;
      await route.abort();
    } else {
      await retryResponse.pending;
      await route.continue();
    }
  });
  await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
  await expect(detail.getByRole('status', { name: 'Loading comparison' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Posts by category' })).toContainText(
    /public posts?/
  );
  await expect(page.getByRole('region', { name: 'Posts and comments by day' })).toContainText(
    /public posts?/
  );
  await saveBothWidths('loading');

  initial.release();
  const retry = detail.getByRole('button', { name: /^Try(?:ing)? again/i });
  await expect(retry).toBeVisible();
  await retry.focus();
  await saveBothWidths('first-error-retry-focus');
  await page.keyboard.press('Enter');
  await expect(retry).toBeFocused();
  await expect(retry).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Enter');
  await expect.poll(() => requests).toBe(2);
  retryResponse.release();
  const table = detail.getByRole('table');
  await expect(table).toBeVisible();
  await expect(
    detail.getByRole('heading', { name: 'Compared with the previous period' })
  ).toBeFocused();
  await page.getByRole('heading', { name: 'Analytics Dashboard', exact: true }).click();
  await save('PWDRZ-181-desktop-values');
  await page.unroute(url);

  await page.clock.setFixedTime(Date.now() + 61_000);
  const refresh = holdRequest();
  await page.route(url, async (route) => {
    await refresh.pending;
    await route.abort();
  });
  await page.getByRole('radio', { name: 'Last 7 days' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Last 30 days' })).toBeChecked();
  await expect(detail).toContainText('same length');
  await page.keyboard.press('ArrowLeft');
  await expect(detail.getByText('Updating…', { exact: true })).toBeVisible();
  await expect(table).toBeVisible();
  await saveBothWidths('updating');
  refresh.release();
  await expect(detail).toContainText('Stale');
  await expect(table).toBeVisible();
  await saveBothWidths('stale');
  await page.unroute(url);

  await retry.press('Enter');
  await expect(detail).not.toContainText('Stale');
  await page.getByRole('heading', { name: 'Analytics Dashboard', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(table).toHaveCount(0);
  const mobile = detail.getByRole('group', { name: 'Comparison values' });
  await expect(mobile.getByRole('heading', { name: 'Posts' })).toBeVisible();
  await expect(mobile.getByRole('heading', { name: 'Comments' })).toBeVisible();
  // Posts, comments and openings: one group each.
  await expect(mobile.getByText('Previous', { exact: true })).toHaveCount(3);
  await expect(page.getByRole('complementary')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await save('PWDRZ-181-390-light');
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await save('PWDRZ-181-390-dark');
  await testInfo.attach('PWDRZ-181-390-accessibility.yml', {
    body: await detail.ariaSnapshot(),
    contentType: 'text/plain',
  });
});
