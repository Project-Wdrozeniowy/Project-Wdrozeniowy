import { test, expect, gatewayURL, signIn } from '../support/fixtures.js';

// PWDRZ-232: the GIF picker is switched on by the gateway's provider key. The e2e stack has none,
// so on the real stack the picker must be absent and the editors untouched. The picker itself is
// covered by unit tests; the provider is never reached from here.

test('without a provider key the gateway says so, the search is not there and no GIF button is offered', async ({
  page,
  request,
  account,
}) => {
  const config = await request.get(`${gatewayURL}/api/gifs/config`);
  expect(config.status()).toBe(200);
  expect(await config.json()).toEqual({ enabled: false });
  expect(config.headers()['cache-control']).toBe('no-store');
  expect((await request.get(`${gatewayURL}/api/gifs/search?q=cat`)).status()).toBe(404);

  await signIn(page, account);
  await page.goto('/forum');
  await page.getByRole('button', { name: /Create Post/ }).click();
  const toolbar = page.getByRole('toolbar', { name: 'Text formatting' });
  await expect(toolbar).toBeVisible();
  await expect(toolbar.getByRole('button', { name: 'Image link' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add a GIF' })).toHaveCount(0);
});
