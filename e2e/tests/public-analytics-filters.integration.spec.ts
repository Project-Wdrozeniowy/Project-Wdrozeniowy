import { randomUUID } from 'node:crypto';
import { request as apiRequest } from '@playwright/test';
import { test, expect, gatewayURL, apiSignIn, csrfHeaders } from '../support/fixtures.js';

type Activity = {
  categoryId: number | null;
  uncategorized: boolean;
  openingsCollectedFrom: string;
  totalPosts: number;
  totalComments: number;
  totalOpenings: number;
  days: { date: string; openingsMeasured: boolean; openings: number | null }[];
};
type Window = { posts: number; comments: number; openings: number | null };
type Comparison = {
  categoryId: number | null;
  current: Window & { openingsCoverage: string };
  previous: Window & { openingsCoverage: string };
  openings: { comparable: boolean; change: number | null; changePercent: number | null };
};

// PWDRZ-207: public activity and comparison of one category, read by a guest through the real
// gateway. A post, its comment and its openings move only its category and the totals. On this
// fresh stack openings are collected since today, so earlier days have none and the previous
// window is not a baseline.
test('integration: public analytics follow a category filter and count openings', async ({
  request,
  account,
}) => {
  const guest = await apiRequest.newContext();
  try {
    const read = async <T>(figure: 'activity' | 'comparison', filter: string) => {
      const response = await guest.get(
        `${gatewayURL}/api/analytics/public/${figure}?period=7d${filter}`
      );
      expect(response.status()).toBe(200);
      return (await response.json()) as T;
    };
    const totals = async (filter: string) => {
      const activity = await read<Activity>('activity', filter);
      return [activity.totalPosts, activity.totalComments, activity.totalOpenings];
    };

    const categories = await (await guest.get(`${gatewayURL}/api/forum/categories`)).json();
    const topic = `&categoryId=${categories[0].id}`;
    const other = `&categoryId=${categories[1].id}`;
    const before = {
      topic: await totals(topic),
      other: await totals(other),
      without: await totals('&uncategorized=true'),
      all: await totals(''),
    };

    const headers = await apiSignIn(request, account);
    const created = await request.post(`${gatewayURL}/api/forum/posts`, {
      headers,
      data: {
        title: `Filtered analytics ${account.username}`,
        content: 'A post counted in one category.',
        categoryId: categories[0].id,
      },
    });
    expect(created.status()).toBe(201);
    const { slug } = await created.json();
    const comment = await request.post(`${gatewayURL}/api/forum/posts/${slug}/comments`, {
      headers,
      data: { content: 'A counted comment.' },
    });
    expect(comment.status()).toBe(201);
    const guestHeaders = await csrfHeaders(guest);
    for (const openingId of [randomUUID(), randomUUID()]) {
      const opened = await guest.post(`${gatewayURL}/api/forum/posts/${slug}/openings`, {
        headers: guestHeaders,
        data: { openingId },
      });
      expect(opened.status()).toBe(204);
    }

    const moved = ([posts, comments, openings]: number[]) => [
      posts + 1,
      comments + 1,
      openings + 2,
    ];
    expect(await totals(topic)).toEqual(moved(before.topic));
    expect(await totals('')).toEqual(moved(before.all));
    expect(await totals(other)).toEqual(before.other);
    expect(await totals('&uncategorized=true')).toEqual(before.without);

    const activity = await read<Activity>('activity', topic);
    expect(activity.categoryId).toBe(categories[0].id);
    expect(activity.uncategorized).toBe(false);
    const collectionDay = activity.openingsCollectedFrom.slice(0, 10);
    for (const day of activity.days) {
      expect(day.openingsMeasured).toBe(day.date >= collectionDay);
      expect(day.openings === null).toBe(!day.openingsMeasured);
    }

    const comparison = await read<Comparison>('comparison', topic);
    expect(comparison.categoryId).toBe(categories[0].id);
    expect(comparison.current).toMatchObject({
      posts: activity.totalPosts,
      comments: activity.totalComments,
      openings: activity.totalOpenings,
      openingsCoverage: 'PARTIAL',
    });
    expect(comparison.previous).toMatchObject({ openings: null, openingsCoverage: 'NONE' });
    expect(comparison.openings).toMatchObject({
      comparable: false,
      change: null,
      changePercent: null,
    });

    for (const figure of ['activity', 'comparison']) {
      const status = async (query: string) =>
        (await guest.get(`${gatewayURL}/api/analytics/public/${figure}?${query}`)).status();
      expect(await status(`categoryId=${categories[0].id}&uncategorized=true`)).toBe(400);
      expect(await status('categoryId=abc')).toBe(400);
      expect(await status('categoryId=999999999')).toBe(404);
    }
  } finally {
    await guest.dispose();
  }
});
