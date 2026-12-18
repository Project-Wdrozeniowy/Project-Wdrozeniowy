import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { apiClient } from '@/shared/api/client/api';
import { vi } from 'vitest';
import { COMMENT_EDIT_GONE } from '@/features/post-comments/comment.const';
import { useComments } from '@/shared/api/forum/useComments';
import { toast } from '@/shared/lib/toast';

vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

/** What a comment action makes stale elsewhere: the profile's list and its comment totals. */

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;

const STALE = [['/users/me/comments', 1], ['/analytics/me'], ['/users/me']];

function setup() {
  const client = new QueryClient();
  STALE.forEach((key) => client.setQueryData(key, {}));
  const { result } = renderHook(() => useComments('hello', 10), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  const invalidated = () => STALE.map((key) => client.getQueryState(key)?.isInvalidated);
  return { result, invalidated };
}

beforeEach(() => {
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  mock.onGet('/forum/posts/hello/comments').reply(200, { content: [], page: 0, last: true });
});

afterEach(() => mock.restore());

describe('after a comment action', () => {
  it('refreshes the own comments and totals after a new comment', async () => {
    mock.onPost('/forum/posts/hello/comments').reply(201, { id: 1 });
    const { result, invalidated } = setup();

    await result.current.addComment.mutateAsync({ content: 'Hi' });

    expect(invalidated()).toEqual([true, true, true]);
  });

  it('refreshes them after a deletion', async () => {
    mock.onDelete('/forum/comments/1').reply(204);
    const { result, invalidated } = setup();

    await result.current.deleteComment.mutateAsync(1);

    expect(invalidated()).toEqual([true, true, true]);
  });

  it('leaves them alone when the action fails', async () => {
    mock.onPost('/forum/posts/hello/comments').reply(500, {});
    const { result, invalidated } = setup();

    await expect(result.current.addComment.mutateAsync({ content: 'Hi' })).rejects.toThrow();

    expect(invalidated()).toEqual([false, false, false]);
  });
});

describe('editing a comment (PWDRZ-193)', () => {
  const comments = (content: string) => ({
    content: [
      {
        id: 1,
        postId: 10,
        parentId: null,
        content,
        status: 'VISIBLE',
        voteScore: 4,
        depth: 0,
        author: { id: 1, username: 'alice', displayName: 'Alice', avatarUrl: null, role: 'USER' },
        replies: [{ id: 2, status: 'VISIBLE', replies: [], content: 'A reply' }],
        createdAt: '2026-10-10T10:00:00Z',
        updatedAt: '2026-10-10T10:00:00Z',
      },
    ],
    page: 0,
    size: 20,
    totalElements: 1,
    totalPages: 1,
    first: true,
    last: true,
  });

  async function setupWithThread() {
    mock.reset();
    mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
    mock.onGet('/forum/posts/hello/comments').reply(200, comments('Original'));
    const base = setup();
    await waitFor(() =>
      expect(base.result.current.query.data?.pages[0].content[0].content).toBe('Original')
    );
    return base;
  }

  it('sends PATCH with the new text, and shows it in place, with the replies and votes it had', async () => {
    const { result } = await setupWithThread();
    mock.onPatch('/forum/comments/1').reply(200, {
      id: 1,
      postId: 10,
      content: 'Edited',
      status: 'VISIBLE',
      voteScore: 0,
      replies: [],
      updatedAt: '2026-10-11T08:00:00Z',
    });

    await act(async () => {
      await result.current.updateComment.mutateAsync({ id: 1, content: 'Edited' });
    });

    expect(JSON.parse(mock.history.patch[0].data)).toEqual({ content: 'Edited' });
    await waitFor(() =>
      expect(result.current.query.data!.pages[0].content[0].content).toBe('Edited')
    );
    const edited = result.current.query.data!.pages[0].content[0];
    expect(edited.content).toBe('Edited');
    expect(edited.updatedAt).toBe('2026-10-11T08:00:00Z');
    expect(edited.replies.map((reply) => reply.id)).toEqual([2]);
    expect(edited.voteScore).toBe(4);
  });

  it('does not read the thread again: its position stays', async () => {
    const { result } = await setupWithThread();
    mock
      .onPatch('/forum/comments/1')
      .reply(200, { id: 1, content: 'Edited', updatedAt: 'x', replies: [] });
    const reads = mock.history.get.filter(
      (call) => call.url === '/forum/posts/hello/comments'
    ).length;

    await act(async () => {
      await result.current.updateComment.mutateAsync({ id: 1, content: 'Edited' });
    });

    expect(
      mock.history.get.filter((call) => call.url === '/forum/posts/hello/comments')
    ).toHaveLength(reads);
  });

  it('makes no new comment, and refreshes only what shows the text: the own comments list', async () => {
    const { result, invalidated } = await setupWithThread();
    mock
      .onPatch('/forum/comments/1')
      .reply(200, { id: 1, content: 'Edited', updatedAt: 'x', replies: [] });

    await act(async () => {
      await result.current.updateComment.mutateAsync({ id: 1, content: 'Edited' });
    });

    expect(mock.history.post).toHaveLength(0);
    // The own list is stale; the totals and the profile are not (an edit changes no count).
    expect(invalidated()).toEqual([true, false, false]);
  });

  it('leaves the thread as it was when the server did not accept the change', async () => {
    const { result, invalidated } = await setupWithThread();
    mock.onPatch('/forum/comments/1').reply(500, { detail: 'PSQLException' });

    await act(async () => {
      await result.current.updateComment
        .mutateAsync({ id: 1, content: 'Edited' })
        .catch(() => undefined);
    });

    expect(result.current.query.data!.pages[0].content[0].content).toBe('Original');
    expect(invalidated()).toEqual([false, false, false]);
  });

  it('says in a toast that the comment is gone (404), since the editor goes with the comment and its own message with it', async () => {
    const { result } = await setupWithThread();
    mock.onPatch('/forum/comments/1').reply(404, { status: 404 });

    await act(async () => {
      await result.current.updateComment
        .mutateAsync({ id: 1, content: 'Edited' })
        .catch(() => undefined);
    });

    expect(toast.error).toHaveBeenCalledWith(COMMENT_EDIT_GONE);
  });

  it('asks the API client not to print the failure: its global toast would show the server text', async () => {
    const { result } = await setupWithThread();
    mock.onPatch('/forum/comments/1').reply(500, { detail: 'PSQLException secret-host' });

    await act(async () => {
      await result.current.updateComment
        .mutateAsync({ id: 1, content: 'Edited' })
        .catch(() => undefined);
    });

    expect(toast.error).not.toHaveBeenCalledWith(
      expect.stringContaining('PSQLException'),
      expect.anything()
    );
    expect(vi.mocked(toast.error).mock.calls.flat().join(' ')).not.toMatch(/PSQL|secret-host/);
  });

  it('shows no toast for the other failures: the editor says them itself', async () => {
    const { result } = await setupWithThread();
    mock.onPatch('/forum/comments/1').reply(500, {});

    await act(async () => {
      await result.current.updateComment
        .mutateAsync({ id: 1, content: 'Edited' })
        .catch(() => undefined);
    });

    expect(toast.error).not.toHaveBeenCalled();
  });

  it('reads the thread and the own list again when the comment is gone (404)', async () => {
    const { result, invalidated } = await setupWithThread();
    mock.onPatch('/forum/comments/1').reply(404, { status: 404 });
    const reads = mock.history.get.filter(
      (call) => call.url === '/forum/posts/hello/comments'
    ).length;

    await act(async () => {
      await result.current.updateComment
        .mutateAsync({ id: 1, content: 'Edited' })
        .catch(() => undefined);
    });

    await waitFor(() =>
      expect(
        mock.history.get.filter((call) => call.url === '/forum/posts/hello/comments').length
      ).toBeGreaterThan(reads)
    );
    expect(invalidated()[0]).toBe(true);
  });
});

describe('the notification state of the discussion (PWDRZ-230)', () => {
  const stateKey = ['/forum/posts/hello/subscription', { viewer: 'alice' }];
  const otherKey = ['/forum/posts/other/subscription', { viewer: 'alice' }];

  it('is read again after a new comment or reply: it starts watching the discussion', async () => {
    mock.onPost('/forum/posts/hello/comments').reply(201, { id: 1 });
    const client = new QueryClient();
    client.setQueryData(stateKey, { state: 'NOT_WATCHING' });
    const { result } = renderHook(() => useComments('hello', 10), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });

    await result.current.addComment.mutateAsync({ content: 'Hi' });
    expect(client.getQueryState(stateKey)?.isInvalidated).toBe(true);
    client
      .getQueryCache()
      .find({ queryKey: stateKey })!
      .setState({ isInvalidated: false } as never);

    await result.current.addComment.mutateAsync({ content: 'A reply', parentId: 3 });
    expect(client.getQueryState(stateKey)?.isInvalidated).toBe(true);
  });

  it('is not read again when the comment was not accepted', async () => {
    mock.onPost('/forum/posts/hello/comments').reply(500, {});
    const client = new QueryClient();
    client.setQueryData(stateKey, { state: 'NOT_WATCHING' });
    const { result } = renderHook(() => useComments('hello', 10), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });

    await result.current.addComment.mutateAsync({ content: 'Hi' }).catch(() => undefined);
    expect(client.getQueryState(stateKey)?.isInvalidated).toBe(false);
  });

  it('is read again for the discussion on screen, whichever it is', async () => {
    mock.onPost('/forum/posts/hello/comments').reply(201, { id: 1 });
    const client = new QueryClient();
    client.setQueryData(otherKey, { state: 'MUTED' });
    const { result } = renderHook(() => useComments('hello', 10), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });

    await result.current.addComment.mutateAsync({ content: 'Hi' });
    // Only one discussion is ever on screen, so every state is read again (cheap, and never wrong).
    expect(client.getQueryState(otherKey)?.isInvalidated).toBe(true);
  });
});
