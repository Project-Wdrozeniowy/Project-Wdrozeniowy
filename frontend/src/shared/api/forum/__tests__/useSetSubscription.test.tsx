import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { InfiniteData } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { apiClient } from '@/shared/api/client/api';
import type { PagedResponse } from '@/shared/api/client/pagination.dto';
import {
  SUBSCRIPTION_ERROR_MESSAGE,
  SUBSCRIPTION_GONE_MESSAGE,
  subscriptionMutationKey,
} from '@/shared/api/forum/subscription.const';
import { useSetSubscription } from '@/shared/api/forum/useSetSubscription';
import type { PostDto } from '@/shared/api/generated/models/postDto.dto';
import type { PostSummaryDto } from '@/shared/api/generated/models/postSummaryDto.dto';
import { getGetPostQueryKey, getMySubscriptionsQueryKey } from '@/shared/api/generated/orbita.api';
import { toast } from '@/shared/lib/toast';
import { makePost } from '@/test/fakeAnalyticsServer';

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

const POST = { id: 5, slug: 'hello', subscribed: false, content: 'text' } as PostDto;
const listKey = [...getMySubscriptionsQueryKey(), 7, 10];
const list = (): InfiniteData<PagedResponse<PostSummaryDto>> => ({
  pages: [
    {
      content: [makePost(5, 'Hello', { slug: 'hello' }), makePost(6, 'Other')],
      page: 0,
      size: 10,
      totalElements: 2,
      totalPages: 1,
      first: true,
      last: true,
    },
  ],
  pageParams: [0],
});

beforeEach(() => {
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  client.clear();
  mock.restore();
});

describe('subscribing', () => {
  it('sends PUT, then shows the post as subscribed everywhere it is cached', async () => {
    mock.onPut('/forum/posts/hello/subscription').reply(204);
    client.setQueryData(getGetPostQueryKey('hello'), POST);
    client.setQueryData(getGetPostQueryKey('other'), { ...POST, slug: 'other', id: 6 });
    const { result } = renderHook(() => useSetSubscription('hello'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(true);
    });

    expect(mock.history.put.map((call) => call.url)).toEqual(['/forum/posts/hello/subscription']);
    expect(mock.history.put[0].headers?.['X-CSRF-TOKEN']).toBe('csrf');
    expect(client.getQueryData<PostDto>(getGetPostQueryKey('hello'))?.subscribed).toBe(true);
    expect(client.getQueryData<PostDto>(getGetPostQueryKey('other'))?.subscribed).toBe(false);
  });

  it('marks the lists old, so the new subscription is listed when they are opened', async () => {
    mock.onPut('/forum/posts/hello/subscription').reply(204);
    client.setQueryData(listKey, list());
    const { result } = renderHook(() => useSetSubscription('hello'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(true);
    });

    expect(client.getQueryState(listKey)?.isInvalidated).toBe(true);
  });

  it('does not invent a post that is not cached', async () => {
    mock.onPut('/forum/posts/hello/subscription').reply(204);
    const { result } = renderHook(() => useSetSubscription('hello'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(true);
    });

    expect(client.getQueryData(getGetPostQueryKey('hello'))).toBeUndefined();
  });
});

describe('unsubscribing', () => {
  it('sends DELETE, shows the post as not subscribed, and takes it out of every cached list', async () => {
    mock.onDelete('/forum/posts/hello/subscription').reply(204);
    client.setQueryData(getGetPostQueryKey('hello'), { ...POST, subscribed: true });
    client.setQueryData(listKey, list());
    client.setQueryData([...getMySubscriptionsQueryKey(), 7, 20], list());
    const { result } = renderHook(() => useSetSubscription('hello'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(false);
    });

    expect(mock.history.delete.map((call) => call.url)).toEqual([
      '/forum/posts/hello/subscription',
    ]);
    expect(client.getQueryData<PostDto>(getGetPostQueryKey('hello'))?.subscribed).toBe(false);
    for (const key of [listKey, [...getMySubscriptionsQueryKey(), 7, 20]]) {
      const data = client.getQueryData<InfiniteData<PagedResponse<PostSummaryDto>>>(key)!;
      expect(data.pages[0].content.map((post) => post.slug)).toEqual(['post-6']);
      expect(data.pages[0].totalElements).toBe(1);
    }
  });

  it('keeps the list as it was when the server did not accept it', async () => {
    mock.onDelete('/forum/posts/hello/subscription').reply(500, { detail: 'PSQLException' });
    client.setQueryData(getGetPostQueryKey('hello'), { ...POST, subscribed: true });
    client.setQueryData(listKey, list());
    const { result } = renderHook(() => useSetSubscription('hello'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(false).catch(() => undefined);
    });

    expect(client.getQueryData<PostDto>(getGetPostQueryKey('hello'))?.subscribed).toBe(true);
    expect(
      client.getQueryData<InfiniteData<PagedResponse<PostSummaryDto>>>(listKey)!.pages[0].content
    ).toHaveLength(2);
  });
});

describe('a failed change', () => {
  it('says so in fixed words, never the server text', async () => {
    mock.onPut('/forum/posts/hello/subscription').reply(500, { detail: 'PSQLException secret' });
    const { result } = renderHook(() => useSetSubscription('hello'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(true).catch(() => undefined);
    });

    expect(toast.error).toHaveBeenCalledWith(SUBSCRIPTION_ERROR_MESSAGE);
    expect(vi.mocked(toast.error).mock.calls.flat().join(' ')).not.toMatch(/PSQL|secret/);
  });

  it('says the post is gone on a 404, and reloads the post and the lists', async () => {
    mock.onPut('/forum/posts/hello/subscription').reply(404, { status: 404 });
    client.setQueryData(getGetPostQueryKey('hello'), POST);
    client.setQueryData(listKey, list());
    const { result } = renderHook(() => useSetSubscription('hello'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(true).catch(() => undefined);
    });

    expect(toast.error).toHaveBeenCalledWith(SUBSCRIPTION_GONE_MESSAGE);
    expect(client.getQueryState(getGetPostQueryKey('hello'))?.isInvalidated).toBe(true);
    expect(client.getQueryState(listKey)?.isInvalidated).toBe(true);
  });

  it('says nothing on a 401: the API client already ends the session and sends the user to sign in', async () => {
    mock.onPut('/forum/posts/hello/subscription').reply(401, { status: 401 });
    const { result } = renderHook(() => useSetSubscription('hello'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(true).catch(() => undefined);
    });

    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('pending changes', () => {
  it('are told apart by post, so a click on another post is not held back', async () => {
    let release!: () => void;
    mock.onPut('/forum/posts/hello/subscription').reply(
      () =>
        new Promise((resolve) => {
          release = () => resolve([204]);
        })
    );
    const { result } = renderHook(() => useSetSubscription('hello'), { wrapper });

    act(() => {
      result.current.mutate(true);
    });
    await waitFor(() =>
      expect(client.isMutating({ mutationKey: subscriptionMutationKey('hello') })).toBe(1)
    );

    expect(client.isMutating({ mutationKey: subscriptionMutationKey('other') })).toBe(0);
    await act(async () => release());
    await waitFor(() =>
      expect(client.isMutating({ mutationKey: subscriptionMutationKey('hello') })).toBe(0)
    );
  });
});
