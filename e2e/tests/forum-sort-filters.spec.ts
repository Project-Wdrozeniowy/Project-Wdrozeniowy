import { test, expect, apiSignIn, gatewayURL } from '../support/fixtures.js';

// The main page is the forum (PWDRZ-111 sort tabs, now under the Forum title): `/` leads to it, the
// Hot/New/Top tabs are server orders and the Filters list narrows the posts by topic. Three posts
// differ in age and score, so New and Top put them in different places; what the page shows is
// compared with what the API answers for the same order, and Hot (no ranking contract) is shown as
// not available.
test('the Forum page asks the server for New and Top, Hot is not available, and `/` leads to it', async ({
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

  // `/` is not a page of its own: it leads to the forum, replacing its own history entry, and an
  // old link with an order keeps it.
  // React Router warns in the console when the matched leaf has nothing to draw; the root route
  // redirects before anything is drawn, so it must still be a valid leaf and say nothing.
  const routerWarnings: string[] = [];
  page.on('console', (message) => {
    if (/does not have an element or Component/.test(message.text())) {
      routerWarnings.push(message.text());
    }
  });
  await page.goto('/');
  await expect(page).toHaveURL('/forum');
  expect(await page.evaluate(() => history.length)).toBeLessThanOrEqual(2);
  expect(routerWarnings).toEqual([]);
  await page.goto('/?sort=top');
  await expect(page).toHaveURL('/forum?sort=top');
  await expect(
    page.getByRole('navigation', { name: 'Sort posts' }).getByRole('link', { name: 'Top' })
  ).toHaveAttribute('aria-current', 'page');
  expect(routerWarnings).toEqual([]);

  // Back and Forward meet the address the redirect left, never `/` again: the root entry was
  // replaced, so walking the history does not bounce through it.
  await page.goto('about:blank');
  await page.goto('/?sort=top&topic=Gaming');
  await expect(page).toHaveURL('/forum?sort=top&topic=Gaming');
  await page.goto('/dashboard');
  await page.goBack();
  await expect(page).toHaveURL('/forum?sort=top&topic=Gaming');
  await page.goBack();
  await expect(page).toHaveURL('about:blank');
  await page.goForward();
  await expect(page).toHaveURL('/forum?sort=top&topic=Gaming');
  await page.goForward();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(routerWarnings).toEqual([]);
  await page.goto('/forum');

  // The forum opens on New: the bare address, the newest first, the tabs under the title.
  const tabs = page.getByRole('navigation', { name: 'Sort posts' });
  await expect(tabs.getByRole('link', { name: 'New' })).toHaveAttribute('aria-current', 'page');
  await expect(headings).toHaveText(byNew);
  const titleBox = (await page.getByRole('heading', { level: 1, name: 'Forum' }).boundingBox())!;
  const tabsBox = (await tabs.boundingBox())!;
  expect(tabsBox.y).toBeGreaterThan(titleBox.y + titleBox.height);

  // Top: the address, the selected tab and the posts follow, and the request asked for the score.
  await tabs.getByRole('link', { name: 'Top' }).click();
  await expect(page).toHaveURL('/forum?sort=top');
  await expect(tabs.getByRole('link', { name: 'Top' })).toHaveAttribute('aria-current', 'page');
  await expect(headings).toHaveText(byTop);
  await testInfo.attach('1-forum-top.png', {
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

  // Picking an order does not add history entries: Back leaves the forum, not the tabs.
  await page.goto('/dashboard');
  await page.goto('/forum');
  await tabs.getByRole('link', { name: 'Top' }).click();
  await tabs.getByRole('link', { name: 'New' }).click();
  await expect(page).toHaveURL('/forum');
  await page.goBack();
  await expect(page).toHaveURL(/\/dashboard$/);

  // Only the two orders of the API were asked for by the tabs (New is the default).
  expect([...sorted].sort()).toEqual(['createdAt', 'voteScore']);
});

test('the Filters list narrows the posts by topic, with the order and the page kept apart', async ({
  page,
  request,
  account,
}, testInfo) => {
  const headers = await apiSignIn(request, account);
  const categories = (await (await request.get('/api/forum/categories')).json()) as Array<{
    id: number;
    slug: string;
  }>;
  const suffix = account.username.slice(-8);
  const inCategory = async (slug: string) => {
    const category = categories.find((candidate) => candidate.slug === slug);
    expect(category, `the category ${slug} exists`).toBeDefined();
    const created = await request.post('/api/forum/posts', {
      headers,
      data: {
        title: `Topic ${slug} ${suffix}`,
        content: `A ${slug} post.`,
        categoryId: category!.id,
      },
    });
    expect(created.status()).toBe(201);
    return `Topic ${slug} ${suffix}`;
  };
  const gaming = await inCategory('gaming');
  const science = await inCategory('science');
  const titlesOf = async (params: Record<string, string>) =>
    (
      (await (
        await request.get('/api/forum/posts', { params: { page: 0, size: 10, ...params } })
      ).json()) as { content: Array<{ title: string }> }
    ).content.map((post) => post.title);
  const byGaming = await titlesOf({ sort: 'createdAt', categorySlug: 'gaming' });
  expect(byGaming).toContain(gaming);
  expect(byGaming).not.toContain(science);

  await page.goto('/forum');
  const headings = page.getByRole('article').getByRole('heading', { level: 2 });
  const filters = page.getByRole('button', { name: /^Filters/ });
  // The topics are not on the page until the list is open.
  await expect(page.getByRole('button', { name: 'Gaming', exact: true })).toHaveCount(0);

  // By keyboard: the button opens the list, Escape closes it and gives the focus back.
  await filters.focus();
  await page.keyboard.press('Enter');
  await expect(filters).toHaveAttribute('aria-expanded', 'true');
  const list = page.getByRole('group', { name: 'Filters' });
  await expect(list.getByRole('button')).toHaveCount(8);
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await expect(filters).toBeFocused();

  // Choosing a topic: the address, the request and the posts follow, and the choice stays in view.
  await filters.click();
  await list.getByRole('button', { name: 'Gaming', exact: true }).click();
  await expect(page).toHaveURL('/forum?topic=Gaming');
  await expect(headings).toHaveText(byGaming);
  await expect(list).toHaveCount(0);
  await expect(filters).toBeFocused();
  await expect(filters).toHaveAccessibleName('Filters, 1 applied');
  await expect(page.getByText('Topic: Gaming')).toBeVisible();

  // The order is another choice: the topic stays, and the order of the API changes.
  const tabs = page.getByRole('navigation', { name: 'Sort posts' });
  await tabs.getByRole('link', { name: 'Top' }).click();
  await expect(page).toHaveURL('/forum?topic=Gaming&sort=top');
  await expect(headings).toHaveText(await titlesOf({ sort: 'voteScore', categorySlug: 'gaming' }));
  await testInfo.attach('2-forum-gaming-top.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });

  // A reload keeps both, and the way back from the topic keeps the order.
  await page.reload();
  await expect(filters).toHaveAccessibleName('Filters, 1 applied');
  await page.getByRole('link', { name: 'Show all topics' }).click();
  await expect(page).toHaveURL('/forum?sort=top');
  await expect(filters).toHaveAccessibleName('Filters');

  // "Clear all filters" drops the topic and the tag, and keeps the order.
  await page.goto('/forum?topic=Science&tag=react&sort=top');
  await expect(filters).toHaveAccessibleName('Filters, 2 applied');
  await filters.click();
  await page.getByRole('link', { name: 'Clear all filters' }).click();
  await expect(page).toHaveURL('/forum?sort=top');
});

test('the Filters list and the tabs fit narrow screens, in both themes', async ({
  page,
}, testInfo) => {
  await page.goto('/forum');
  for (const theme of ['light', 'dark']) {
    await page.evaluate(
      (value) => document.documentElement.setAttribute('data-theme', value),
      theme
    );
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const filters = page.getByRole('button', { name: /^Filters/ });
      await filters.click();
      const list = page.getByRole('group', { name: 'Filters' });
      await expect(list).toBeVisible();
      const box = (await list.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
      ).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`filters-${theme}-${width}.png`) });
      await page.keyboard.press('Escape');
      await expect(list).toHaveCount(0);
    }
  }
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
  test(`the Hot/New/Top tabs have the size and colours of the design on ${name}, in both themes`, async ({
    page,
  }) => {
    await page.setViewportSize(layout.viewport);
    await page.goto('/forum');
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
