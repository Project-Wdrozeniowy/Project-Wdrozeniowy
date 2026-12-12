import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { apiClient } from '@/shared/api/client/api';
import { useComments } from '@/shared/api/forum/useComments';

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
