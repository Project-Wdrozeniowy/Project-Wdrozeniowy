import { randomBytes } from 'node:crypto';
import { request as apiRequest, type APIRequestContext, type Page } from '@playwright/test';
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

// PWDRZ-218: "My data and privacy" on the real stack.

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

const section = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

/** Wider letters than this machine's, as on the Linux runner, must not push anything off screen. */
async function fitsNarrowScreens(page: Page) {
  await page.addStyleTag({ content: '* { letter-spacing: 2px !important; }' });
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 720 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    ).toBeLessThanOrEqual(0);
  }
}

test('a guest reaches the general description from the footer and registration, and nothing personal', async ({
  page,
  request,
}) => {
  const overview = await (await request.get(`${gatewayURL}/api/privacy/data-processing`)).json();
  const personal: string[] = [];
  page.on('request', (call) => {
    // `/users/me` itself is the session check of every visit; all below it is private.
    const path = new URL(call.url()).pathname;
    if (path.startsWith('/api/users/me/') || path.startsWith('/api/analytics/me')) {
      personal.push(path);
    }
  });

  await page.goto('/register');
  await expect(
    page.getByRole('link', { name: 'How Orbita uses your data (opens in a new tab)' })
  ).toHaveAttribute('href', '/privacy');
  await page.goto('/forum');
  await page.getByRole('link', { name: 'How Orbita uses your data' }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'My data and privacy' })).toBeVisible();

  const processing = section(page, 'How your data is processed');
  await expect(processing.getByRole('group')).toHaveCount(overview.categories.length);
  for (const category of overview.categories) {
    await expect(processing).toContainText(category.purpose);
  }
  await expect(section(page, 'Your account details')).toHaveCount(0);
  expect(personal).toEqual([]);

  // By keyboard: a topic opens and shows who can see the data and for how long.
  const account = processing.getByRole('group', { name: 'Your account' });
  await account.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(account.getByText('Who can see it')).toBeVisible();
  await expect(account.getByText('How long it is kept')).toBeVisible();
  const openings = processing.getByRole('group', { name: 'Post openings' });
  await openings.locator('summary').click();
  // The configuration of this stack: the default threshold of 720 hours, cleanup on.
  expect(overview.openingDetails.detailRetention).toBe('PT720H');
  await expect(openings).toContainText('older than 30 days');
  await expect(openings).toContainText('Scheduled cleanup is on');
  await fitsNarrowScreens(page);
});

test('each account sees its own values and choices, and none of another', async ({
  page,
  request,
  account,
}) => {
  const other = await apiRequest.newContext();
  try {
    const stranger = await newMember(other);
    const theirs = await apiSignIn(other, stranger);
    const categories = await (await other.get(`${gatewayURL}/api/forum/categories`)).json();
    const title = `Followed ${account.username}`;
    const created = await other.post(`${gatewayURL}/api/forum/posts`, {
      headers: theirs,
      data: { title, content: 'Worth following.', categoryId: categories[0].id },
    });
    expect(created.status()).toBe(201);
    const { slug } = await created.json();

    const mine = await apiSignIn(request, account);
    const followed = await request.put(`${gatewayURL}/api/forum/posts/${slug}/subscription`, {
      headers: mine,
    });
    expect(followed.ok()).toBe(true);
    const published = await request.put(`${gatewayURL}/api/users/me/analytics-visibility`, {
      headers: mine,
      data: { enabled: true },
    });
    expect(published.status()).toBe(200);

    await signIn(page, account);
    await page.goto('/profile');
    await page.getByRole('link', { name: 'My data and privacy' }).click();
    await expect(section(page, 'Your account details')).toContainText(account.email);
    await expect(section(page, 'Your choices')).toContainText('Public');
    await expect(
      section(page, 'Discussions you’re watching').getByRole('link', { name: title })
    ).toHaveAttribute('href', `/forum/${slug}`);
    await fitsNarrowScreens(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.reload();
    await section(page, 'Your choices')
      .getByRole('button', { name: 'Change storage choices' })
      .click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('switch', { name: 'Recent searches' }).check();
    await dialog.getByRole('button', { name: 'Save choices' }).click();
    await expect(page.getByTestId('choice-recentSearches')).toContainText('Allowed');
    await expect(page.getByTestId('choice-recentSearches')).not.toContainText('Not allowed');
    await expect(page.getByTestId('choice-theme')).toContainText('Not allowed');

    await signOutThroughMenu(page);
    await page.goto('/privacy');
    await expect(section(page, 'Your account details')).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText(account.email);

    await signIn(page, stranger);
    await page.goto('/privacy');
    await expect(section(page, 'Your account details')).toContainText(stranger.email);
    await expect(section(page, 'Your choices')).toContainText('Private');
    await expect(section(page, 'Discussions you’re watching')).not.toContainText(title);
    await expect(page.locator('main')).not.toContainText(account.email);
  } finally {
    await other.dispose();
  }
});

test('a section that cannot be read says so and leaves the others alone', async ({
  page,
  account,
}) => {
  await signIn(page, account);
  // The network drops the request once; nothing is mocked as a success.
  await page.route('**/api/analytics/me', (route) => route.abort(), { times: 1 });
  await page.goto('/privacy');

  const activity = section(page, 'Your activity');
  await expect(activity.getByRole('alert')).toContainText('We could not load your activity.');
  await expect(section(page, 'Your account details')).toContainText(account.email);
  await expect(section(page, 'Discussions you’re watching')).toContainText(
    'You are not watching any discussions yet.'
  );
  await activity.getByRole('button', { name: 'Try again' }).click();
  await expect(activity).toContainText('Upvotes received');
  await expect(activity.getByRole('alert')).toHaveCount(0);
});
