import { randomBytes } from 'node:crypto';
import type { APIRequestContext, Browser, Locator, Page } from '@playwright/test';
import {
  test,
  expect,
  gatewayURL,
  apiSignIn,
  csrfHeaders,
  signIn,
  type Identity,
} from '../support/fixtures.js';

// PWDRZ-215: the owner withdraws a published post and restores it from the UI, on the real stack.
// Owner A, a separate member B and a guest look at the original URL, the feed and the public
// analytics before the withdrawal, while the post is withdrawn and after it is restored. What the
// page shows is compared with the API's own answers; the backend rules are not reimplemented.

const api = (path: string) => `${gatewayURL}/api${path}`;
const NOT_FOUND = 'Post not found';

async function registerMember(
  browser: Browser
): Promise<{ identity: Identity; api: APIRequestContext }> {
  const context = await browser.newContext();
  const username = `e2e_${randomBytes(10).toString('hex')}`;
  const identity = { username, email: `${username}@example.test`, password: 'E2ePassword123!' };
  const response = await context.request.post(api('/auth/register'), {
    headers: await csrfHeaders(context.request),
    data: identity,
  });
  expect(response.status()).toBe(201);
  return { identity, api: context.request };
}

/** A second browser, as a returning visitor who already answered the storage banner. */
async function newPage(browser: Browser): Promise<Page> {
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

async function publish(request: APIRequestContext, owner: Identity, title: string, tag: string) {
  const headers = await apiSignIn(request, owner);
  const categories = await (await request.get(api('/forum/categories'))).json();
  const created = await request.post(api('/forum/posts'), {
    headers,
    data: {
      title,
      content: 'A post the owner will withdraw.',
      categoryId: categories[0].id,
      tags: [tag],
    },
  });
  expect(created.status()).toBe(201);
  const post = (await created.json()) as { id: number; slug: string };
  for (const text of ['First comment', 'Second comment']) {
    const comment = await request.post(api(`/forum/posts/${post.slug}/comments`), {
      headers,
      data: { content: text },
    });
    expect(comment.status()).toBe(201);
  }
  return post;
}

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

const heading = (page: Page, title: string) => page.getByRole('heading', { level: 1, name: title });
const toast = (page: Page, text: string) =>
  page.locator('[data-sonner-toast]').filter({ hasText: text });

type Totals = { totalPosts: number; totalComments: number };
const totals = async (guest: APIRequestContext): Promise<Totals> =>
  (await (await guest.get(api('/analytics/public/activity?period=7d'))).json()) as Totals;

test('the owner withdraws and restores a post; the member and the guest see the API’s rules at every step', async ({
  page,
  request,
  browser,
  account,
}, testInfo) => {
  const tag = `vis${randomBytes(4).toString('hex')}`;
  const title = `Withdrawn ${account.username}`;
  const post = await publish(request, account, title, tag);
  const url = `/forum/${post.slug}`;
  const guest = (await browser.newContext()).request;
  const member = await registerMember(browser);
  const memberPage = await newPage(browser);
  await signIn(memberPage, member.identity);
  const guestPage = await newPage(browser);
  const memberHeaders = await apiSignIn(member.api, member.identity);

  // The public summary counts only what is public now (PWDRZ-212): turn it on to watch it too.
  const ownerHeaders = await apiSignIn(request, account);
  expect(
    (
      await request.put(api('/users/me/analytics-visibility'), {
        headers: ownerHeaders,
        data: { enabled: true },
      })
    ).status()
  ).toBe(200);
  const summaryOf = async () =>
    (await (
      await guest.get(api(`/analytics/public/profiles/${account.username}/summary?period=7d`))
    ).json()) as {
      postCount: number;
      commentCount: number;
    };

  // ---- Before: public, and only its owner is offered the control ----------------------------
  const before = await totals(guest);
  expect(await summaryOf()).toEqual(expect.objectContaining({ postCount: 1, commentCount: 2 }));
  expect((await guest.get(api(`/forum/posts/${post.slug}`))).status()).toBe(200);
  const feedOf = async (viewer: APIRequestContext) =>
    (
      (await (await viewer.get(api(`/forum/posts?author=${account.username}`))).json()) as {
        content: { slug: string }[];
      }
    ).content.map((item) => item.slug);
  expect(await feedOf(guest)).toContain(post.slug);
  const tagsOf = async () =>
    ((await (await guest.get(api('/forum/tags'))).json()) as { slug: string }[]).map(
      (item) => item.slug
    );
  expect(await tagsOf()).toContain(tag);

  await guestPage.goto(url);
  await expect(heading(guestPage, title)).toBeVisible();
  await memberPage.goto(url);
  await expect(heading(memberPage, title)).toBeVisible();
  for (const viewer of [guestPage, memberPage]) {
    await expect(
      viewer.getByRole('button', { name: /Withdraw post|Restore publication/ })
    ).toHaveCount(0);
  }
  // Another account cannot operate it either: the server refuses, and nothing changes.
  expect(
    (
      await member.api.patch(api(`/forum/posts/${post.slug}`), {
        headers: memberHeaders,
        data: { status: 'DRAFT' },
      })
    ).status()
  ).toBe(403);
  expect((await guest.get(api(`/forum/posts/${post.slug}`))).status()).toBe(200);

  await signIn(page, account);
  await page.goto(url);
  await expect(heading(page, title)).toBeVisible();
  const article = page.getByRole('article');
  await expect(article.getByRole('button', { name: 'Edit post' })).toBeVisible();

  // ---- Withdraw, by keyboard: the question first, the safe choice focused -------------------
  const withdrawTrigger = article.getByRole('button', { name: 'Withdraw post' });
  await withdrawTrigger.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('alertdialog', { name: 'Withdraw this post?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Keep published' })).toBeFocused();
  for (const text of [
    /only you can see this post/i,
    /public statistics/i,
    /restore it at any time/i,
  ]) {
    await expect(dialog.getByText(text)).toBeVisible();
  }
  await testInfo.attach('confirm-withdraw.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
  // Nothing happened yet.
  expect((await guest.get(api(`/forum/posts/${post.slug}`))).status()).toBe(200);
  // Escape keeps it and hands the focus back.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(withdrawTrigger).toBeFocused();
  expect((await guest.get(api(`/forum/posts/${post.slug}`))).status()).toBe(200);

  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Withdraw', exact: true })).toBeFocused();
  const changed = page.waitForResponse(
    (response) =>
      response.url() === api(`/forum/posts/${post.slug}`) && response.request().method() === 'PATCH'
  );
  await page.keyboard.press('Enter');
  const patch = await changed;
  expect(patch.status()).toBe(200);
  expect(patch.request().postDataJSON()).toEqual({ status: 'DRAFT' });
  expect((await patch.json()).status).toBe('DRAFT');

  await expect(toast(page, 'Post withdrawn. Only you can see it now.')).toBeVisible();
  await expect(article.getByRole('button', { name: 'Restore publication' })).toBeFocused();
  await expect(page.getByRole('note', { name: 'This post is withdrawn' })).toBeVisible();
  await expect(article.getByText('draft', { exact: true })).toBeVisible();
  await testInfo.attach('withdrawn-owner.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });

  // The state is the server's: it survives a reload, and the owner keeps the access the contract gives.
  await page.reload();
  await expect(heading(page, title)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Restore publication' })).toBeVisible();
  expect(
    ((await (await request.get(api(`/forum/posts/${post.slug}`))).json()) as { status: string })
      .status
  ).toBe('DRAFT');
  const mine = (await (await request.get(api('/analytics/me/posts'))).json()) as {
    posts: { content: { slug: string; status: string }[] };
  };
  expect(mine.posts.content.find((row) => row.slug === post.slug)?.status).toBe('DRAFT');

  // ---- While withdrawn: the API's rules, as the guest and the member meet them ---------------
  for (const viewer of [guest, member.api]) {
    expect((await viewer.get(api(`/forum/posts/${post.slug}`))).status()).toBe(404);
    expect((await viewer.get(api(`/forum/posts/${post.slug}/comments`))).status()).toBe(404);
  }
  expect(await feedOf(guest)).not.toContain(post.slug);
  expect(await tagsOf()).not.toContain(tag);
  const hidden = await totals(guest);
  expect(hidden.totalPosts).toBe(before.totalPosts - 1);
  expect(hidden.totalComments).toBe(before.totalComments - 2);
  expect(await summaryOf()).toEqual(expect.objectContaining({ postCount: 0, commentCount: 0 }));

  // A page that was open when it happened says "not found" when it next asks, never the old text.
  await memberPage.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
  );
  await expect(memberPage.getByRole('heading', { name: NOT_FOUND })).toBeVisible();
  await expect(heading(memberPage, title)).toHaveCount(0);
  // And the old URL, opened fresh, is the same for the guest.
  await guestPage.goto(url);
  await expect(guestPage.getByRole('heading', { name: NOT_FOUND })).toBeVisible();
  await guestPage.goto('/forum');
  await expect(guestPage.getByRole('link', { name: title, exact: true })).toHaveCount(0);
  // The public summary on the owner's public page agrees with the API.
  await guestPage.goto(`/users/${account.username}`);
  await expect(
    guestPage.getByRole('region', { name: 'Activity summary' }).locator('dd')
  ).toHaveText(['0', '0']);

  // ---- Restore, from the owner's own list of publications -----------------------------------
  await page.goto('/profile/publications');
  const row = page.getByRole('listitem').filter({ hasText: title });
  await expect(row.getByText(/^Draft ·/)).toBeVisible();
  await row.getByRole('button', { name: `Details for ${title}` }).click();
  await row.getByRole('button', { name: 'Restore publication' }).click();
  const restoreDialog = row.getByRole('alertdialog', { name: 'Publish this post again?' });
  await expect(restoreDialog.getByRole('button', { name: 'Keep withdrawn' })).toBeFocused();
  await expect(restoreDialog.getByText(/original date/i)).toBeVisible();
  await restoreDialog.getByRole('button', { name: 'Publish again' }).click();
  await expect(toast(page, 'Post published again. Everyone can read it.')).toBeVisible();
  await expect(row.getByRole('button', { name: 'Withdraw post' })).toBeFocused();
  await expect(row.getByText(/^Published ·/)).toBeVisible();

  // ---- After: public again, with its comments and numbers back --------------------------------
  const restored = await guest.get(api(`/forum/posts/${post.slug}`));
  expect(restored.status()).toBe(200);
  expect((await restored.json()) as { title: string; status: string }).toMatchObject({
    title,
    status: 'PUBLISHED',
  });
  expect(
    (
      (await (await guest.get(api(`/forum/posts/${post.slug}/comments`))).json()) as {
        totalElements: number;
      }
    ).totalElements
  ).toBe(2);
  expect(await feedOf(guest)).toContain(post.slug);
  expect(await tagsOf()).toContain(tag);
  const again = await totals(guest);
  expect(again.totalPosts).toBe(before.totalPosts);
  expect(again.totalComments).toBe(before.totalComments);
  expect(await summaryOf()).toEqual(expect.objectContaining({ postCount: 1, commentCount: 2 }));
  await memberPage.reload();
  await expect(heading(memberPage, title)).toBeVisible();
  await guestPage.goto(url);
  await expect(heading(guestPage, title)).toBeVisible();
  await guestPage.goto(`/users/${account.username}`);
  await expect(
    guestPage.getByRole('region', { name: 'Activity summary' }).locator('dd')
  ).toHaveText(['1', '2']);
});

test('a failed change says so in fixed words and leaves the post as it was', async ({
  page,
  request,
  account,
}) => {
  const post = await publish(
    request,
    account,
    `Refused ${account.username}`,
    `vis${randomBytes(4).toString('hex')}`
  );
  await signIn(page, account);
  await page.goto(`/forum/${post.slug}`);
  const route = `**/api/forum/posts/${post.slug}`;
  await page.route(route, (call) =>
    call.request().method() === 'PATCH'
      ? call.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ status: 500, detail: 'PSQLException secret-host:5432' }),
        })
      : call.continue()
  );
  await page.getByRole('button', { name: 'Withdraw post' }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Withdraw', exact: true })
    .click();

  const alert = page.getByRole('alertdialog').getByRole('alert');
  await expect(alert).toContainText('We could not withdraw this post. Nothing was changed.');
  await expect(alert).toBeFocused();
  await expect(page.locator('body')).not.toContainText('PSQLException');
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
  expect(
    ((await (await request.get(api(`/forum/posts/${post.slug}`))).json()) as { status: string })
      .status
  ).toBe('PUBLISHED');

  // Once the gateway answers again, Try again withdraws it.
  await page.unroute(route);
  await page.getByRole('alertdialog').getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: 'Restore publication' })).toBeFocused();
  expect(
    ((await (await request.get(api(`/forum/posts/${post.slug}`))).json()) as { status: string })
      .status
  ).toBe('DRAFT');
});

test('the question fits 1280, 390 and 320px in both themes with a visible focus ring', async ({
  page,
  request,
  account,
}, testInfo) => {
  const post = await publish(
    request,
    account,
    `Narrow ${account.username}`,
    `vis${randomBytes(4).toString('hex')}`
  );
  await signIn(page, account);
  await page.goto(`/forum/${post.slug}`);
  await page.getByRole('button', { name: 'Withdraw post' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Withdraw this post?' });
  await expect(dialog).toBeVisible();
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
      const box = (await dialog.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      // Every word of the question is at least 4.5:1 on what it sits on (WCAG 1.4.3).
      for (const text of [
        dialog.getByText('Withdraw this post?'),
        dialog.getByText(/only you can see this post/i),
        dialog.getByText(/restore it at any time/i),
        dialog.getByRole('button', { name: 'Keep published' }),
        dialog.getByRole('button', { name: 'Withdraw', exact: true }),
      ]) {
        expect(await contrastOf(text), `${theme} ${width}`).toBeGreaterThanOrEqual(4.5);
      }
      for (const name of ['Keep published', 'Withdraw']) {
        const button = (await dialog.getByRole('button', { name, exact: true }).boundingBox())!;
        expect(button.height).toBeGreaterThanOrEqual(24);
        expect(button.x + button.width).toBeLessThanOrEqual(width);
      }
      await testInfo.attach(`confirm-${theme}-${width}.png`, {
        body: await dialog.screenshot(),
        contentType: 'image/png',
      });
    }
  }
  const keep = dialog.getByRole('button', { name: 'Keep published' });
  await keep.focus();
  await page.keyboard.press('Shift');
  const ring = await keep.evaluate((button) => {
    const style = getComputedStyle(button);
    return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
  });
  expect(ring.style).not.toBe('none');
  expect(ring.width).toBeGreaterThanOrEqual(2);
});
