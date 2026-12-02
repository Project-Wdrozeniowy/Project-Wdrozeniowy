import { randomBytes } from 'node:crypto';
import { request as apiRequest } from '@playwright/test';
import { test, expect, gatewayURL, apiSignIn, csrfHeaders } from '../support/fixtures.js';

type Day = { date: string; measured: boolean; posts: number | null; comments: number | null };
type Series = {
  period: string;
  windowStart: string;
  windowEnd: string;
  collectedFrom: string;
  postsInWindow: number;
  commentsInWindow: number;
  days: Day[];
};

// PWDRZ-209: a member's own posts and comments per UTC day through the real gateway. The account
// is created by this test, so its history starts today: earlier days are not measured and only
// the current UTC day carries counts. A deleted comment leaves the series; guests get 401 and
// another member only ever sees their own, empty series.
test('integration: a member gets their own daily posts and comments', async ({
  request,
  account,
}) => {
  const headers = await apiSignIn(request, account);
  const path = `${gatewayURL}/api/analytics/me/activity`;

  const read = async (period = '7d') => {
    const response = await request.get(`${path}?period=${period}`);
    expect(response.status()).toBe(200);
    return (await response.json()) as Series;
  };

  const empty = await read();
  expect(empty.period).toBe('7d');
  expect(empty.days).toHaveLength(7);
  expect(empty.days.at(-1)).toMatchObject({ measured: true, posts: 0, comments: 0 });
  expect(empty.postsInWindow).toBe(0);
  expect(empty.commentsInWindow).toBe(0);

  const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
  const created = await request.post(`${gatewayURL}/api/forum/posts`, {
    headers,
    data: {
      title: `Activity series ${account.username}`,
      content: 'A post that shows up in the daily activity.',
      categoryId: categories[0].id,
    },
  });
  expect(created.status()).toBe(201);
  const { slug } = await created.json();
  const commentIds: number[] = [];
  for (const content of ['A first comment.', 'A second comment.']) {
    const comment = await request.post(`${gatewayURL}/api/forum/posts/${slug}/comments`, {
      headers,
      data: { content },
    });
    expect(comment.status()).toBe(201);
    commentIds.push((await comment.json()).id);
  }

  const summary = await (await request.get(`${gatewayURL}/api/analytics/me`)).json();
  for (const period of ['7d', '30d']) {
    const series = await read(period);
    expect(series.period).toBe(period);
    expect(series.days).toHaveLength(period === '7d' ? 7 : 30);
    expect(series.days.at(-1)).toMatchObject({ measured: true, posts: 1, comments: 2 });
    expect(series.postsInWindow).toBe(1);
    expect(series.commentsInWindow).toBe(2);
    expect(series.postsInWindow).toBe(summary.totalPosts);
    expect(series.commentsInWindow).toBe(summary.totalComments);
    const historyDay = series.collectedFrom.slice(0, 10);
    for (const day of series.days) {
      expect(day.measured).toBe(day.date >= historyDay);
      if (!day.measured) {
        expect(day.posts).toBeNull();
        expect(day.comments).toBeNull();
      }
    }
  }

  const deleted = await request.delete(`${gatewayURL}/api/forum/comments/${commentIds[0]}`, {
    headers,
  });
  expect(deleted.status()).toBe(204);
  const afterDeletion = await read();
  expect(afterDeletion.days.at(-1)).toMatchObject({ measured: true, posts: 1, comments: 1 });
  expect(afterDeletion.commentsInWindow).toBe(1);

  for (const period of ['24h', '90d', 'abc']) {
    expect((await request.get(`${path}?period=${period}`)).status()).toBe(400);
  }

  const guest = await apiRequest.newContext();
  const other = await apiRequest.newContext();
  try {
    expect((await guest.get(path)).status()).toBe(401);

    const username = `e2e_${randomBytes(10).toString('hex')}`;
    const identity = { username, email: `${username}@example.test`, password: 'E2ePassword123!' };
    const registered = await other.post(`${gatewayURL}/api/auth/register`, {
      headers: await csrfHeaders(other),
      data: identity,
    });
    expect(registered.status()).toBe(201);
    await apiSignIn(other, identity);
    const response = await other.get(`${path}?username=${account.username}`);
    expect(response.status()).toBe(200);
    const theirs = (await response.json()) as Series;
    expect(theirs.postsInWindow).toBe(0);
    expect(theirs.commentsInWindow).toBe(0);
    expect(theirs.days.at(-1)).toMatchObject({ measured: true, posts: 0, comments: 0 });
  } finally {
    await guest.dispose();
    await other.dispose();
  }
});
