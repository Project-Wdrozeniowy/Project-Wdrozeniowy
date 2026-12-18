import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { apiClient } from '@/shared/api/client/api';
import {
  invalidateDiscussionState,
  isDiscussionStateKey,
} from '@/shared/api/forum/discussionState';
import { useDiscussionState } from '@/shared/api/forum/useDiscussionState';
import { getGetDiscussionNotificationStateQueryKey } from '@/shared/api/generated/orbita.api';
import { useStore } from '@/store';
import { SIGNED_OUT, signInUser } from '@/test/session';

vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;
let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const reads = () => mock.history.get.filter((call) => /\/subscription$/.test(call.url ?? ''));

beforeEach(() => {
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  client = new QueryClient();
  useStore.setState({ ...SIGNED_OUT });
});
afterEach(() => {
  client.clear();
  mock.restore();
});

describe('isDiscussionStateKey', () => {
  it('knows the key of a discussion’s notification state, and no other', () => {
    expect(isDiscussionStateKey(getGetDiscussionNotificationStateQueryKey('a-post'))).toBe(true);
    expect(isDiscussionStateKey(['/forum/posts/a-post/subscription', { viewer: 'bob' }])).toBe(
      true
    );
    for (const key of [
      ['/forum/posts/a-post'],
      ['/forum/posts/a-post/comments'],
      ['/users/me/subscriptions'],
      ['/forum/posts/a/b/subscription'],
      [42],
      [],
    ]) {
      expect(isDiscussionStateKey(key)).toBe(false);
    }
  });
});

describe('useDiscussionState', () => {
  it('asks nobody for a guest: the state needs a session', async () => {
    const { result } = renderHook(() => useDiscussionState('hello'), { wrapper });
    expect(result.current.fetchStatus).toBe('idle');
    expect(reads()).toHaveLength(0);
  });

  it('asks nobody while the session is still being restored', async () => {
    useStore.setState({ isAuthenticated: true, isInitialized: false });
    const { result } = renderHook(() => useDiscussionState('hello'), { wrapper });
    expect(result.current.fetchStatus).toBe('idle');
    expect(reads()).toHaveLength(0);
  });

  it('reads the state of one discussion for a signed-in user, fresh every time', async () => {
    signInUser(client, { id: 1, username: 'alice' });
    mock.onGet('/forum/posts/hello/subscription').reply(200, { state: 'MUTED' });
    const { result } = renderHook(() => useDiscussionState('hello'), { wrapper });
    await waitFor(() => expect(result.current.data?.state).toBe('MUTED'));
    expect(reads()).toHaveLength(1);
  });

  it('does not retry a 404: a discussion that is gone will not come back by asking again', async () => {
    signInUser(client, { id: 1, username: 'alice' });
    mock.onGet('/forum/posts/hello/subscription').reply(404, {});
    const { result } = renderHook(() => useDiscussionState('hello'), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(reads()).toHaveLength(1);
  });

  it('keeps the answer of one account from the next: another viewer reads its own', async () => {
    signInUser(client, { id: 1, username: 'alice' });
    mock.onGet('/forum/posts/hello/subscription').replyOnce(200, { state: 'WATCHING' });
    mock.onGet('/forum/posts/hello/subscription').replyOnce(200, { state: 'NOT_WATCHING' });
    const { result } = renderHook(() => useDiscussionState('hello'), { wrapper });
    await waitFor(() => expect(result.current.data?.state).toBe('WATCHING'));

    act(() => signInUser(client, { id: 2, username: 'bob' }));
    await waitFor(() => expect(result.current.data?.state).toBe('NOT_WATCHING'));
    expect(reads()).toHaveLength(2);
    const keys = client
      .getQueryCache()
      .findAll({ queryKey: ['/forum/posts/hello/subscription'] })
      .map((query) => query.queryKey[1]);
    expect(keys).toEqual([{ viewer: 'bob' }]);
  });
});

describe('invalidateDiscussionState', () => {
  it('reads the states on screen again, and leaves other queries alone', async () => {
    signInUser(client, { id: 1, username: 'alice' });
    mock.onGet('/forum/posts/hello/subscription').reply(200, { state: 'NOT_WATCHING' });
    const { result } = renderHook(() => useDiscussionState('hello'), { wrapper });
    await waitFor(() => expect(result.current.data?.state).toBe('NOT_WATCHING'));
    client.setQueryData(['/forum/posts/hello'], { slug: 'hello' });

    mock.onGet('/forum/posts/hello/subscription').reply(200, { state: 'WATCHING' });
    await act(async () => {
      await invalidateDiscussionState(client);
    });

    await waitFor(() => expect(result.current.data?.state).toBe('WATCHING'));
    expect(client.getQueryState(['/forum/posts/hello'])?.isInvalidated).toBe(false);
  });
});
