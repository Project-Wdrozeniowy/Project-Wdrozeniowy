import { randomBytes } from 'node:crypto';
import { request as apiRequest } from '@playwright/test';
import { test, expect, gatewayURL, apiSignIn, csrfHeaders } from '../support/fixtures.js';

type OwnComment = {
  id: number;
  content: string;
  destination: {
    available: boolean;
    postTitle: string | null;
    postSlug: string | null;
    commentId: number | null;
    unavailableReason: string | null;
  };
};
type Page = { content: OwnComment[]; totalElements: number; totalPages: number; last: boolean };

// PWDRZ-213: a member's own comments through the real gateway. Pages list every comment once,
// newest first. A deleted comment leaves the list; a deleted post keeps the comment but names
// nothing of the post. Guests get 401 and another member only sees their own comments.
test('integration: a member pages through their own comments and safe destinations', async ({
  request,
  account,
}) => {
  const headers = await apiSignIn(request, account);
  const path = `${gatewayURL}/api/users/me/comments`;
  const read = async (query = '') => {
    const response = await request.get(`${path}${query}`);
    expect(response.status()).toBe(200);
    return (await response.json()) as Page;
  };
  expect(await read()).toMatchObject({ content: [], totalElements: 0, last: true });

  const other = await apiRequest.newContext();
  const guest = await apiRequest.newContext();
  try {
    const username = `e2e_${randomBytes(10).toString('hex')}`;
    const identity = { username, email: `${username}@example.test`, password: 'E2ePassword123!' };
    const registered = await other.post(`${gatewayURL}/api/auth/register`, {
      headers: await csrfHeaders(other),
      data: identity,
    });
    expect(registered.status()).toBe(201);
    const otherHeaders = await apiSignIn(other, identity);

    const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
    const title = `Commented ${username}`;
    const created = await other.post(`${gatewayURL}/api/forum/posts`, {
      headers: otherHeaders,
      data: { title, content: 'A discussion to revisit.', categoryId: categories[0].id },
    });
    expect(created.status()).toBe(201);
    const { slug } = await created.json();
    const ids: number[] = [];
    for (const content of ['First.', 'Second.', 'Third.']) {
      const comment = await request.post(`${gatewayURL}/api/forum/posts/${slug}/comments`, {
        headers,
        data: { content },
      });
      expect(comment.status()).toBe(201);
      ids.push((await comment.json()).id);
    }

    const first = await read('?page=0&size=2');
    const second = await read('?page=1&size=2');
    expect(first).toMatchObject({ totalElements: 3, totalPages: 2, last: false });
    expect(second).toMatchObject({ totalElements: 3, totalPages: 2, last: true });
    expect([...first.content, ...second.content].map(({ id }) => id)).toEqual([...ids].reverse());
    expect(first.content[0]).toMatchObject({
      content: 'Third.',
      destination: {
        available: true,
        postTitle: title,
        postSlug: slug,
        commentId: ids[2],
        unavailableReason: null,
      },
    });

    const deleted = await request.delete(`${gatewayURL}/api/forum/comments/${ids[0]}`, { headers });
    expect(deleted.status()).toBe(204);
    expect((await read()).content.map(({ id }) => id)).toEqual([ids[2], ids[1]]);

    const removed = await other.delete(`${gatewayURL}/api/forum/posts/${slug}`, {
      headers: otherHeaders,
    });
    expect(removed.status()).toBe(204);
    const afterRemoval = await read();
    expect(afterRemoval.totalElements).toBe(2);
    expect(afterRemoval.content[0]).toMatchObject({
      content: 'Third.',
      destination: {
        available: false,
        postTitle: null,
        postSlug: null,
        commentId: null,
        unavailableReason: 'POST_UNAVAILABLE',
      },
    });
    expect(JSON.stringify(afterRemoval)).not.toContain(slug);

    expect((await guest.get(path)).status()).toBe(401);
    const theirs = await other.get(`${path}?username=${account.username}`);
    expect(await theirs.json()).toMatchObject({ content: [], totalElements: 0 });
    expect((await request.get(`${path}?size=51`)).status()).toBe(400);
  } finally {
    await other.dispose();
    await guest.dispose();
  }
});
