import { test, expect, apiSignIn, signIn } from '../support/fixtures.js';

// PWDRZ-231: the formatting toolbar and linked images of posts and comments on the real stack. The
// image host is outside the stack, so the browser's requests to it are answered here.

const IMAGE_HOST = 'https://images.example';
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

test('a member formats a comment with the keyboard and linked images survive a reload', async ({
  page,
  request,
  account,
}, testInfo) => {
  await page.route(`${IMAGE_HOST}/**`, (route) =>
    route.request().url().endsWith('/ok.png')
      ? route.fulfill({ contentType: 'image/png', body: PIXEL })
      : route.fulfill({ status: 404 })
  );
  const headers = await apiSignIn(request, account);
  const categories = await (await request.get('/api/forum/categories')).json();
  const title = `Editor ${account.username}`;
  const created = await request.post('/api/forum/posts', {
    headers,
    data: {
      title,
      content: `![a chart](${IMAGE_HOST}/ok.png)`,
      categoryId: categories[0].id,
    },
  });
  expect(created.status()).toBe(201);
  const { slug } = await created.json();

  await signIn(page, account);
  await page.goto(`/forum/${slug}`);
  const article = page.getByRole('article', { name: title });
  await expect(article.getByRole('img', { name: 'a chart' })).toBeVisible();

  const box = page.getByLabel('Add a comment');
  const toolbar = page.getByRole('toolbar', { name: 'Text formatting' });
  await box.fill('strong');
  await box.press('ControlOrMeta+a');
  // One Tab stop back from the box, Enter presses the focused button and the box has focus again.
  await box.press('Shift+Tab');
  await expect(toolbar.getByRole('button', { name: 'Bold' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(box).toHaveValue('**strong**');
  await expect(box).toBeFocused();
  // The word is still selected; go past it (End does not move the cursor on macOS).
  await box.evaluate((node: HTMLTextAreaElement) =>
    node.setSelectionRange(node.value.length, node.value.length)
  );
  await box.pressSequentially(
    `\nList<String> ![a cat](${IMAGE_HOST}/ok.png) ![gone](${IMAGE_HOST}/gone.png)`
  );
  await page.getByRole('button', { name: 'Preview' }).click();
  const preview = page.getByRole('region', { name: 'Preview' });
  await expect(preview.locator('strong')).toHaveText('strong');
  await expect(preview.getByRole('img', { name: 'a cat' })).toBeVisible();
  await expect(box).toBeHidden();
  await page.getByRole('button', { name: 'Post comment' }).click();

  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await expect(page.locator('strong', { hasText: 'strong' })).toBeVisible();
    await expect(page.getByText('List<String>')).toBeVisible();
    await expect(page.getByRole('img', { name: 'a cat' })).toBeVisible();
    await expect(page.getByText('Image unavailable: gone')).toBeVisible();
  }

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(toolbar).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    ).toBe(true);
  }
  await testInfo.attach('phone.png', { body: await page.screenshot(), contentType: 'image/png' });
});
