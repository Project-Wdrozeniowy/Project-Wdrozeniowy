import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// PWDRZ-208 (QA-04): the unselected label of the shared selector measured 4.39:1 (light) and 4.04:1
// (dark). The ratios are computed here from the theme tokens in globals.css and from the classes the
// component really uses, so a change to either is measured, not assumed.
const read = (relative: string) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');
const source = read('../ChoiceSwitch.tsx');
const css = read('../../../app/styles/globals.css');

type Theme = 'light' | 'dark';

function tokens(theme: Theme): Record<string, string> {
  const block =
    theme === 'light'
      ? css.slice(css.indexOf(":root[data-theme='light']"), css.indexOf(":root[data-theme='dark']"))
      : css.slice(css.indexOf(":root[data-theme='dark']"), css.indexOf('body {'));
  return Object.fromEntries(
    [...block.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6});/g)].map((match) => [match[1], match[2]])
  );
}

function luminance(hex: string) {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function ratio(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

/** The classes of the unselected option: the branch after the colon of the selected-state ternary. */
const unselected = source.match(/option\.id === value \? '[^']*' : '([^']*)'/)?.[1] ?? '';
const focusRing = source.match(/peer-focus-visible:outline-([a-z][a-z0-9-]*)/)?.[1] ?? '';
const labelClass = unselected.split(/\s+/).find((name) => /^text-/.test(name)) ?? '';
const hoverClass = unselected.split(/\s+/).find((name) => /^hover:text-/.test(name)) ?? '';
const groupBackground =
  source.match(/<fieldset className="(?:[^"]*\s)?bg-([a-z-]+)[\s"]/)?.[1] ?? '';

describe.each<Theme>(['light', 'dark'])('ChoiceSwitch contrast in the %s theme', (theme) => {
  const palette = tokens(theme);
  const color = (className: string, prefix: string) => {
    const token = className.replace(prefix, '');
    // Only a semantic theme token counts: a fixed palette colour does not follow the theme.
    expect(palette[token], `"${className}" is not a semantic token`).toBeDefined();
    return palette[token];
  };

  it('finds the classes it measures', () => {
    expect(labelClass).not.toBe('');
    expect(hoverClass).not.toBe('');
    expect(focusRing).not.toBe('');
    expect(groupBackground).toBe('raised');
  });

  it('keeps the unselected label at 4.5:1 or more on the selector background', () => {
    const label = color(labelClass, 'text-');
    expect(ratio(label, palette[groupBackground])).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps the unselected label at 4.5:1 or more when hovered (the background does not change)', () => {
    const label = color(hoverClass, 'hover:text-');
    expect(ratio(label, palette[groupBackground])).toBeGreaterThanOrEqual(4.5);
  });

  it('draws the keyboard focus ring at 3:1 or more against the selector background', () => {
    const ring = color(focusRing, '');
    expect(ratio(ring, palette[groupBackground])).toBeGreaterThanOrEqual(3);
  });

  it('keeps the selected label at 4.5:1 or more on its own surface', () => {
    expect(ratio(palette.fg, palette.surface)).toBeGreaterThanOrEqual(4.5);
  });
});
