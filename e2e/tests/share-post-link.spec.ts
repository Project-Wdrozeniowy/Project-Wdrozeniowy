import { randomBytes } from 'node:crypto';
import { test, expect, gatewayURL, apiSignIn, signIn } from '../support/fixtures.js';

// PWDRZ-216: the Share action copies the address of a post.

test('the copied link opens the same post for a guest, also after a reload, and grants nothing more', async ({
  page,
  browser,
  request,
  account,
}) => {
  const headers = await apiSignIn(request, account);
  const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
  const title = `Shared ${account.username}`;
  const created = await request.post(`${gatewayURL}/api/forum/posts`, {
    headers,
    data: { title, content: 'Worth passing on.', categoryId: categories[0].id },
  });
  expect(created.status()).toBe(201);
  const { slug } = await created.json();

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: gatewayURL,
  });
  await signIn(page, account);
  // From a list with a filter in the address: none of it may travel with the link.
  await page.goto('/forum?sort=new');
  await page.getByRole('button', { name: `Share ${title}` }).click();
  await expect(page.getByText('Link copied')).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(`${new URL(page.url()).origin}/forum/${slug}`);

  const guest = await browser.newContext();
  try {
    const visitor = await guest.newPage();
    await visitor.goto(copied);
    await expect(visitor.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await visitor.reload();
    await expect(visitor.getByRole('heading', { level: 1, name: title })).toBeVisible();

    // The address stays, the right to read does not: a deleted post is not found through it.
    const removed = await request.delete(`${gatewayURL}/api/forum/posts/${slug}`, {
      headers: await apiSignIn(request, account),
    });
    expect(removed.status()).toBe(204);
    await visitor.reload();
    await expect(visitor.getByRole('heading', { name: 'Post not found' })).toBeVisible();
  } finally {
    await guest.close();
  }
});

for (const [name, clipboard] of [
  ['is denied', 'denied'],
  ['does not exist', 'absent'],
] as const) {
  test(`when the clipboard ${name}, the link can be copied by hand, by keyboard, at 320 and 390 px`, async ({
    page,
    request,
    account,
  }) => {
    const headers = await apiSignIn(request, account);
    const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
    const created = await request.post(`${gatewayURL}/api/forum/posts`, {
      headers,
      data: {
        title: `By hand ${randomBytes(6).toString('hex')}`,
        content: 'No clipboard here.',
        categoryId: categories[0].id,
      },
    });
    expect(created.status()).toBe(201);
    const { slug } = await created.json();
    // The browser's own refusal, made to happen: nothing of the application is replaced.
    await page.addInitScript((mode) => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value:
          mode === 'absent'
            ? undefined
            : { writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) },
      });
    }, clipboard);
    await page.goto(`/forum/${slug}`);

    const share = page.getByRole('button', { name: 'Share', exact: true });
    await share.focus();
    await page.keyboard.press('Enter');
    const field = page.getByRole('textbox', { name: 'Post link' });
    await expect(field).toBeFocused();
    await expect(field).toHaveValue(new RegExp(`/forum/${slug}$`));
    expect(
      await field.evaluate((input: HTMLInputElement) =>
        input.value.substring(input.selectionStart ?? 0, input.selectionEnd ?? 0)
      )
    ).toBe(await field.inputValue());
    await expect(page.getByText('Link copied')).toHaveCount(0);

    // A font wider than the one here must not push the panel out of the card (seen on CI).
    await page.addStyleTag({ content: 'input { font-size: 24px !important; }' });

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 720 });
      await expect(field).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      ).toBeLessThanOrEqual(0);
      const card = await page.getByRole('article').boundingBox();
      const close = await page.getByRole('button', { name: 'Close' }).boundingBox();
      expect(close!.x + close!.width).toBeLessThanOrEqual(card!.x + card!.width);
    }

    await page.keyboard.press('Escape');
    await expect(field).toHaveCount(0);
    await expect(share).toBeFocused();
  });
}
