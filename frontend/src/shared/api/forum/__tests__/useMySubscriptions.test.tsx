import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { apiClient } from '@/shared/api/client/api';
import { useMySubscriptions } from '@/shared/api/forum/useMySubscriptions';
import { makePost } from '@/test/fakeAnalyticsServer';

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;
let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const body = (ids: number[], page: number, last: boolean) => ({
  content: ids.map((id) => makePost(id, `Post ${id}`)),
  page,
  size: 2,
  totalElements: 3,
  totalPages: 2,
  first: page === 0,
  last,
});

beforeEach(() => {
  mock = new MockAdapter(axiosInstance);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  client.clear();
  mock.restore();
});

describe('useMySubscriptions (GET /users/me/subscriptions)', () => {
  it('asks for the first page with the size it is given', async () => {
    mock.onGet('/users/me/subscriptions').reply(200, body([1, 2], 0, true));
    const { result } = renderHook(() => useMySubscriptions(7, 10), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(mock.history.get.map((call) => call.params)).toEqual([{ page: 0, size: 10 }]);
  });

  it('continues with the next page until the last one', async () => {
    mock
      .onGet('/users/me/subscriptions', { params: { page: 0, size: 2 } })
      .reply(200, body([1, 2], 0, false));
    mock
      .onGet('/users/me/subscriptions', { params: { page: 1, size: 2 } })
      .reply(200, body([3], 1, true));
    const { result } = renderHook(() => useMySubscriptions(7, 2), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.hasNextPage).toBe(true);

    await result.current.fetchNextPage();
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));

    expect(result.current.hasNextPage).toBe(false);
  });

  it('asks nothing until the account is known', async () => {
    renderHook(() => useMySubscriptions(null, 10), { wrapper });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(mock.history.get).toHaveLength(0);
  });

  it('keeps one list per account and per size: another account never reads this one back', async () => {
    mock.onGet('/users/me/subscriptions').reply(200, body([1], 0, true));
    const first = renderHook(() => useMySubscriptions(7, 10), { wrapper });
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    mock.onGet('/users/me/subscriptions').reply(200, body([9], 0, true));

    const other = renderHook(() => useMySubscriptions(8, 10), { wrapper });
    await waitFor(() => expect(other.result.current.isSuccess).toBe(true));

    expect(other.result.current.data?.pages[0].content[0].slug).toBe('post-9');
    expect(first.result.current.data?.pages[0].content[0].slug).toBe('post-1');
    // The same account with another page size is another list: the profile section (10) and the
    // page of all (20) never show each other's pages.
    mock.onGet('/users/me/subscriptions').reply(200, body([5], 0, true));
    const sizes = renderHook(() => useMySubscriptions(7, 20), { wrapper });
    await waitFor(() => expect(sizes.result.current.isSuccess).toBe(true));
    expect(sizes.result.current.data?.pages[0].content[0].slug).toBe('post-5');
    expect(first.result.current.data?.pages[0].content[0].slug).toBe('post-1');
    expect(mock.history.get).toHaveLength(3);
  });

  it('reads the list again when it is opened: a post can stop being available at any time', async () => {
    mock.onGet('/users/me/subscriptions').reply(200, body([1], 0, true));
    const first = renderHook(() => useMySubscriptions(7, 10), { wrapper });
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    first.unmount();

    const second = renderHook(() => useMySubscriptions(7, 10), { wrapper });
    await waitFor(() => expect(mock.history.get).toHaveLength(2));
    await waitFor(() => expect(second.result.current.isFetching).toBe(false));
  });
});
