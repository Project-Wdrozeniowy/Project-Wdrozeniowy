import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, gatewayURL, apiSignIn, signIn } from '../support/fixtures.js';

// PWDRZ-55 (continues PWDRZ-28): the shell on EVERY route, not only three, at the widths the design
// is compared at plus 640px, where the search field first appears. On each route and width: the page
// never scrolls sideways, every control of the top bar and of the bottom bar is whole on screen, and
// the bottom bar does not hide the end of the page.
const WIDTHS = [1440, 1024, 768, 640, 390, 320] as const;
// Exactly the 100 characters a display name may have.
const LONG_NAME =
  'Bartholomew-Maximilian-Konstantinopolsky-Wolfeschlegelstein-the-Third-of-Valhalla'.padEnd(
    100,
    'x'
  );
const LONG_TITLE = `A very long title without any break ${'W'.repeat(90)}`;

const noSideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

/** Every visible control of the top bar and the bottom bar must lie inside the viewport. */
async function shellControlsWhole(page: Page, width: number, where: string) {
  const clipped = await page.evaluate(() => {
    const out: string[] = [];
    const regions = document.querySelectorAll('header, nav[aria-label="Main navigation"]');
    for (const region of regions) {
      for (const el of region.querySelectorAll<HTMLElement>('a, button, input')) {
        const box = el.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) continue;
        if (box.width < 24 || box.height < 24) {
          out.push(
            `${el.tagName} "${el.getAttribute('aria-label') ?? el.textContent?.trim()}" is ${Math.round(box.width)}x${Math.round(box.height)}, below the 24px minimum target`
          );
        }
        if (box.left < -0.5 || box.right > window.innerWidth + 0.5) {
          out.push(
            `${el.tagName} "${el.getAttribute('aria-label') ?? el.textContent?.trim()}" ${Math.round(box.left)}..${Math.round(box.right)}`
          );
        }
      }
    }
    return out;
  });
  expect(clipped, `clipped shell controls on ${where} at ${width}px`).toEqual([]);
}

/** On a phone the last thing on the page can be reached above the bottom bar. */
async function endOfPageClear(page: Page, width: number, where: string) {
  if (width >= 768) return;
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const covered = await page.evaluate(() => {
    const bar = document.querySelector('nav[aria-label="Main navigation"]');
    const footer = document.querySelector('footer');
    if (!bar || !footer) return null;
    return footer.getBoundingClientRect().bottom > bar.getBoundingClientRect().top + 0.5;
  });
  expect(covered, `the bottom bar or the footer is missing on ${where}`).not.toBeNull();
  expect(covered, `the bottom bar covers the end of ${where} at ${width}px`).toBe(false);
}

/** The page height stays the same for several frames in a row: no late chunk or data is moving it. */
async function layoutSettled(page: Page) {
  let last = -1;
  let steady = 0;
  await expect
    .poll(
      async () => {
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        steady = height === last ? steady + 1 : 0;
        last = height;
        return steady;
      },
      { intervals: [150], timeout: 15_000 }
    )
    .toBeGreaterThanOrEqual(3);
}

// The sign-in and sign-up pages are a standalone layout (no top bar, no bottom bar): only the
// overflow check applies to them.
const standalone = (path: string) => path === '/login' || path === '/register';

async function visit(page: Page, path: string, width: number, member: boolean, evidence?: string) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(path);
  await expect(
    page
      .getByRole('main')
      .or(page.getByRole('heading', { level: 1 }))
      .first()
  ).toBeVisible();
  // Let lazy chunks and the first data arrive (a live notification socket keeps the network busy).
  await page.waitForLoadState('load');
  await layoutSettled(page);
  expect(await noSideScroll(page), `${path} scrolls sideways at ${width}px`).toBe(true);
  if (!standalone(path)) {
    await expect(page.getByRole('banner')).toBeVisible();
    await shellControlsWhole(page, width, path);
    await endOfPageClear(page, width, path);
    if (width === 1440 || width === 390) {
      const where = `${path} at ${width}px`;
      await focusRingShown(
        page,
        'header',
        // A guest has Sign in and Sign up as buttons from 768px, and the account menu below it.
        ['Orbita', ...(member || width < 768 ? ['Account menu'] : ['Sign in', 'Sign up'])],
        where
      );
      if (width < 768) {
        await focusRingShown(
          page,
          'nav[aria-label="Main navigation"]',
          ['Forum', 'Analytics'],
          where
        );
      }
    }
  }
  if (evidence) {
    await test.info().attach(evidence, { body: await page.screenshot(), contentType: 'image/png' });
  }
}

/**
 * Tab through one region (the top bar, or the bottom bar on a phone) from its first control until
 * focus leaves it: every control shows an outline (an input may show a ring instead), and the
 * controls the region must have were all reached.
 */
async function focusRingShown(page: Page, region: string, expected: string[], where: string) {
  await page.evaluate((selector) => {
    const first = document.querySelector<HTMLElement>(`${selector} a, ${selector} button`);
    first?.focus();
  }, region);
  const seen: string[] = [];
  for (let step = 0; step < 25; step++) {
    const state = await page.evaluate((selector) => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || !el.closest(selector)) return null;
      const css = getComputedStyle(el);
      const outline = css.outlineStyle !== 'none' && parseFloat(css.outlineWidth) > 0;
      const ring = el.tagName === 'INPUT' && css.boxShadow !== 'none';
      return {
        name: (el.getAttribute('aria-label') ?? el.textContent ?? el.tagName).trim(),
        shown: outline || ring,
      };
    }, region);
    if (!state) break;
    seen.push(state.name);
    expect(state.shown, `no focus ring on "${state.name}" on ${where}`).toBe(true);
    await page.keyboard.press('Tab');
  }
  for (const name of expected) {
    expect(seen, `Tab did not reach "${name}" in ${region} on ${where}`).toContain(name);
  }
}

async function publish(request: APIRequestContext, headers: Record<string, string>, title: string) {
  const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
  const created = await request.post(`${gatewayURL}/api/forum/posts`, {
    headers,
    data: { title, content: 'A post for the shell.', categoryId: categories[0].id },
  });
  expect(created.status()).toBe(201);
  return (await created.json()).slug as string;
}

test('every public route fits the shell at every width, for a guest', async ({
  page,
  request,
  account,
}) => {
  test.setTimeout(240_000);
  const headers = await apiSignIn(request, account);
  const slug = await publish(request, headers, LONG_TITLE);
  const routes = [
    '/forum',
    `/forum/${slug}`,
    `/users/${account.username}`,
    '/search?q=shell',
    '/privacy',
    '/dashboard',
    '/login',
    '/register',
  ];
  for (const width of WIDTHS) {
    for (const path of routes) {
      await test.step(`${path} at ${width}px`, () => visit(page, path, width, false));
    }
  }
});

test('every member route fits the shell at every width, with a very long name', async ({
  page,
  request,
  account,
}) => {
  test.setTimeout(300_000);
  const headers = await apiSignIn(request, account);
  expect(
    (
      await request.patch(`${gatewayURL}/api/users/me`, {
        headers,
        data: { displayName: LONG_NAME },
      })
    ).status()
  ).toBe(200);
  const slug = await publish(request, headers, LONG_TITLE);
  await signIn(page, account);
  const routes = [
    '/forum',
    `/forum/${slug}`,
    `/users/${account.username}`,
    '/search?q=shell',
    '/dashboard',
    '/profile',
    '/profile/publications',
    '/subscriptions',
    '/notifications',
    '/settings',
    '/privacy',
  ];
  for (const width of WIDTHS) {
    for (const path of routes) {
      await test.step(`${path} at ${width}px`, () =>
        visit(page, path, width, true, `member-${path.replaceAll('/', '_')}-${width}.png`));
    }
  }
});
