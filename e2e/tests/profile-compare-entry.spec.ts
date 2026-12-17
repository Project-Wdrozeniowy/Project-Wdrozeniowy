import { test, expect, signIn } from '../support/fixtures.js';

// PWDRZ-233: the prominent way to "Compare my posts" in the top card of the own profile, in every
// section, by keyboard and on a phone. Nobody else is offered it.

const TABS = ['', '?tab=comments', '?tab=activity', '?tab=subscriptions'] as const;

test('the owner finds the comparison at the top of every profile section and opens it by keyboard', async ({
  page,
  account,
}) => {
  await signIn(page, account);

  for (const search of TABS) {
    await page.goto(`/profile${search}`);
    const card = page.getByRole('region', { name: 'Profile' });
    const compare = card.getByRole('link', { name: 'Compare my posts' });
    await expect(compare).toBeVisible();
    await expect(page.getByRole('link', { name: 'Compare my posts' })).toHaveCount(1);
    // First among the card's actions.
    await expect(card.getByRole('link').first()).toHaveAccessibleName('Compare my posts');
  }

  // Reachable with Tab alone, and Enter opens the existing comparison.
  await page.goto('/profile?tab=activity');
  const compare = page.getByRole('link', { name: 'Compare my posts' });
  let reached = false;
  for (let step = 0; step < 40 && !reached; step++) {
    await page.keyboard.press('Tab');
    reached = await compare.evaluate((link) => link === document.activeElement);
  }
  expect(reached).toBe(true);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/profile\/publications$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Compare my posts' })).toBeVisible();
});

for (const width of [390, 320] as const) {
  test(`on a ${width}px phone the entry is whole, full width and near the top`, async ({
    page,
    account,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await signIn(page, account);
    await page.goto('/profile?tab=activity');
    const compare = page.getByRole('link', { name: 'Compare my posts' });
    await expect(compare).toBeVisible();
    const box = (await compare.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.width).toBeGreaterThan(width * 0.6);
    expect(box.height).toBeGreaterThanOrEqual(40);
    // Above the fold of a phone, without scrolling.
    expect(box.y + box.height).toBeLessThanOrEqual(800);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
  });
}

test('a guest is sent to sign in and the public author page offers no own-data action', async ({
  page,
  browser,
  account,
}) => {
  await page.goto('/profile');
  await expect(page).toHaveURL(/\/login/);

  const guest = await browser.newPage();
  await guest.goto(`/users/${account.username}`);
  await expect(
    guest.getByRole('heading', { level: 1 }).or(guest.getByText(account.username)).first()
  ).toBeVisible();
  await expect(guest.getByRole('link', { name: 'Compare my posts' })).toHaveCount(0);
  await guest.close();

  // The owner looking at the public page sees it as others do: no comparison action there.
  await signIn(page, account);
  await page.goto(`/users/${account.username}`);
  await expect(page.getByRole('link', { name: 'Open your profile' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Compare my posts' })).toHaveCount(0);
});
