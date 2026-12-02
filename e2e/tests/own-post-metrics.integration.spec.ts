import { randomUUID } from 'node:crypto';
import { request as apiRequest } from '@playwright/test';
import { test, expect, gatewayURL, apiSignIn, csrfHeaders } from '../support/fixtures.js';

type Metrics = {
  openingsCoverage: string;
  windowStart: string;
  posts: {
    totalElements: number;
    content: {
      postId: number;
      slug: string;
      status: string;
      openingsInWindow: number | null;
      commentsInWindow: number;
      currentVoteScore: number;
      currentUpvotes: number;
      totalOpenings: number;
      totalComments: number;
    }[];
  };
};

// PWDRZ-205: an author compares their posts through the real gateway. Openings, a comment and a
// vote show up on their post only, sorting puts it first, and a draft is listed for its author.
// The window is the one of the public activity. Guests get 401.
test('integration: an author compares the response to their own posts', async ({
  request,
  account,
}) => {
  const headers = await apiSignIn(request, account);
  const path = `${gatewayURL}/api/analytics/me/posts`;
  const read = async (query = '') => {
    const response = await request.get(`${path}${query}`);
    expect(response.status()).toBe(200);
    return (await response.json()) as Metrics;
  };
  expect((await read()).posts).toMatchObject({ content: [], totalElements: 0 });

  const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
  const create = async (title: string, status?: string) => {
    const created = await request.post(`${gatewayURL}/api/forum/posts`, {
      headers,
      data: {
        title: `${title} ${account.username}`,
        content: 'A post to compare.',
        categoryId: categories[0].id,
        ...(status && { status }),
      },
    });
    expect(created.status()).toBe(201);
    return (await created.json()) as { id: number; slug: string };
  };
  const popular = await create('Popular');
  const quiet = await create('Quiet');
  const draft = await create('Draft', 'DRAFT');

  const guest = await apiRequest.newContext();
  try {
    const guestHeaders = await csrfHeaders(guest);
    for (const openingId of [randomUUID(), randomUUID()]) {
      const opened = await guest.post(`${gatewayURL}/api/forum/posts/${popular.slug}/openings`, {
        headers: guestHeaders,
        data: { openingId },
      });
      expect(opened.status()).toBe(204);
    }
    const comment = await request.post(`${gatewayURL}/api/forum/posts/${popular.slug}/comments`, {
      headers,
      data: { content: 'A counted comment.' },
    });
    expect(comment.status()).toBe(201);

    const metrics = await read();
    expect(metrics.posts.totalElements).toBe(3);
    expect(metrics.posts.content.map(({ postId }) => postId)).toEqual([
      draft.id,
      quiet.id,
      popular.id,
    ]);
    expect(metrics.posts.content[0]).toMatchObject({ status: 'DRAFT', openingsInWindow: 0 });
    expect(metrics.openingsCoverage).toBe('PARTIAL');
    const activity = await (
      await guest.get(`${gatewayURL}/api/analytics/public/activity?period=7d`)
    ).json();
    expect(metrics.windowStart).toBe(activity.windowStart);

    for (const sort of ['openings', 'comments']) {
      const [first] = (await read(`?period=30d&sort=${sort}&size=1`)).posts.content;
      expect(first).toMatchObject({
        postId: popular.id,
        openingsInWindow: 2,
        commentsInWindow: 1,
        currentVoteScore: 0,
        totalOpenings: 2,
        totalComments: 1,
      });
    }

    expect((await guest.get(path)).status()).toBe(401);
    for (const query of ['period=90d', 'sort=title', 'direction=up', 'size=51']) {
      expect((await request.get(`${path}?${query}`)).status()).toBe(400);
    }
  } finally {
    await guest.dispose();
  }
});
