import { randomBytes } from 'node:crypto';
import { request as apiRequest, type APIRequestContext } from '@playwright/test';
import { test, expect, gatewayURL, apiSignIn, csrfHeaders } from '../support/fixtures.js';

type Notification = {
  type: string;
  entityId: number;
  destination: { available: boolean; postSlug: string; commentId: number } | null;
};

async function signInNewMember(client: APIRequestContext) {
  const username = `e2e_${randomBytes(10).toString('hex')}`;
  const identity = { username, email: `${username}@example.test`, password: 'E2ePassword123!' };
  const registration = await client.post(`${gatewayURL}/api/auth/register`, {
    headers: await csrfHeaders(client),
    data: identity,
  });
  expect(registration.status()).toBe(201);
  return apiSignIn(client, identity);
}

async function notifications(client: APIRequestContext) {
  const response = await client.get(`${gatewayURL}/api/notifications`);
  expect(response.status()).toBe(200);
  return ((await response.json()) as { content: Notification[] }).content;
}

test('integration: discussion watch, mute and re-enable govern real notifications', async ({
  account,
  request,
}) => {
  const authorHeaders = await apiSignIn(request, account);
  const categories = await request.get(`${gatewayURL}/api/forum/categories`);
  expect(categories.status()).toBe(200);
  const thread = await request.post(`${gatewayURL}/api/forum/posts`, {
    headers: authorHeaders,
    data: {
      title: `Watched discussion ${account.username}`,
      content: 'A new discussion.',
      categoryId: (await categories.json())[0].id,
    },
  });
  expect(thread.status()).toBe(201);
  const { id: postId, slug } = (await thread.json()) as { id: number; slug: string };
  const postUrl = `${gatewayURL}/api/forum/posts/${slug}`;
  const subscription = `${postUrl}/subscription`;
  const reader = await apiRequest.newContext();
  const bystander = await apiRequest.newContext();
  try {
    expect((await bystander.get(subscription)).status()).toBe(401);
    const readerHeaders = await signInNewMember(reader);
    await signInNewMember(bystander);
    const state = async (client: APIRequestContext) => {
      const response = await client.get(subscription);
      expect(response.status()).toBe(200);
      expect(response.headers()['cache-control']).toBe('no-store');
      return (await response.json()).state;
    };
    const comment = async (
      client: APIRequestContext,
      headers: Record<string, string>,
      content: string,
      parentId?: number
    ) => {
      const response = await client.post(`${postUrl}/comments`, {
        headers,
        data: { content, parentId },
      });
      expect(response.status()).toBe(201);
      return ((await response.json()) as { id: number }).id;
    };
    const vote = (voteType: 'UP' | 'DOWN') =>
      reader.post(`${gatewayURL}/api/forum/votes`, {
        headers: readerHeaders,
        data: { entityType: 'POST', entityId: postId, voteType },
      });

    expect(await state(reader)).toBe('NOT_WATCHING');
    expect((await vote('DOWN')).status()).toBe(201);
    expect(await state(reader)).toBe('NOT_WATCHING');
    const parent = await comment(request, authorHeaders, 'First contribution');
    expect(await state(request)).toBe('WATCHING');
    expect(await notifications(request)).toEqual([]);
    expect((await vote('UP')).status()).toBe(200);
    expect(await state(reader)).toBe('WATCHING');
    expect(await notifications(request)).toEqual([]);

    const next = await comment(request, authorHeaders, 'Activity for the watcher', parent);
    expect(await notifications(reader)).toEqual([
      expect.objectContaining({ type: 'COMMENT_ON_POST', entityId: next }),
    ]);
    const readerComment = await comment(reader, readerHeaders, 'A reply from the watcher', parent);
    expect((await reader.delete(subscription)).status()).toBe(403);
    expect((await reader.delete(subscription, { headers: readerHeaders })).status()).toBe(204);
    expect((await vote('UP')).status()).toBe(200);
    await comment(reader, readerHeaders, 'Still participating after mute', parent);
    await comment(request, authorHeaders, 'Direct reply during mute', readerComment);
    expect(await state(reader)).toBe('MUTED');
    expect((await notifications(reader)).map(({ entityId }) => entityId)).toEqual([next]);

    expect((await reader.put(subscription, { headers: readerHeaders })).status()).toBe(204);
    expect(await state(reader)).toBe('WATCHING');
    const reenabled = await comment(
      request,
      authorHeaders,
      'Direct reply after re-enable',
      readerComment
    );
    expect((await notifications(reader)).filter(({ entityId }) => entityId === reenabled)).toEqual([
      expect.objectContaining({
        type: 'REPLY_TO_COMMENT',
        destination: expect.objectContaining({
          available: true,
          postSlug: slug,
          commentId: reenabled,
        }),
      }),
    ]);
    const comments = await request.get(`${postUrl}/comments`);
    expect(comments.status()).toBe(200);
    expect(JSON.stringify(await comments.json())).toContain(`"id":${reenabled}`);
    expect(await state(bystander)).toBe('NOT_WATCHING');
    expect(await notifications(bystander)).toEqual([]);
  } finally {
    await Promise.all([reader.dispose(), bystander.dispose()]);
  }
});
