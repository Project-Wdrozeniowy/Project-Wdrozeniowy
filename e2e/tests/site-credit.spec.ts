import { test, expect } from '../support/fixtures.js';

// PWDRZ-234: the project credit in the footers, and the footer actions that stay reachable.
// The exact wording and its year are fixed by a unit test against LICENSE.
const CREDIT = /© \d{4} Orbita Project Contributors\. All rights reserved\./;
const WIDTHS = [1280, 390, 320] as const;

for (const width of WIDTHS) {
  test(`the credit is readable and the footer actions work at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });

    await page.goto('/forum');
    const footer = page.getByRole('contentinfo');
    await expect(footer.getByText(CREDIT)).toBeVisible();
    await expect(footer.getByRole('link', { name: 'How Orbita uses your data' })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    // Not under the bottom bar, and the page does not scroll sideways.
    const covered = await page.evaluate(() => {
      const bar = document.querySelector('nav[aria-label="Main navigation"]');
      const line = [...document.querySelectorAll('footer p')].find((p) =>
        p.textContent?.includes('All rights reserved')
      );
      if (!line) return null;
      const box = line.getBoundingClientRect();
      const shown = bar && getComputedStyle(bar).display !== 'none';
      const barTop = shown ? bar.getBoundingClientRect().top : Infinity;
      return box.bottom > barTop + 0.5;
    });
    expect(covered).toBe(false);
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
