import type { Locator, Page } from '@playwright/test';
import { test, expect, signIn } from '../support/fixtures.js';

// PWDRZ-208 (QA-04): the labels of the shared selector (the dashboard's period and metric choices,
// the period choice of "Compare my posts") are measured as RENDERED: the computed text colour against
// the computed background it sits on, in both themes, on desktop and on a phone. An enabled,
// unselected label needs 4.5:1 (WCAG 1.4.3); the keyboard focus ring needs 3:1 (WCAG 1.4.11).
const THEMES = ['light', 'dark'] as const;
const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
] as const;

function ratio(a: number[], b: number[]) {
  const lum = ([r, g, b]: number[]) => {
    const f = (v: number) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const [high, low] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

/** The text colour, the first opaque background up the tree, and the outline colour of a label. */
async function paint(label: Locator) {
  return label.evaluate((span) => {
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
    let node: HTMLElement | null = span as HTMLElement;
    let background = rgba('#000').rgb;
    while (node) {
      const painted = rgba(getComputedStyle(node).backgroundColor);
      if (painted.alpha === 255) {
        background = painted.rgb;
        break;
      }
      node = node.parentElement;
    }
    const style = getComputedStyle(span);
    return {
      text: rgba(style.color).rgb,
      background,
      outline: rgba(style.outlineColor).rgb,
      outlineWidth: parseFloat(style.outlineWidth),
      outlineStyle: style.outlineStyle,
    };
  });
}

// The labels fade between colours; the measure is of the settled colour, not of a frame in between.
// The theme is asserted after it is set: the page's `color-scheme` follows the theme tokens.
async function setTheme(page: Page, theme: string) {
  await page.evaluate(() => {
    if (document.getElementById('no-transitions')) return;
    const style = document.createElement('style');
    style.id = 'no-transitions';
    style.textContent = '*, *::before, *::after { transition: none !important; }';
    document.head.append(style);
  });
  await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme))
    .toBe(theme);
}

async function measureGroup(page: Page, group: Locator, where: string): Promise<string[]> {
  const lines: string[] = [];
  // The first option that is not chosen, whatever the page's default is.
  const other = group.getByRole('radio', { checked: false }).first();
  const unselected = (await other.locator('xpath=..').innerText()).trim();
  const label = other.locator('xpath=following-sibling::span');

  // At rest: an enabled, unselected label.
  await page.mouse.move(0, 0);
  const rest = await paint(label);
  const restRatio = ratio(rest.text, rest.background);
  lines.push(`${where} "${unselected}" at rest ${restRatio.toFixed(2)}:1`);
  expect.soft(restRatio, `${where} "${unselected}" at rest`).toBeGreaterThanOrEqual(4.5);

  // Hovered.
  await label.hover();
  const hover = await paint(label);
  const hoverRatio = ratio(hover.text, hover.background);
  lines.push(`${where} "${unselected}" hovered ${hoverRatio.toFixed(2)}:1`);
  expect.soft(hoverRatio, `${where} "${unselected}" hovered`).toBeGreaterThanOrEqual(4.5);

  // The selected option, for the record, on its own surface.
  const checked = group.getByRole('radio', { checked: true });
  const selected = await paint(checked.locator('xpath=following-sibling::span'));
  const selectedRatio = ratio(selected.text, selected.background);
  lines.push(`${where} selected ${selectedRatio.toFixed(2)}:1`);
  expect.soft(selectedRatio, `${where} selected`).toBeGreaterThanOrEqual(4.5);

  // Keyboard: Tab enters the group on the chosen radio; the ring is drawn on its label.
  await page.mouse.move(0, 0);
  await checked.focus();
  // A key press makes the focus a keyboard one (:focus-visible), as Tab into the group would.
  await page.keyboard.press('Shift');
  await expect(checked).toBeFocused();
  const focused = await paint(checked.locator('xpath=following-sibling::span'));
  expect.soft(focused.outlineStyle, `${where} focus outline`).not.toBe('none');
  expect.soft(focused.outlineWidth, `${where} focus outline width`).toBeGreaterThanOrEqual(2);
  const ringRatio = ratio(focused.outline, rest.background);
  lines.push(`${where} focus ring ${ringRatio.toFixed(2)}:1`);
  expect.soft(ringRatio, `${where} focus ring`).toBeGreaterThanOrEqual(3);
  // The focused label is still readable.
  expect
    .soft(ratio(focused.text, focused.background), `${where} focused label`)
    .toBeGreaterThanOrEqual(4.5);
  return lines;
}

test('the selectors on the dashboard keep their labels readable and their focus visible', async ({
  page,
}, testInfo) => {
  const report: string[] = [];
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport);
    await page.goto('/dashboard');
    const period = page.getByRole('group', { name: 'Time window', exact: true }).first();
    await expect(period).toBeVisible();
    const metric = page.getByRole('group', { name: 'Metric', exact: true }).first();
    await expect(metric).toBeVisible();
    for (const theme of THEMES) {
      await setTheme(page, theme);
      const where = (what: string) => `dashboard ${what} ${theme} ${viewport.name}`;
      report.push(...(await measureGroup(page, period, where('period'))));
      report.push(...(await measureGroup(page, metric, where('metric'))));
      await page.mouse.move(0, 0);
      await metric.scrollIntoViewIfNeeded();
      await testInfo.attach(`dashboard-${theme}-${viewport.name}.png`, {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
    }
  }
  process.stdout.write(`${report.join('\n')}\n`);
  await testInfo.attach('measured-ratios.txt', {
    body: report.join('\n'),
    contentType: 'text/plain',
  });
});

test('the period selector of Compare my posts keeps its labels readable and its focus visible', async ({
  page,
  account,
}, testInfo) => {
  await signIn(page, account);
  const report: string[] = [];
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport);
    await page.goto('/profile/publications');
    await expect(page.getByRole('heading', { level: 1, name: 'Compare my posts' })).toBeVisible();
    const period = page.getByRole('group', { name: 'Time window', exact: true }).first();
    await expect(period).toBeVisible();
    for (const theme of THEMES) {
      await setTheme(page, theme);
      report.push(...(await measureGroup(page, period, `compare ${theme} ${viewport.name}`)));
      await page.mouse.move(0, 0);
      await testInfo.attach(`compare-${theme}-${viewport.name}.png`, {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
    }
  }
  process.stdout.write(`${report.join('\n')}\n`);
  await testInfo.attach('measured-ratios.txt', {
    body: report.join('\n'),
    contentType: 'text/plain',
  });
});
