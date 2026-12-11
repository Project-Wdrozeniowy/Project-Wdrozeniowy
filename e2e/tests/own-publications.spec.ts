import { randomUUID } from 'node:crypto';
import {
  test,
  expect,
  gatewayURL,
  apiSignIn,
  signIn,
  signOutThroughMenu,
} from '../support/fixtures.js';

type Row = {
  postId: number;
  title: string;
  openingsInWindow: number | null;
  commentsInWindow: number;
  totalOpenings: number;
  totalComments: number;
};
type Page = { period: string; openingsCoverage: string; posts: { content: Row[] } };

// PWDRZ-206: the author compares their own posts, against the real stack. On a fresh stack the
// collection of openings started today, so both windows are only partly covered.
test('the author compares their posts, inspects the platform and opens one', async ({
  page,
  request,
  account,
}, testInfo) => {
  const headers = await apiSignIn(request, account);
  const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
  const posts: { title: string; slug: string }[] = [];
  // The quiet post has a title of one long word, which must not widen a narrow page.
  for (const name of [`Quiet${'x'.repeat(60)}`, 'Busy']) {
    const created = await request.post(`${gatewayURL}/api/forum/posts`, {
      headers,
      data: {
        title: `${name} ${account.username}`,
        content: 'A post whose author compares it with another.',
        categoryId: categories[0].id,
      },
    });
    expect(created.status()).toBe(201);
    posts.push((await created.json()) as { title: string; slug: string });
  }
  const [quiet, busy] = posts;
  for (const openingId of [randomUUID(), randomUUID()]) {
    const opened = await request.post(`${gatewayURL}/api/forum/posts/${busy.slug}/openings`, {
      headers,
      data: { openingId },
    });
    expect(opened.status()).toBe(204);
  }
  const read = async (period: string, sort: string) =>
    (await (
      await request.get(
        `${gatewayURL}/api/analytics/me/posts?period=${period}&sort=${sort}&direction=desc`
      )
    ).json()) as Page;

  await signIn(page, account);
  await page.goto('/profile');
  await page.getByRole('link', { name: 'Compare my posts' }).click();
  await expect(page).toHaveURL(/\/profile\/publications$/);
  await expect(page.getByRole('heading', { name: 'Compare my posts' })).toBeVisible();

  // Same posts, same order and same numbers as the API answers.
  const list = page.getByRole('list', { name: 'Your posts' });
  const week = await read('7d', 'openings');
  expect(week.posts.content.map((row) => row.title)).toEqual([busy.title, quiet.title]);
  const rows = list.getByRole('listitem');
  await expect(rows).toHaveCount(2);
  for (const [index, row] of week.posts.content.entries()) {
    await expect(rows.nth(index).getByRole('link', { name: row.title })).toBeVisible();
    await expect(rows.nth(index)).toContainText(`${row.openingsInWindow}openings`);
  }
  expect(week.openingsCoverage).toBe('PARTIAL');
  await expect(page.getByText(/they cover only part of this period/)).toBeVisible();

  // Every value of a post, by keyboard.
  const details = rows.first().getByRole('button', { name: `Details for ${busy.title}` });
  await details.focus();
  await page.keyboard.press('Enter');
  await expect(details).toHaveAttribute('aria-expanded', 'true');
  const first = week.posts.content[0];
  await expect(rows.first().getByRole('definition')).toHaveText([
    String(first.openingsInWindow),
    String(first.commentsInWindow),
    '0',
    '0',
    '0',
    String(first.totalOpenings),
    String(first.totalComments),
  ]);
  const platform = page.getByRole('region', { name: 'Whole platform' });
  await expect(platform).toContainText(/\d+ posts · \d+ comments · \d+ openings/);
  await testInfo.attach('publications-desktop.png', {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });

  // The window changes everything that takes part in it.
  const mine = page.waitForResponse((r) => r.url().includes('/analytics/me/posts?period=30d'));
  const theirs = page.waitForResponse((r) =>
    r.url().includes('/analytics/public/comparison?period=30d')
  );
  await page.getByRole('radio', { name: '7 days' }).focus();
  await page.keyboard.press('ArrowRight');
  expect((await mine).status()).toBe(200);
  expect((await theirs).status()).toBe(200);
  await expect(rows.first()).toContainText('Openings, 30 days');
  await expect(platform.getByRole('link', { name: 'Platform analytics' })).toHaveAttribute(
    'href',
    '/dashboard?period=30d'
  );

  // The narrow layouts stay inside the page.
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(rows.first()).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), {
        message: `No horizontal page overflow at ${width}px`,
      })
      .toBe(true);
    await testInfo.attach(`publications-${width}.png`, {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    });
  }
  await page.setViewportSize({ width: 1280, height: 720 });

  await rows
    .first()
    .getByRole('link', { name: `View insights of ${busy.title}` })
    .click();
  await expect(page).toHaveURL(new RegExp(`/forum/${busy.slug}#insights$`));
  await expect(page.getByRole('region', { name: 'Author insights' })).toBeVisible();

  await signOutThroughMenu(page);
  await page.goto('/profile/publications');
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByText(busy.title)).toHaveCount(0);

  await testInfo.attach('publications-evidence.json', {
    body: JSON.stringify({ fixture: posts.map((post) => post.slug), week }),
    contentType: 'application/json',
  });
});
