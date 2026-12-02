import { randomBytes } from 'node:crypto';
import { request as apiRequest } from '@playwright/test';
import { apiSignIn, csrfHeaders, expect, gatewayURL, test } from '../support/fixtures.js';

test('guests and both accounts see the same overview and only their own private values', async ({
  account,
  request: owner,
}) => {
  const guest = await apiRequest.newContext();
  const other = await apiRequest.newContext();
  const api = `${gatewayURL}/api`;
  const overviewPath = `${api}/privacy/data-processing`;
  const preference = `${api}/users/me/analytics-visibility`;
  const subscriptions = `${api}/users/me/subscriptions`;
  const profile = `${api}/users/me`;
  const activity = `${api}/analytics/me`;
  const otherUsername = `e2e_${randomBytes(10).toString('hex')}`;
  const otherAccount = {
    username: otherUsername,
    email: `${otherUsername}@example.test`,
    password: 'E2eOtherPassword123!',
  };

  try {
    const registration = await other.post(`${api}/auth/register`, {
      headers: await csrfHeaders(other),
      data: otherAccount,
    });
    expect(registration.status()).toBe(201);
    const ownerHeaders = await apiSignIn(owner, account);
    const otherHeaders = await apiSignIn(other, otherAccount);
    const categories = await guest.get(`${api}/forum/categories`);
    expect(categories.status()).toBe(200);
    const postResponse = await owner.post(`${api}/forum/posts`, {
      headers: ownerHeaders,
      data: {
        title: `Privacy fixture ${account.username}`,
        content: 'Synthetic test body.',
        categoryId: (await categories.json())[0].id,
      },
    });
    expect(postResponse.status()).toBe(201);
    const post = await postResponse.json();
    expect(
      (
        await owner.put(`${api}/forum/posts/${post.slug}/subscription`, {
          headers: ownerHeaders,
        })
      ).status()
    ).toBe(204);
    expect(
      (await other.put(preference, { headers: otherHeaders, data: { enabled: true } })).status()
    ).toBe(200);

    const publicResponse = await guest.get(overviewPath);
    expect(publicResponse.status()).toBe(200);
    expect(publicResponse.headers()['cache-control']).toBe('no-store');
    const general = await publicResponse.json();
    expect(general).toEqual({
      schemaVersion: 1,
      categories: expect.arrayContaining([expect.objectContaining({ id: 'post-openings' })]),
      openingDetails: { detailRetention: 'PT720H', scheduledCleanupEnabled: true },
      tagProviderConfigured: false,
    });
    for (const category of general.categories) {
      expect(Object.keys(category).sort()).toEqual([
        'audiences',
        'fields',
        'id',
        'ownerControls',
        'purpose',
        'retentionStages',
        'unavailable',
      ]);
    }
    for (const session of [owner, other]) {
      const response = await session.get(overviewPath);
      expect(response.status()).toBe(200);
      expect(response.headers()['cache-control']).toBe('no-store');
      expect(await response.json()).toEqual(general);
    }

    const openings = `${api}/analytics/me/posts/${post.id}/openings`;
    for (const path of [profile, activity, subscriptions, preference, openings]) {
      expect((await guest.get(path)).status()).toBe(401);
    }
    const ownerResponses = await Promise.all(
      [profile, activity, subscriptions, preference, openings].map((path) => owner.get(path))
    );
    const otherResponses = await Promise.all(
      [profile, activity, subscriptions, preference].map((path) => other.get(path))
    );
    for (const response of [...ownerResponses, ...otherResponses]) {
      expect(response.status()).toBe(200);
      expect(await response.text()).not.toMatch(/"(?:password|passwordHash|sessionId|csrfToken)"/);
    }
    const [ownerProfile, ownerActivity, ownerSubscriptions, ownerPreference, ownerOpenings] =
      await Promise.all(ownerResponses.map((response) => response.json()));
    const [otherProfile, otherActivity, otherSubscriptions, otherPreference] = await Promise.all(
      otherResponses.map((response) => response.json())
    );
    expect(ownerProfile).toMatchObject({ email: account.email });
    expect(otherProfile).toMatchObject({ email: otherAccount.email });
    expect(ownerActivity).toMatchObject({ username: account.username, totalPosts: 1 });
    expect(otherActivity).toMatchObject({ username: otherUsername, totalPosts: 0 });
    expect(ownerSubscriptions.content).toEqual([expect.objectContaining({ id: post.id })]);
    expect(otherSubscriptions.content).toEqual([]);
    expect(ownerPreference).toEqual({ enabled: false });
    expect(otherPreference).toEqual({ enabled: true });
    expect(ownerOpenings).toMatchObject({ postId: post.id, totalOpenings: 0 });
    expect((await other.get(openings)).status()).toBe(404);

    const publicProfile = await guest.get(`${api}/users/${account.username}`);
    expect(publicProfile.status()).toBe(200);
    expect(await publicProfile.json()).not.toHaveProperty('email');
    const publicText = JSON.stringify(general);
    for (const value of [
      account.email,
      otherAccount.email,
      account.password,
      otherAccount.password,
    ]) {
      expect(publicText).not.toContain(value);
    }
  } finally {
    await Promise.all([guest.dispose(), other.dispose()]);
  }
});
