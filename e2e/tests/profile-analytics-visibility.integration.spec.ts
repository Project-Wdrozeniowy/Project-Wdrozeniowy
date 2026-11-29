import { randomBytes } from 'node:crypto';
import { request as apiRequest, type APIResponse } from '@playwright/test';
import { apiSignIn, csrfHeaders, expect, gatewayURL, test } from '../support/fixtures.js';

test('public profile analytics requires owner opt-in and revokes the same URLs', async ({
  account,
  request: owner,
}) => {
  const guest = await apiRequest.newContext();
  const visitor = await apiRequest.newContext();
  const preference = `${gatewayURL}/api/users/me/analytics-visibility`;
  const profile = `${gatewayURL}/api/users/${account.username}`;
  const summary = `${gatewayURL}/api/analytics/public/profiles/${account.username}/summary`;

  function expectUncached(response: APIResponse) {
    expect(response.headers()['cache-control']).toBe('no-store');
    expect(response.headers()).not.toHaveProperty('etag');
    expect(response.headers()).not.toHaveProperty('last-modified');
  }

  try {
    const visitorUsername = `e2e_${randomBytes(10).toString('hex')}`;
    const visitorAccount = {
      username: visitorUsername,
      email: `${visitorUsername}@example.test`,
      password: account.password,
    };
    expect(
      (
        await visitor.post(`${gatewayURL}/api/auth/register`, {
          headers: await csrfHeaders(visitor),
          data: visitorAccount,
        })
      ).status()
    ).toBe(201);
    const visitorHeaders = await apiSignIn(visitor, visitorAccount);
    let ownerHeaders = await apiSignIn(owner, account);

    expect((await guest.get(preference)).status()).toBe(401);
    expect(await (await owner.get(preference)).json()).toEqual({ enabled: false });
    expect((await owner.put(preference, { data: { enabled: true } })).status()).toBe(403);
    for (const data of [{}, { enabled: null }, { enabled: 'true' }, { enabled: 1 }]) {
      expect((await owner.put(preference, { headers: ownerHeaders, data })).status()).toBe(400);
    }
    expect(
      (
        await visitor.put(preference, {
          headers: visitorHeaders,
          data: { enabled: true },
        })
      ).status()
    ).toBe(200);
    expect(await (await visitor.get(preference)).json()).toEqual({ enabled: true });
    expect(await (await owner.get(preference)).json()).toEqual({ enabled: false });
    const visitorSummary = await guest.get(summary.replace(account.username, visitorUsername));
    expect(visitorSummary.status()).toBe(200);
    expect(await visitorSummary.json()).toMatchObject({ postCount: 0, commentCount: 0 });

    const missing = await guest.get(
      summary.replace(account.username, `${account.username}_missing`)
    );
    const privateSummary = await guest.get(summary);
    expect(missing.status()).toBe(404);
    expect(privateSummary.status()).toBe(404);
    expect(await missing.json()).toEqual(await privateSummary.json());
    expectUncached(privateSummary);
    expect((await guest.get(profile)).status()).toBe(200);

    const categories = await (await guest.get(`${gatewayURL}/api/forum/categories`)).json();
    const postResponse = await owner.post(`${gatewayURL}/api/forum/posts`, {
      headers: ownerHeaders,
      data: {
        title: `Public analytics ${account.username}`,
        content: 'Synthetic test body.',
        categoryId: categories[0].id,
      },
    });
    expect(postResponse.status()).toBe(201);
    const post = await postResponse.json();
    expect(
      (
        await owner.post(`${gatewayURL}/api/forum/posts/${post.slug}/comments`, {
          headers: ownerHeaders,
          data: { content: 'Synthetic test comment.' },
        })
      ).status()
    ).toBe(201);

    const enabled = await owner.put(preference, { headers: ownerHeaders, data: { enabled: true } });
    expect(enabled.status()).toBe(200);
    expect(await enabled.json()).toEqual({ enabled: true });
    expect(
      (
        await owner.patch(`${gatewayURL}/api/users/me`, {
          headers: ownerHeaders,
          data: { displayName: 'Synthetic analytics owner' },
        })
      ).status()
    ).toBe(200);
    expect(
      (await owner.post(`${gatewayURL}/api/auth/logout`, { headers: ownerHeaders })).status()
    ).toBe(204);
    ownerHeaders = await apiSignIn(owner, account);
    expect(await (await owner.get(preference)).json()).toEqual({ enabled: true });
    expect((await owner.get(`${gatewayURL}/api/analytics/me`)).status()).toBe(200);
    expect((await guest.get(`${summary}?period=24h`)).status()).toBe(400);

    for (const viewer of [guest, visitor]) {
      for (const period of ['7d', '30d']) {
        const response = await viewer.get(`${summary}?period=${period}`);
        expect(response.status()).toBe(200);
        expectUncached(response);
        const data = await response.json();
        expect(data).toEqual({
          period,
          windowStart: expect.stringMatching(/T00:00:00Z$/),
          windowEnd: data.generatedAt,
          generatedAt: expect.any(String),
          postCount: 1,
          commentCount: 1,
        });
      }
    }
    const head = await guest.head(summary);
    expect(head.status()).toBe(200);
    expectUncached(head);

    const disabled = await owner.put(preference, {
      headers: ownerHeaders,
      data: { enabled: false },
    });
    expect(disabled.status()).toBe(200);
    expect(await disabled.json()).toEqual({ enabled: false });
    for (const viewer of [guest, visitor]) {
      for (const period of ['7d', '30d']) {
        const response = await viewer.get(`${summary}?period=${period}`, {
          headers: {
            'If-None-Match': '"previous"',
            'If-Modified-Since': 'Tue, 01 Jan 2030 00:00:00 GMT',
          },
        });
        expect(response.status()).toBe(404);
        expectUncached(response);
        expect(await response.json()).toEqual(await privateSummary.json());
      }
    }
    expect((await guest.head(summary)).status()).toBe(404);
    expect((await guest.get(profile)).status()).toBe(200);
    expect((await owner.get(`${gatewayURL}/api/analytics/me`)).status()).toBe(200);
  } finally {
    await Promise.all([guest.dispose(), visitor.dispose()]);
  }
});
