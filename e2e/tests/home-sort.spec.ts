import { test, expect, apiSignIn, gatewayURL } from '../support/fixtures.js';

// PWDRZ-111: the Home tabs are server orders. Three posts differ in age and score, so New and Top
// put them in different places; what the page shows is compared with what the API answers for the
// same order, and Hot (no ranking contract) is shown as not available.
test('the Home tabs ask the server for New and Top, and Hot is not available', async ({
  page,
  request,
  account,
}, testInfo) => {
  const headers = await apiSignIn(request, account);
  const categories = await (await request.get('/api/forum/categories')).json();
  const suffix = account.username.slice(-8);
  const create = async (title: string) => {
    const created = await request.post('/api/forum/posts', {
      headers,
      data: { title, content: `Body of ${title}.`, categoryId: categories[0].id },
    });
    expect(created.status()).toBe(201);
    return (await created.json()) as { id: number; title: string };
  };
  // Created oldest to newest: the oldest has the best score, the newest the worst.
  const oldest = await create(`Sort oldest ${suffix}`);
  await create(`Sort middle ${suffix}`);
  const newest = await create(`Sort newest ${suffix}`);
  const vote = async (postId: number, voteType: 'UP' | 'DOWN') => {
    const cast = await request.post(`${gatewayURL}/api/forum/votes`, {
      headers,
      data: { entityType: 'POST', entityId: postId, voteType },
    });
    expect(cast.status()).toBe(201);
  };
  await vote(oldest.id, 'UP');
  await vote(newest.id, 'DOWN');

  // What the API says for each order: the page must show exactly that.
  const titlesOf = async (sort: string) =>
    (
      (await (
        await request.get('/api/forum/posts', { params: { page: 0, size: 10, sort } })
      ).json()) as { content: Array<{ title: string }> }
    ).content.map((post) => post.title);
  const byNew = await titlesOf('createdAt');
  const byTop = await titlesOf('voteScore');
  expect(byNew[0]).toBe(newest.title);
  expect(byTop[0]).toBe(oldest.title);
  // The two orders are different, so a page that did not follow the tab would be seen.
  expect(byNew).not.toEqual(byTop);

  const headings = page.getByRole('article').getByRole('heading', { level: 2 });
  const sorted = new Set<string>();
  page.on('request', (call) => {
    const url = new URL(call.url());
    if (url.pathname === '/api/forum/posts' && !url.searchParams.has('author')) {
      sorted.add(url.searchParams.get('sort') ?? '');
    }
  });

  // Home opens on New: the bare address, the newest first.
  await page.goto('/forum');
  await page.goto('/');
  const tabs = page.getByRole('navigation', { name: 'Sort posts' });
  await expect(tabs.getByRole('link', { name: 'New' })).toHaveAttribute('aria-current', 'page');
  await expect(headings).toHaveText(byNew);

  // Top: the address, the selected tab and the posts follow, and the request asked for the score.
  await tabs.getByRole('link', { name: 'Top' }).click();
  await expect(page).toHaveURL('/?sort=top');
  await expect(tabs.getByRole('link', { name: 'Top' })).toHaveAttribute('aria-current', 'page');
  await expect(headings).toHaveText(byTop);
  await testInfo.attach('1-home-top.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });

  // A reload keeps the order, and so does a shared link.
  await page.reload();
  await expect(tabs.getByRole('link', { name: 'Top' })).toHaveAttribute('aria-current', 'page');
  await expect(headings).toHaveText(byTop);

  // Hot is shown and cannot be opened: no link, and it says so.
  await expect(tabs.getByRole('link', { name: /Hot/ })).toHaveCount(0);
  await expect(tabs.locator('[aria-disabled="true"]')).toHaveText(/^Hot/);
  await expect(tabs).toContainText('Hot (Not available yet)');

  // "See all posts" keeps the order in the forum.
  await page.getByRole('link', { name: /See all posts/ }).click();
  await expect(page).toHaveURL('/forum?sort=top');
  await expect(headings).toHaveText(byTop);
  // The forum says which order it is in, and the way back to its usual one is there.
  await expect(page.getByText('The highest score first, of all time')).toBeVisible();
  await page.getByRole('link', { name: 'Back to the usual order', exact: true }).click();
  await expect(page).toHaveURL('/forum');
  await expect(page.getByText(/^Order:/)).toHaveCount(0);

  // Picking an order does not add history entries: Back from Home leaves it.
  await page.goto('/forum');
  await page.goto('/');
  await tabs.getByRole('link', { name: 'Top' }).click();
  await tabs.getByRole('link', { name: 'New' }).click();
  await expect(page).toHaveURL('/');
  await page.goBack();
  await expect(page).toHaveURL(/\/forum$/);

  // Only the two orders of the API were asked for by the tabs (the forum's own is the default).
  expect([...sorted].filter((sort) => sort !== 'lastActivityAt').sort()).toEqual([
    'createdAt',
    'voteScore',
  ]);
});

// Figma Home tabs: desktop (dark, node 25:10) a 36px bar of 3px padding with tabs 29px high, 41.9,
// 48.5 and 43.4px wide (Hot, New, Top); mobile (light, node 258:489) a 128px bar with tabs 38.2, 44.2
// and 39.6px wide; 14px semibold text. The sizes and colours are read from the real layout, in both
// themes and at both widths, so a change of the classes cannot quietly make the tabs bigger again.
const DESKTOP = { viewport: { width: 1280, height: 800 }, bar: 139.8, tabs: [41.9, 48.5, 43.4] };
const MOBILE = { viewport: { width: 390, height: 800 }, bar: 128, tabs: [38.2, 44.2, 39.6] };
// The app's own colours (the theme tokens): the bar is `raised`, an unselected tab is `fg` in the
// light theme and `fg-muted` in the dark one.
const COLOURS = {
  light: { bar: 'rgb(243, 244, 246)', unselected: 'rgb(17, 24, 39)' },
  dark: { bar: 'rgb(51, 65, 85)', unselected: 'rgb(203, 213, 225)' },
} as const;

for (const [name, layout] of [
  ['desktop', DESKTOP],
  ['mobile', MOBILE],
] as const) {
  test(`the Home tabs have the size and colours of the design on ${name}, in both themes`, async ({
    page,
  }) => {
    await page.setViewportSize(layout.viewport);
    await page.goto('/');
    const bar = page.getByRole('navigation', { name: 'Sort posts' }).locator('ul');
    await expect(bar).toBeVisible();
    // The widths are those of the Inter face: measure once it is loaded, not the fallback.
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.fonts.check('600 14px "Inter Variable"'))).toBe(true);

    for (const theme of ['dark', 'light'] as const) {
      await page.evaluate(
        (value) => document.documentElement.setAttribute('data-theme', value),
        theme
      );
      // The theme really changed: the bar has this theme's colour before anything is measured.
      await expect(bar).toHaveCSS('background-color', COLOURS[theme].bar);
      await expect(bar.locator('li > *').nth(2)).toHaveCSS('color', COLOURS[theme].unselected);

      const box = (await bar.boundingBox())!;
      expect(box.height).toBeCloseTo(36, 0);
      expect(Math.abs(box.width - layout.bar)).toBeLessThan(2);

      const tabs = await bar.locator('li > *').evaluateAll((elements) =>
        elements.map((element) => {
          const { width, height } = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          return { width, height, fontSize: style.fontSize, fontWeight: style.fontWeight };
        })
      );
      expect(tabs).toHaveLength(3);
      tabs.forEach((tab, index) => {
        expect(tab.height).toBeCloseTo(29, 0);
        expect(Math.abs(tab.width - layout.tabs[index])).toBeLessThan(1.5);
        expect(tab.fontSize).toBe('14px');
        expect(tab.fontWeight).toBe('600');
      });
    }
  });
}
