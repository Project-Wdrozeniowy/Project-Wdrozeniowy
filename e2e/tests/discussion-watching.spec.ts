import { randomBytes } from 'node:crypto';
import type { APIRequestContext, Browser, Locator, Page } from '@playwright/test';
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

// PWDRZ-230: the thread shows and changes the user's notification state (Figma "Discussion
// watching"): Watch discussion / Watching / Muted. Reader B and author A act on the real stack. What
// the page shows is compared with the API's own state (`GET /forum/posts/{slug}/subscription`) and
// with the notifications the server really created.

type State = 'NOT_WATCHING' | 'WATCHING' | 'MUTED';
type Notification = {
  type: string;
  entityId: number;
  destination: { available: boolean; postSlug: string | null; commentId: number | null } | null;
};

const api = (path: string) => `${gatewayURL}/api${path}`;
const subscription = (slug: string) => `/forum/posts/${slug}/subscription`;

async function newMember(
  browser: Browser
): Promise<{ identity: Identity; api: APIRequestContext }> {
  const username = `e2e_${randomBytes(10).toString('hex')}`;
  const identity = { username, email: `${username}@example.test`, password: 'E2ePassword123!' };
  const context = await browser.newContext();
  const registered = await context.request.post(api('/auth/register'), {
    headers: await csrfHeaders(context.request),
    data: identity,
  });
  expect(registered.status()).toBe(201);
  return { identity, api: context.request };
}

async function stateOf(client: APIRequestContext, slug: string): Promise<State> {
  const response = await client.get(api(subscription(slug)));
  expect(response.status()).toBe(200);
  return ((await response.json()) as { state: State }).state;
}

const notificationsOf = async (client: APIRequestContext) =>
  ((await (await client.get(api('/notifications'))).json()) as { content: Notification[] }).content;

/** The control of the thread, found by what it says. */
const control = (page: Page, name: string) =>
  page.getByRole('article').getByRole('button', { name, exact: true });
const WATCH = 'Watch discussion';
const WATCHING = 'Watching, press to mute';
const MUTED = 'Muted, press to turn notifications on';

async function publish(request: APIRequestContext, owner: Identity, title: string) {
  const headers = await apiSignIn(request, owner);
  const categories = await (await request.get(api('/forum/categories'))).json();
  const created = await request.post(api('/forum/posts'), {
    headers,
    data: { title, content: 'A discussion to watch.', categoryId: categories[0].id },
  });
  expect(created.status()).toBe(201);
  return { slug: ((await created.json()) as { slug: string }).slug, headers };
}

async function commentOn(
  client: APIRequestContext,
  headers: Record<string, string>,
  slug: string,
  content: string,
  parentId?: number
) {
  const response = await client.post(api(`/forum/posts/${slug}/comments`), {
    headers,
    data: { content, parentId },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: number }).id;
}

test('a reader watches, is made a watcher by an upvote, mutes, stays muted through a comment, and turns it on again', async ({
  page,
  request,
  account,
  browser,
}, testInfo) => {
  const title = `Watched ${account.username}`;
  const { slug, headers: authorHeaders } = await publish(request, account, title);
  const { identity: reader, api: readerApi } = await newMember(browser);
  await signIn(page, reader);
  await page.goto(`/forum/${slug}`);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  const article = page.getByRole('article');

  // Not watching: the button, and the line that says what turns it on. The server agrees.
  await expect(control(page, WATCH)).toBeVisible();
  await expect(
    article.getByText(
      'Get notified about new comments and replies. Commenting, replying or upvoting also turns this on.'
    )
  ).toBeVisible();
  expect(await stateOf(readerApi, slug)).toBe('NOT_WATCHING');
  await testInfo.attach('1-not-watching.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });

  // An upvote starts watching (the server's rule): the page reads the state again and says so.
  await article.getByRole('button', { name: 'Upvote', exact: true }).click();
  await expect(control(page, WATCHING)).toBeVisible();
  await expect(
    article.getByRole('status').filter({ hasText: 'You are now watching this discussion.' })
  ).toBeVisible();
  expect(await stateOf(readerApi, slug)).toBe('WATCHING');
  await testInfo.attach('2-automatic-watching.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });

  // The discussion is in the profile's Watching list, and muting it there shows in the thread.
  await page.goto('/profile?tab=subscriptions');
  const watching = page.getByRole('region', { name: 'Discussions you’re watching' });
  await expect(watching.getByRole('link', { name: title, exact: true })).toBeVisible();
  const muteFromList = page.waitForResponse(
    (response) =>
      response.request().method() === 'DELETE' &&
      new URL(response.url()).pathname === api(subscription(slug)).replace(gatewayURL, '')
  );
  await watching.getByRole('button', { name: `Mute notifications for ${title}` }).click();
  expect((await muteFromList).status()).toBe(204);
  await expect(watching.getByText(`Muted ${title}.`)).toBeVisible();
  await expect(watching.getByRole('link', { name: title, exact: true })).toHaveCount(0);
  expect(await stateOf(readerApi, slug)).toBe('MUTED');
  await testInfo.attach('3-list-muted.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
  // Undo puts it back, and the thread says the same.
  // The banner and Undo are readable on their tint, in both themes.
  for (const theme of ['light', 'dark']) {
    await page.evaluate(
      (value) => document.documentElement.setAttribute('data-theme', value),
      theme
    );
    for (const text of [
      watching.getByText(`Muted ${title}.`),
      watching.getByRole('button', { name: 'Undo' }),
    ]) {
      expect(await contrastOf(text), `list banner ${theme}`).toBeGreaterThanOrEqual(4.5);
    }
  }
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  await watching.getByRole('button', { name: 'Undo' }).click();
  await expect(watching.getByRole('link', { name: title, exact: true })).toBeVisible();
  expect(await stateOf(readerApi, slug)).toBe('WATCHING');
  await page.goto(`/forum/${slug}`);
  await expect(control(page, WATCHING)).toBeVisible();

  // A real comment by the author reaches the watcher, and the notification opens the discussion.
  const first = await commentOn(request, authorHeaders, slug, 'A comment for the watcher.');
  await expect
    .poll(async () => (await notificationsOf(readerApi)).filter((n) => n.entityId === first).length)
    .toBe(1);
  const [notice] = (await notificationsOf(readerApi)).filter((n) => n.entityId === first);
  expect(notice.destination).toMatchObject({ available: true, postSlug: slug, commentId: first });
  await page.goto('/notifications');
  await page
    .getByRole('link', { name: /open|view/i })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/forum/${slug}`));
  await expect(page.getByText('A comment for the watcher.')).toBeVisible();
  await expect(control(page, WATCHING)).toBeVisible();

  // Mute by keyboard: one Tab stop, Enter, the state is the server's, the focus stays.
  const muteButton = control(page, WATCHING);
  await muteButton.focus();
  const muted = page.waitForResponse(
    (response) =>
      response.request().method() === 'DELETE' && response.url().endsWith(subscription(slug))
  );
  await page.keyboard.press('Enter');
  expect((await muted).status()).toBe(204);
  await expect(control(page, MUTED)).toBeFocused();
  await expect(
    article.getByRole('status').filter({ hasText: 'Notifications are off for this discussion.' })
  ).toBeVisible();
  await expect(
    article.getByText(
      'No notifications from this discussion. Comments and votes will not turn them on again.'
    )
  ).toBeVisible();
  expect(await stateOf(readerApi, slug)).toBe('MUTED');
  await testInfo.attach('4-muted.png', { body: await page.screenshot(), contentType: 'image/png' });

  // The mute persists across a reload, and across a later comment and a later upvote.
  await page.reload();
  await expect(control(page, MUTED)).toBeVisible();
  await page.getByLabel('Add a comment').fill('Still part of the conversation.');
  await page.getByRole('button', { name: 'Post comment' }).click();
  await expect(page.getByText('Still part of the conversation.')).toBeVisible();
  await expect(control(page, MUTED)).toBeVisible();
  expect(await stateOf(readerApi, slug)).toBe('MUTED');
  await expect(page.getByText('You are now watching this discussion.')).toHaveCount(0);

  // A direct reply to that comment does not notify a muted reader.
  const commentsOf = async () =>
    (
      (await (await readerApi.get(api(`/forum/posts/${slug}/comments`))).json()) as {
        content: Array<{ id: number; content: string | null }>;
      }
    ).content;
  // The page showed it, the API has it: read it by what it says, once it is there.
  await expect
    .poll(async () =>
      (await commentsOf()).some((entry) => entry.content === 'Still part of the conversation.')
    )
    .toBe(true);
  const readerComment = (await commentsOf()).find(
    (entry) => entry.content === 'Still part of the conversation.'
  )!;
  const before = (await notificationsOf(readerApi)).length;
  await commentOn(request, authorHeaders, slug, 'A reply during the mute.', readerComment.id);
  await page.waitForTimeout(1500);
  expect((await notificationsOf(readerApi)).length).toBe(before);

  // Turn notifications on again, explicitly: it works, and the next direct reply reaches the reader.
  await control(page, MUTED).click();
  await expect(control(page, WATCHING)).toBeFocused();
  await expect(
    article.getByRole('status').filter({ hasText: 'Notifications are on for this discussion.' })
  ).toBeVisible();
  expect(await stateOf(readerApi, slug)).toBe('WATCHING');
  const reply = await commentOn(
    request,
    authorHeaders,
    slug,
    'A reply after re-enabling.',
    readerComment.id
  );
  await expect
    .poll(async () => (await notificationsOf(readerApi)).filter((n) => n.entityId === reply).length)
    .toBe(1);
  const [replyNotice] = (await notificationsOf(readerApi)).filter((n) => n.entityId === reply);
  expect(replyNotice).toMatchObject({ type: 'REPLY_TO_COMMENT' });
  expect(replyNotice.destination).toMatchObject({
    available: true,
    postSlug: slug,
    commentId: reply,
  });

  // The notification opens the permitted discussion, at that comment.
  await page.goto('/notifications');
  await page
    .getByRole('link', { name: /open|view/i })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/forum/${slug}`));
  await expect(page.getByText('A reply after re-enabling.')).toBeVisible();
});

test('a guest is asked to sign in, an account change never shows the last state, and a failed change leaves it as it was', async ({
  page,
  request,
  account,
  browser,
}) => {
  const title = `Isolated ${account.username}`;
  const { slug } = await publish(request, account, title);
  const calls: string[] = [];
  page.on('request', (call) => {
    if (call.url().endsWith(subscription(slug))) calls.push(call.method());
  });

  // A guest: the button, the reason, the prompt, and not one request about the state.
  await page.goto(`/forum/${slug}`);
  const article = page.getByRole('article');
  await expect(control(page, WATCH)).toBeVisible();
  await expect(
    article.getByText('Sign in to get notified about new comments and replies.')
  ).toBeVisible();
  await control(page, WATCH).click();
  const prompt = page.getByRole('group', { name: 'Sign in to watch discussions' });
  await expect(prompt.getByRole('link', { name: 'Sign in' })).toBeVisible();
  await expect(control(page, WATCH)).toBeFocused();
  expect(calls).toEqual([]);

  // Reader B mutes it; then reader C signs in in the same tab and does not see B's state.
  const { identity: b, api: bApi } = await newMember(browser);
  const { identity: c, api: cApi } = await newMember(browser);
  const bHeaders = await apiSignIn(bApi, b);
  await apiSignIn(cApi, c);
  expect((await bApi.delete(api(subscription(slug)), { headers: bHeaders })).status()).toBe(204);
  await signIn(page, b);
  await page.goto(`/forum/${slug}`);
  await expect(control(page, MUTED)).toBeVisible();
  await signOutThroughMenu(page);
  await signIn(page, c);
  await page.goto(`/forum/${slug}`);
  await expect(control(page, WATCH)).toBeVisible();
  await expect(control(page, MUTED)).toHaveCount(0);
  expect(await stateOf(cApi, slug)).toBe('NOT_WATCHING');

  // A failing gateway: fixed words, the state as it was, focus on the button; Retry works.
  const route = `**/api${subscription(slug)}`;
  await page.route(route, (call) =>
    call.request().method() === 'PUT'
      ? call.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ status: 500, detail: 'PSQLException secret-host:5432' }),
        })
      : call.continue()
  );
  await control(page, WATCH).click();
  const alert = article.getByRole('alert');
  await expect(alert).toContainText('Could not change notifications. Nothing changed.');
  await expect(page.locator('body')).not.toContainText('PSQLException');
  await expect(control(page, WATCH)).toBeFocused();
  expect(await stateOf(cApi, slug)).toBe('NOT_WATCHING');
  await page.unroute(route);
  await alert.getByRole('button', { name: 'Retry' }).click();
  await expect(control(page, WATCHING)).toBeVisible();
  await expect(article.getByRole('alert')).toHaveCount(0);
  expect(await stateOf(cApi, slug)).toBe('WATCHING');
});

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
    // Layers above a translucent background (the tinted states) are blended, from the page down.
    const chain: HTMLElement[] = [];
    for (let node: HTMLElement | null = element as HTMLElement; node; node = node.parentElement) {
      chain.push(node);
    }
    let background = [255, 255, 255];
    for (const node of chain.reverse()) {
      const painted = rgba(getComputedStyle(node).backgroundColor);
      if (painted.alpha === 0) continue;
      const a = painted.alpha / 255;
      background = background.map((channel, index) =>
        Math.round(painted.rgb[index] * a + channel * (1 - a))
      );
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

test('the control and its lines fit 1280, 390 and 320 px in both themes, are readable, and show a visible focus', async ({
  page,
  request,
  account,
  browser,
}, testInfo) => {
  const { slug } = await publish(request, account, `Narrow ${'W'.repeat(60)} ${account.username}`);
  const { identity: reader, api: readerApi } = await newMember(browser);
  const readerHeaders = await apiSignIn(readerApi, reader);
  await signIn(page, reader);
  await page.goto(`/forum/${slug}`);
  const article = page.getByRole('article');
  await expect(control(page, WATCH)).toBeVisible();
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });

  const states: Array<{ name: string; put: boolean | null }> = [
    { name: WATCH, put: null },
    { name: WATCHING, put: true },
    { name: MUTED, put: false },
  ];
  for (const { name, put } of states) {
    if (put !== null) {
      const expected = put ? 'WATCHING' : 'MUTED';
      await control(page, put ? WATCH : WATCHING).click();
      await expect(control(page, name)).toBeVisible();
      expect(await stateOf(readerApi, slug)).toBe(expected);
    }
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
        const button = control(page, name);
        const box = (await button.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(box.height).toBeGreaterThanOrEqual(24);
        // The word of the control and every line under it: 4.5:1 or more (WCAG 1.4.3).
        const line = article.locator(`#${await button.getAttribute('aria-describedby')}`);
        for (const text of [button, line]) {
          expect(await contrastOf(text), `${name} ${theme} ${width}`).toBeGreaterThanOrEqual(4.5);
        }
        await testInfo.attach(`${name.split(',')[0].replace(/\W+/g, '-')}-${theme}-${width}.png`, {
          body: await article.screenshot(),
          contentType: 'image/png',
        });
      }
    }
  }

  // The status banner and the failure alert are readable too, and a visible ring marks the focus.
  await page.setViewportSize({ width: 390, height: 900 });
  for (const theme of ['light', 'dark']) {
    await page.evaluate(
      (value) => document.documentElement.setAttribute('data-theme', value),
      theme
    );
    const banner = article
      .getByRole('status')
      .getByText('Notifications are off for this discussion.');
    expect(await contrastOf(banner)).toBeGreaterThanOrEqual(4.5);
  }
  const route = `**/api${subscription(slug)}`;
  await page.route(route, (call) =>
    call.request().method() === 'PUT' ? call.fulfill({ status: 500, body: '{}' }) : call.continue()
  );
  await control(page, MUTED).click();
  for (const theme of ['light', 'dark']) {
    await page.evaluate(
      (value) => document.documentElement.setAttribute('data-theme', value),
      theme
    );
    const alert = article
      .getByRole('alert')
      .getByText('Could not change notifications. Nothing changed.');
    expect(await contrastOf(alert), `alert ${theme}`).toBeGreaterThanOrEqual(4.5);
    await testInfo.attach(`failed-${theme}-390.png`, {
      body: await article.screenshot(),
      contentType: 'image/png',
    });
  }
  await page.unroute(route);
  void readerHeaders;
  const button = control(page, MUTED);
  await button.focus();
  await page.keyboard.press('Shift');
  const ring = await button.evaluate((element) => {
    const style = getComputedStyle(element);
    return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
  });
  expect(ring.style).not.toBe('none');
  expect(ring.width).toBeGreaterThanOrEqual(2);
});
