import { test, expect } from '../support/fixtures.js';

// PWDRZ-234: the project credit in the footers, and the footer actions that stay reachable.
// The exact wording and its year are fixed by a unit test against LICENSE.
const CREDIT = /© \d{4} Orbita Project Contributors\. All rights reserved\./;
const WIDTHS = [1280, 390, 320] as const;

for (const width of WIDTHS) {
  test(`the credit is readable and the footer actions work at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });

    // The posts arrive after the footer is on screen and make the page much taller. Held here until
    // the test has scrolled the short page, so the order that used to be left to chance is fixed:
    // scroll first, then the page grows, and only then is "not under the bottom bar" checked.
    let releaseFeed!: () => void;
    const feedHeld = new Promise<void>((resolve) => (releaseFeed = resolve));
    await page.route(
      (url) => url.pathname === '/api/forum/posts',
      async (route) => {
        await feedHeld;
        await route.continue();
      }
    );
    await page.goto('/forum');
    const footer = page.getByRole('contentinfo');
    await expect(footer.getByText(CREDIT)).toBeVisible();
    await expect(footer.getByRole('link', { name: 'How Orbita uses your data' })).toBeVisible();
    const height = () => page.evaluate(() => document.documentElement.scrollHeight);
    const scrollToBottom = () =>
      page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const shortPage = await height();
    await scrollToBottom();
    releaseFeed();
    // A stack with no posts has nothing to add: then the page does not grow and that is fine.
    await page
      .waitForFunction((before) => document.documentElement.scrollHeight > before, shortPage, {
        timeout: 3_000,
      })
      .catch(() => undefined);
    // Not under the bottom bar once the page has settled at the bottom (the check scrolls again).
    const measure = () =>
      page.evaluate(() => {
        const bar = document.querySelector('nav[aria-label="Main navigation"]');
        const line = [...document.querySelectorAll('footer p')].find((p) =>
          p.textContent?.includes('All rights reserved')
        );
        if (!line) return null;
        const box = line.getBoundingClientRect();
        const shown = bar && getComputedStyle(bar).display !== 'none';
        const barTop = shown ? bar.getBoundingClientRect().top : Infinity;
        return {
          covered: box.bottom > barTop + 0.5,
          lineBottom: Math.round(box.bottom),
          barTop: Math.round(barTop),
          scrollY: Math.round(window.scrollY),
          scrollHeight: document.documentElement.scrollHeight,
          viewport: innerHeight,
        };
      });
    await expect
      .poll(
        async () => {
          await scrollToBottom();
          const now = await measure();
          return now && !now.covered ? 'clear' : JSON.stringify(now);
        },
        { message: 'the credit line is under the bottom bar at the bottom of the page' }
      )
      .toBe('clear');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );

    await footer.getByRole('button', { name: 'Storage settings' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.goto('/login');
    await expect(page.getByRole('contentinfo').getByText(CREDIT)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Storage settings' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
  });
}
