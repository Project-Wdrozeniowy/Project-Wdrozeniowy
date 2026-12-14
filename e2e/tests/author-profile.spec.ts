import { randomBytes } from 'node:crypto';
import type { APIRequestContext, Browser } from '@playwright/test';
import {
  test,
  expect,
  gatewayURL,
  apiSignIn,
  csrfHeaders,
  signIn,
  type Identity,
} from '../support/fixtures.js';

type Profile = {
  username: string;
  displayName: string | null;
  bio: string | null;
  role: string;
  postCount: number;
  commentCount: number;
  createdAt: string;
  email?: string;
};
type Listed = { content: Array<{ slug: string; title: string }>; totalElements: number };

// PWDRZ-189: the public page of an author, `/users/:username`. A guest reaches it from the search
// and from a post, sees only the public fields and the published posts, and the own profile and
// the settings keep the editing. What is shown is compared with the API's own answers.

const DISPLAY_NAME = 'Ada Public';
const BIO = 'Writes about public things.\nSecond line of the bio.';

async function setUp(request: APIRequestContext, account: Identity, posts: number) {
  const headers = await apiSignIn(request, account);
  const updated = await request.patch(`${gatewayURL}/api/users/me`, {
    headers,
    data: { displayName: DISPLAY_NAME, bio: BIO },
  });
  expect(updated.status()).toBe(200);
  const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
  const titles: string[] = [];
  for (let index = 0; index < posts; index++) {
    const title = `Public ${String(index).padStart(2, '0')} ${account.username}`;
    const created = await request.post(`${gatewayURL}/api/forum/posts`, {
      headers,
      data: { title, content: 'A public post.', categoryId: categories[0].id },
    });
    expect(created.status()).toBe(201);
    titles.push(title);
  }
  // A draft is private: it must never appear on the public page.
  const draft = await request.post(`${gatewayURL}/api/forum/posts`, {
    headers,
    data: {
      title: `Private draft ${account.username}`,
      content: 'Not public.',
      categoryId: categories[0].id,
      draft: true,
    },
  });
  expect(draft.status()).toBe(201);
  return titles;
}

const publicProfile = async (request: APIRequestContext, username: string) =>
  (await (await request.get(`${gatewayURL}/api/users/${username}`)).json()) as Profile;

const authored = async (request: APIRequestContext, username: string, size = 50) =>
  (await (
    await request.get(
      `${gatewayURL}/api/forum/posts?author=${username}&page=0&size=${size}&sort=createdAt`
    )
  ).json()) as Listed;

async function newMember(browser: Browser): Promise<Identity> {
  const username = `e2e_${randomBytes(10).toString('hex')}`;
  const identity = { username, email: `${username}@example.test`, password: 'E2ePassword123!' };
  const context = await browser.newContext();
  const registered = await context.request.post(`${gatewayURL}/api/auth/register`, {
    headers: await csrfHeaders(context.request),
    data: identity,
  });
  expect(registered.status()).toBe(201);
  await context.close();
  return identity;
}

test('a guest opens an author from the search, sees the public fields and the published posts, and pages', async ({
  page,
  request,
  account,
}, testInfo) => {
  await setUp(request, account, 12);
  const profile = await publicProfile(request, account.username);
  await testInfo.attach('public-profile.json', {
    body: JSON.stringify(profile, null, 2),
    contentType: 'application/json',
  });
  // The contract itself carries no private field.
  expect(profile).not.toHaveProperty('email');
  expect(profile.postCount).toBe(12);

  // From the search, by keyboard.
  await page.goto(`/search?q=${account.username}&type=USER`);
  const result = page.getByRole('link', { name: new RegExp(account.username) }).first();
  await result.focus();
  await expect(result).toHaveAttribute('href', `/users/${account.username}`);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/users/${account.username}$`));

  // The public fields, as the API has them.
  await expect(page.getByRole('heading', { level: 1, name: DISPLAY_NAME })).toBeVisible();
  const card = page.getByRole('region', { name: 'Profile' });
  await expect(card.getByText(`@${account.username}`)).toBeVisible();
  await expect(card.getByText('Member', { exact: true })).toBeVisible();
  await expect(card.getByText('12 Posts')).toBeVisible();
  await expect(card.getByText(`${profile.commentCount} Comments`)).toBeVisible();
  await expect(card.getByText('Writes about public things.', { exact: false })).toBeVisible();
  const joined = new Date(profile.createdAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
  });
  await expect(card.getByText(`Joined ${joined}`)).toBeVisible();

  // Nothing private, and no editor: the own profile and the settings keep those.
  await expect(page.locator('body')).not.toContainText(account.email);
  await expect(page.getByRole('link', { name: /edit profile/i })).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('link', { name: 'Settings' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Comments', exact: true })).toHaveCount(0);

  // The published posts: 10, then the rest by "Load more", newest first, without the draft.
  const posts = page.getByRole('region', { name: `Posts by ${DISPLAY_NAME}` });
  await expect(posts.getByRole('article')).toHaveCount(10);
  const listed = await authored(request, account.username);
  expect(listed.totalElements).toBe(12);
  for (const [index, post] of listed.content.slice(0, 10).entries()) {
    await expect(posts.getByRole('article').nth(index).getByRole('heading')).toHaveText(post.title);
  }
  await posts.getByRole('button', { name: 'Load more' }).click();
  await expect(posts.getByRole('article')).toHaveCount(12);
  await expect(posts.getByRole('button', { name: 'Load more' })).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('Private draft');

  // A post opens, and Back returns to the author's page.
  const first = listed.content[0];
  await posts.getByRole('link', { name: first.title, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/forum/${first.slug}$`));
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/users/${account.username}$`));
  await expect(page.getByRole('heading', { level: 1, name: DISPLAY_NAME })).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: `Posts by ${DISPLAY_NAME}` })
      .getByRole('article')
      .first()
  ).toBeVisible();
});

test('the author of a post leads to the public page, on the post and on its card, and a reload keeps it', async ({
  page,
  request,
  account,
}) => {
  const titles = await setUp(request, account, 2);
  const slug = (await authored(request, account.username)).content[0].slug;

  // From the post page.
  await page.goto(`/forum/${slug}`);
  const article = page.getByRole('article').first();
  await article.getByRole('link', { name: DISPLAY_NAME, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/users/${account.username}$`));
  await expect(page.getByRole('heading', { level: 1, name: DISPLAY_NAME })).toBeVisible();

  // A direct URL and a reload show the same page.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: DISPLAY_NAME })).toBeVisible();
  await expect(
    page.getByRole('region', { name: `Posts by ${DISPLAY_NAME}` }).getByRole('article')
  ).toHaveCount(2);

  // From the card of the post in the forum feed.
  await page.goto('/forum');
  const card = page.getByRole('article').filter({ hasText: titles[1] });
  await card.getByRole('link', { name: DISPLAY_NAME, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/users/${account.username}$`));
});

test('a missing user is the same page as a hidden one, with no posts asked for and no server text', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (call) => {
    const url = new URL(call.url());
    if (url.pathname === '/api/forum/posts') requests.push(url.search);
  });

  const missing = `no_such_user_${randomBytes(6).toString('hex')}`;
  await page.goto(`/users/${missing}`);

  await expect(
    page.getByRole('heading', { level: 1, name: 'This profile is not available' })
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to the forum' })).toHaveAttribute(
    'href',
    '/forum'
  );
  await expect(page.locator('body')).not.toContainText(/User not found|PSQLException/);
  expect(requests.filter((search) => search.includes('author='))).toEqual([]);
  await page.getByRole('link', { name: 'Back to the forum' }).click();
  await expect(page).toHaveURL(/\/forum$/);
});

test('an author without posts says so, and a failing gateway shows a fixed message with a retry', async ({
  page,
  browser,
}) => {
  const quiet = await newMember(browser);
  await page.goto(`/users/${quiet.username}`);
  await expect(page.getByRole('heading', { level: 1, name: quiet.username })).toBeVisible();
  await expect(page.getByText(`${quiet.username} has not published a post yet.`)).toBeVisible();

  // Only the author's own address fails: the session check (`/api/users/me`) must keep working.
  const route = `**/api/users/${quiet.username}`;
  await page.route(route, (call) =>
    call.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ status: 500, detail: 'PSQLException secret-host:5432' }),
    })
  );
  await page.goto(`/users/${quiet.username}`);
  await expect(page.getByRole('alert')).toContainText(
    'We could not load this profile. Please try again.'
  );
  await expect(page.locator('body')).not.toContainText('PSQLException');

  await page.unroute(route);
  await page.getByRole('button', { name: /try again|retry/i }).click();
  await expect(page.getByRole('heading', { level: 1, name: quiet.username })).toBeVisible();
});

test('the own username is the public view with a way to the own profile, which keeps the editing', async ({
  page,
  request,
  account,
  browser,
}) => {
  await setUp(request, account, 1);
  await signIn(page, account);

  await page.goto(`/users/${account.username}`);
  await expect(page.getByRole('heading', { level: 1, name: DISPLAY_NAME })).toBeVisible();
  await expect(page.getByText('This is how others see your profile.')).toBeVisible();
  await expect(page.getByRole('link', { name: /edit profile/i })).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(account.email);

  await page.getByRole('link', { name: 'Open your profile' }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole('link', { name: 'Edit profile' })).toBeVisible();

  // Another signed-in member sees the same public view, without that note.
  const other = await newMember(browser);
  await page.context().clearCookies();
  await signIn(page, other);
  await page.goto(`/users/${account.username}`);
  await expect(page.getByRole('heading', { level: 1, name: DISPLAY_NAME })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open your profile' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /edit profile/i })).toHaveCount(0);
});

test('the page fits narrow screens in both themes, long names and posts included', async ({
  page,
  request,
  account,
}, testInfo) => {
  await setUp(request, account, 3);
  const headers = await apiSignIn(request, account);
  const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
  await request.post(`${gatewayURL}/api/forum/posts`, {
    headers,
    data: {
      title: `Long ${'W'.repeat(100)} ${account.username}`,
      content: 'A post with a long title.',
      categoryId: categories[0].id,
    },
  });

  await page.goto(`/users/${account.username}`);
  await expect(page.getByRole('heading', { level: 1, name: DISPLAY_NAME })).toBeVisible();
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
        path: testInfo.outputPath(`author-${theme}-${width}.png`),
        fullPage: true,
      });
    }
  }
});
