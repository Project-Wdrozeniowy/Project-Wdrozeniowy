import { randomBytes } from 'node:crypto';
import type { APIRequestContext, Browser, Page } from '@playwright/test';
import {
  test,
  expect,
  gatewayURL,
  apiSignIn,
  csrfHeaders,
  signIn,
  type Identity,
} from '../support/fixtures.js';

type Comment = {
  id: number;
  content: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  replies: Comment[];
};
type Notification = { type: string };

// PWDRZ-193: a member edits their own comment in place. The thread keeps its order, a reload shows
// the saved text in the same place, a cancel keeps the original, another member and a deleted
// comment cannot be edited, and an edit creates no comment, no notification and no opening.

const ORIGINAL = 'My first words on this.';

async function newMember(
  browser: Browser
): Promise<{ identity: Identity; api: APIRequestContext }> {
  const username = `e2e_${randomBytes(10).toString('hex')}`;
  const identity = { username, email: `${username}@example.test`, password: 'E2ePassword123!' };
  const context = await browser.newContext();
  const registered = await context.request.post(`${gatewayURL}/api/auth/register`, {
    headers: await csrfHeaders(context.request),
    data: identity,
  });
  expect(registered.status()).toBe(201);
  return { identity, api: context.request };
}

/** A post by the account with this thread: another member's comment, the account's own, a reply. */
async function setUp(request: APIRequestContext, account: Identity, browser: Browser) {
  const headers = await apiSignIn(request, account);
  const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
  const created = await request.post(`${gatewayURL}/api/forum/posts`, {
    headers,
    data: {
      title: `Editable ${account.username}`,
      content: 'A post.',
      categoryId: categories[0].id,
    },
  });
  expect(created.status()).toBe(201);
  const { slug } = await created.json();
  const other = await newMember(browser);
  const otherHeaders = await apiSignIn(other.api, other.identity);
  const comment = async (
    api: APIRequestContext,
    h: Record<string, string>,
    content: string,
    parentId?: number
  ) => {
    const response = await api.post(`${gatewayURL}/api/forum/posts/${slug}/comments`, {
      headers: h,
      data: { content, parentId },
    });
    expect(response.status()).toBe(201);
    return (await response.json()).id as number;
  };
  // The other member follows the post, so a real comment would notify them (an edit must not).
  expect(
    (
      await other.api.put(`${gatewayURL}/api/forum/posts/${slug}/subscription`, {
        headers: otherHeaders,
      })
    ).status()
  ).toBe(204);
  const first = await comment(other.api, otherHeaders, 'A first comment by someone else.');
  const mine = await comment(request, headers, ORIGINAL);
  const reply = await comment(other.api, otherHeaders, 'A reply under my comment.', mine);
  const last = await comment(other.api, otherHeaders, 'A last comment by someone else.');
  return { slug, headers, other, otherHeaders, ids: { first, mine, reply, last } };
}

const thread = async (request: APIRequestContext, slug: string) =>
  (
    (await (
      await request.get(`${gatewayURL}/api/forum/posts/${slug}/comments?page=0&size=20`)
    ).json()) as {
      content: Comment[];
    }
  ).content;

const flat = (comments: Comment[]): Comment[] =>
  comments.flatMap((entry) => [entry, ...flat(entry.replies)]);
const order = async (page: Page) =>
  page.locator('li[id^="comment-"]').evaluateAll((items) => items.map((item) => item.id));
const notifications = async (api: APIRequestContext) =>
  (
    (await (await api.get(`${gatewayURL}/api/notifications`)).json()) as { content: Notification[] }
  ).content.filter((entry) => entry.type === 'COMMENT_ON_POST').length;
const viewCount = async (request: APIRequestContext, slug: string) =>
  (await (await request.get(`${gatewayURL}/api/forum/posts/${slug}`)).json()).viewCount as number;

test('the author edits their comment in place by keyboard, and a reload shows it in the same place', async ({
  page,
  request,
  account,
  browser,
}, testInfo) => {
  const { slug, other, ids } = await setUp(request, account, browser);
  await signIn(page, account);
  const writes: string[] = [];
  page.on('request', (call) => {
    if (call.method() !== 'GET' && call.url().includes('/api/')) {
      writes.push(`${call.method()} ${new URL(call.url()).pathname}`);
    }
  });
  await page.goto(`/forum/${slug}`);
  await expect(page.getByText(ORIGINAL)).toBeVisible();
  const before = await order(page);
  expect(before).toEqual([ids.first, ids.mine, ids.reply, ids.last].map((id) => `comment-${id}`));
  const viewsBefore = await viewCount(request, slug);
  const countBefore = (await (await request.get(`${gatewayURL}/api/forum/posts/${slug}`)).json())
    .commentCount;
  const followerBefore = await notifications(other.api);
  expect(followerBefore).toBeGreaterThan(0);
  writes.length = 0;

  // Only the own comment offers Edit.
  await expect(page.getByRole('button', { name: /^Edit comment/ })).toHaveCount(1);
  const edit = page.getByRole('button', { name: `Edit comment by ${account.username}` });
  await edit.focus();
  await page.keyboard.press('Enter');
  const box = page.getByRole('textbox', { name: /^Edit your comment/ });
  await expect(box).toBeFocused();
  await expect(box).toHaveValue(ORIGINAL);

  // Save is for a changed, non-blank text.
  const save = page.getByRole('button', { name: 'Save', exact: true }).last();
  await expect(save).toHaveAttribute('aria-disabled', 'true');
  await box.fill('   ');
  await expect(save).toHaveAttribute('aria-disabled', 'true');
  const edited = 'My corrected words, with “quotes”, a comma and an emoji 😀.';
  await box.fill(edited);
  await expect(save).not.toHaveAttribute('aria-disabled');
  const patch = page.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' &&
      new URL(response.url()).pathname === `/api/forum/comments/${ids.mine}`
  );
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(save).toBeFocused();
  await page.keyboard.press('Enter');
  const answer = await patch;
  expect(answer.status()).toBe(200);
  expect(JSON.parse(answer.request().postData() ?? '{}')).toEqual({ content: edited });

  // Shown in place, the focus back on Edit, the thread untouched.
  await expect(page.getByText(edited)).toBeVisible();
  await expect(box).toHaveCount(0);
  await expect(edit).toBeFocused();
  expect(await order(page)).toEqual(before);
  await expect(page.getByText('A reply under my comment.')).toBeVisible();

  // Nothing but the one PATCH was sent: no comment, no opening, no other write.
  expect(writes).toEqual([`PATCH /api/forum/comments/${ids.mine}`]);
  expect(await viewCount(request, slug)).toBe(viewsBefore);
  expect(
    (await (await request.get(`${gatewayURL}/api/forum/posts/${slug}`)).json()).commentCount
  ).toBe(countBefore);
  expect(await notifications(other.api)).toBe(followerBefore);

  // The server has it, in the same place, with the replies it had; a reload shows the same.
  const saved = await thread(request, slug);
  const mine = flat(saved).find((entry) => entry.id === ids.mine)!;
  expect(mine.content).toBe(edited);
  expect(Date.parse(mine.updatedAt)).toBeGreaterThanOrEqual(Date.parse(mine.createdAt));
  expect(mine.replies.map((entry) => entry.id)).toEqual([ids.reply]);
  expect(flat(saved).map((entry) => entry.id)).toEqual([ids.first, ids.mine, ids.reply, ids.last]);
  await testInfo.attach('thread-after-edit.json', {
    body: JSON.stringify(saved, null, 2),
    contentType: 'application/json',
  });
  await page.reload();
  await expect(page.getByText(edited)).toBeVisible();
  expect(await order(page)).toEqual(before);
});

test('a cancel keeps the original, and a failed save keeps the typed text and says why in fixed words', async ({
  page,
  request,
  account,
  browser,
}) => {
  const { slug, ids } = await setUp(request, account, browser);
  await signIn(page, account);
  await page.goto(`/forum/${slug}`);
  const edit = page.getByRole('button', { name: `Edit comment by ${account.username}` });

  // Cancel.
  await edit.click();
  const box = page.getByRole('textbox', { name: /^Edit your comment/ });
  await box.fill('Something I will not keep.');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByText(ORIGINAL)).toBeVisible();
  await expect(page.getByText('Something I will not keep.')).toHaveCount(0);
  await expect(edit).toBeFocused();
  await page.reload();
  await expect(page.getByText(ORIGINAL)).toBeVisible();
  expect(flat(await thread(request, slug)).find((entry) => entry.id === ids.mine)!.content).toBe(
    ORIGINAL
  );

  // A failing gateway.
  const route = `**/api/forum/comments/${ids.mine}`;
  await page.route(route, (call) =>
    call.request().method() === 'PATCH'
      ? call.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ status: 500, detail: 'PSQLException secret-host:5432' }),
        })
      : call.continue()
  );
  await edit.click();
  await box.fill('Words that must survive a failure.');
  await page.getByRole('button', { name: 'Save', exact: true }).last().click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'We could not save your change' })
  ).toBeVisible();
  // Neither the page nor a toast shows the server's text (the global toast is off for this call).
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('PSQLException');
  await expect(box).toHaveValue('Words that must survive a failure.');
  await expect(page.getByRole('button', { name: 'Save', exact: true }).last()).toBeFocused();
  expect(flat(await thread(request, slug)).find((entry) => entry.id === ids.mine)!.content).toBe(
    ORIGINAL
  );

  // The same text can be tried again, and then it is saved.
  await page.unroute(route);
  await page.keyboard.press('Enter');
  await expect(page.getByText('Words that must survive a failure.')).toBeVisible();
  await expect(box).toHaveCount(0);
  expect(flat(await thread(request, slug)).find((entry) => entry.id === ids.mine)!.content).toBe(
    'Words that must survive a failure.'
  );
});

test('another member and a deleted comment cannot be edited', async ({
  page,
  request,
  account,
  browser,
}) => {
  const { slug, other, otherHeaders, headers, ids } = await setUp(request, account, browser);

  // Another member: no Edit on the author's comment, and the server refuses it too.
  await signIn(page, other.identity);
  await page.goto(`/forum/${slug}`);
  await expect(page.getByText(ORIGINAL)).toBeVisible();
  // The comment's list item also holds the viewer's own reply, which they may edit: the Edit of the
  // author's comment is the one named after the author.
  await expect(
    page.getByRole('button', { name: `Edit comment by ${account.username}` })
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: `Edit comment by ${other.identity.username}` })
  ).toHaveCount(3);
  await expect(
    page
      .locator(`#comment-${ids.first}`)
      .getByRole('button', { name: /^Edit comment by/ })
      .first()
  ).toBeVisible();
  const refused = await other.api.patch(`${gatewayURL}/api/forum/comments/${ids.mine}`, {
    headers: otherHeaders,
    data: { content: 'Not mine to change.' },
  });
  expect(refused.status()).toBe(403);
  expect(flat(await thread(request, slug)).find((entry) => entry.id === ids.mine)!.content).toBe(
    ORIGINAL
  );

  // A deleted comment: a placeholder with no Edit, and the server answers 404.
  const deleted = await request.delete(`${gatewayURL}/api/forum/comments/${ids.mine}`, { headers });
  expect(deleted.status()).toBe(204);
  await page.reload();
  await expect(page.locator(`#comment-${ids.mine}`).getByText('[comment deleted]')).toBeVisible();
  // Its reply stays under it (and is the viewer's own, so it keeps its Edit): the comment has none.
  await expect(
    page.getByRole('button', { name: `Edit comment by ${account.username}` })
  ).toHaveCount(0);
  await expect(page.getByText(ORIGINAL)).toHaveCount(0);
  const gone = await request.patch(`${gatewayURL}/api/forum/comments/${ids.mine}`, {
    headers,
    data: { content: 'Back again?' },
  });
  expect(gone.status()).toBe(404);
});

test('a guest sees no Edit, and the editor fits narrow screens in both themes', async ({
  page,
  request,
  account,
  browser,
}, testInfo) => {
  const { slug } = await setUp(request, account, browser);
  await page.goto(`/forum/${slug}`);
  await expect(page.getByText(ORIGINAL)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Edit/ })).toHaveCount(0);

  await signIn(page, account);
  await page.goto(`/forum/${slug}`);
  await page.getByRole('button', { name: `Edit comment by ${account.username}` }).click();
  await page
    .getByRole('textbox', { name: /^Edit your comment/ })
    .fill(`Long ${'W'.repeat(120)} edit`);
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
        path: testInfo.outputPath(`comment-edit-${theme}-${width}.png`),
        fullPage: true,
      });
    }
  }
});
