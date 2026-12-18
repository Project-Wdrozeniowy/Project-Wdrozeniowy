import type { Locator, Page } from '@playwright/test';
import { test, expect, gatewayURL, apiSignIn, signIn } from '../support/fixtures.js';

// PWDRZ-236: the guest card in the sidebar promises only what a member can do today. Saving posts is
// not available (the member's Save is disabled, "Not available yet") and the feed is not
// personalized, so neither is promised; sign-in and registration keep working. The sidebar is shown
// from 1024px up; below that the header and its account menu carry Sign in and Sign up.
const COPY = 'Sign in to publish posts, comment, vote and subscribe to discussions.';

/** The computed text colour of an element against the first opaque background above it, as a ratio. */
async function contrastOf(locator: Locator): Promise<number> {
  return locator.evaluate((element) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    const rgba = (value: string) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = '#000';
      context.fillStyle = value;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return { rgb: [r, g, b], alpha: a };
    };
    let node: HTMLElement | null = element as HTMLElement;
    let background = [0, 0, 0];
    while (node) {
      const painted = rgba(getComputedStyle(node).backgroundColor);
      if (painted.alpha === 255) {
        background = painted.rgb;
        break;
      }
      node = node.parentElement;
    }
    const text = rgba(getComputedStyle(element).color).rgb;
    const luminance = ([r, g, b]: number[]) => {
      const f = (v: number) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const [high, low] = [luminance(text), luminance(background)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
  });
}

const sidebar = (page: Page) => page.getByRole('complementary');

test('a guest is invited to what members can do, and Sign in and Sign up still work', async ({
  page,
  request,
  account,
}, testInfo) => {
  const headers = await apiSignIn(request, account);
  const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
  const created = await request.post(`${gatewayURL}/api/forum/posts`, {
    headers,
    data: {
      title: `Invitation ${account.username}`,
      content: 'A post.',
      categoryId: categories[0].id,
    },
  });
  expect(created.status()).toBe(201);
  const { slug } = (await created.json()) as { slug: string };

  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/forum', `/forum/${slug}`, '/dashboard']) {
      await page.goto(path);
      const card = sidebar(page).filter({ hasText: 'Join the community' });
      await expect(card, `${path} at ${width}px`).toBeVisible();
      await expect(card.getByText(COPY, { exact: true })).toBeVisible();
      // Nothing is promised that a member cannot do.
      await expect(card).not.toContainText(/\bsav(e|es|ed|ing)\b|bookmark|personali[sz]/i);
    }
  }

  // The links lead to the pages that exist, and back again.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/forum');
  await sidebar(page).getByRole('link', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
  await page.goto('/forum');
  await sidebar(page).getByRole('link', { name: 'Sign up', exact: true }).click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.getByLabel('Username', { exact: true })).toBeVisible();

  // Every word of the card, the two links included, is at least 4.5:1 in both themes, and the card is whole.
  await page.goto('/forum');
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
  const card = sidebar(page).filter({ hasText: 'Join the community' });
  for (const theme of ['light', 'dark']) {
    await page.evaluate(
      (value) => document.documentElement.setAttribute('data-theme', value),
      theme
    );
    for (const width of [1440, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
      ).toBe(true);
      for (const text of [
        card.getByText('Join the community'),
        card.getByText(COPY),
        card.getByRole('link', { name: 'Sign in', exact: true }),
        card.getByRole('link', { name: 'Sign up', exact: true }),
      ]) {
        expect(await contrastOf(text), `${theme} ${width}`).toBeGreaterThanOrEqual(4.5);
      }
      await testInfo.attach(`guest-card-${theme}-${width}.png`, {
        body: await card.screenshot(),
        contentType: 'image/png',
      });
    }
  }
});

test('below 1024px the sidebar is not shown, and a guest still has Sign in and Sign up', async ({
  page,
}) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/forum');
    await expect(page.getByRole('heading', { level: 1, name: 'Forum' })).toBeVisible();
    await expect(sidebar(page)).toHaveCount(0);
    // Hidden by the layout below 1024px: in the page, but not on screen or in the accessibility tree.
    await expect(page.getByText('Join the community')).toBeHidden();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    ).toBe(true);
    // The way in is the account menu of the header.
    await page.getByRole('banner').getByRole('button', { name: 'Account menu' }).click();
    await expect(
      page.getByRole('banner').getByRole('link', { name: 'Sign in', exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole('banner').getByRole('link', { name: 'Sign up', exact: true })
    ).toBeVisible();
    await page.keyboard.press('Escape');
  }
});

test('a member has no invitation, and what is not available says so instead of being promised', async ({
  page,
  request,
  account,
}) => {
  const headers = await apiSignIn(request, account);
  const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
  const created = await request.post(`${gatewayURL}/api/forum/posts`, {
    headers,
    data: { title: `Member ${account.username}`, content: 'A post.', categoryId: categories[0].id },
  });
  const { slug } = (await created.json()) as { slug: string };
  await signIn(page, account);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto(`/forum/${slug}`);
  await expect(
    page.getByRole('heading', { level: 1, name: `Member ${account.username}` })
  ).toBeVisible();
  // The member's own card first: only then is "no invitation" a statement and not a loading state.
  await expect(sidebar(page).getByRole('link', { name: 'Profile' })).toBeVisible();
  await expect(page.getByText('Join the community')).toHaveCount(0);
  await expect(sidebar(page).getByRole('link', { name: 'Sign in', exact: true })).toHaveCount(0);
  // Saving is still not available, and says so: the guest card no longer promises it.
  const save = page.getByRole('article').getByRole('button', { name: /^Save/ });
  await expect(save).toBeDisabled();
  await expect(save).toHaveAttribute('title', 'Not available yet');
});

test('every action the invitation names leads a guest to sign in, so the sentence stays true', async ({
  page,
  request,
  account,
}) => {
  const headers = await apiSignIn(request, account);
  const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
  const title = `Promised ${account.username}`;
  const created = await request.post(`${gatewayURL}/api/forum/posts`, {
    headers,
    data: { title, content: 'A post.', categoryId: categories[0].id },
  });
  const { slug } = (await created.json()) as { slug: string };
  await page.setViewportSize({ width: 1440, height: 900 });

  const post = `/forum/${slug}`;
  await page.goto(post);
  await expect(sidebar(page).getByText(COPY, { exact: true })).toBeVisible();
  const article = page.getByRole('article');

  // "vote"
  await article.getByRole('button', { name: 'Upvote', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  // "subscribe to discussions"
  await page.goto(post);
  await article.getByRole('button', { name: 'Watch discussion' }).click();
  await page
    .getByRole('group', { name: 'Sign in to watch discussions' })
    .getByRole('link', { name: 'Sign in' })
    .click();
  await expect(page).toHaveURL(/\/login$/);
  // "comment"
  await page.goto(post);
  await expect(page.getByText('to leave a comment.')).toBeVisible();
  await page.getByRole('link', { name: 'Sign in', exact: true }).last().click();
  await expect(page).toHaveURL(/\/login$/);
  // "publish posts"
  await page.goto('/forum');
  await page.getByRole('button', { name: /Create Post/ }).click();
  await expect(page).toHaveURL(/\/login$/);
});
