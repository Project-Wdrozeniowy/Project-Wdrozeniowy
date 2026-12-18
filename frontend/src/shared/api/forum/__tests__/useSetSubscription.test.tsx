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
import {
  StaleAnswerError,
  isStaleAnswer,
  useSetSubscription,
} from '@/shared/api/forum/useSetSubscription';
import type { PostDto } from '@/shared/api/generated/models/postDto.dto';
import type { PostSummaryDto } from '@/shared/api/generated/models/postSummaryDto.dto';
import {
  getGetDiscussionNotificationStateQueryKey,
  getGetPostQueryKey,
  getMySubscriptionsQueryKey,
} from '@/shared/api/generated/orbita.api';
import { sessionEvents } from '@/shared/auth/sessionEvents';
import { useStore } from '@/store';
import { signInUser } from '@/test/session';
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
  // Watching and muting are for a signed-in user: an answer for nobody is dropped.
  signInUser(client, { id: 1, username: 'alice' });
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

describe('the notification state of the discussion (PWDRZ-230)', () => {
  const stateKey = [...getGetDiscussionNotificationStateQueryKey('hello'), { viewer: 'alice' }];

  it('shows WATCHING at once after a PUT and WATCHING or MUTED as the server says on the next read', async () => {
    mock.onPut('/forum/posts/hello/subscription').reply(204);
    client.setQueryData(stateKey, { state: 'MUTED' });
    const { result } = renderHook(() => useSetSubscription('hello'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(true);
    });

    expect(client.getQueryData(stateKey)).toEqual({ state: 'WATCHING' });
    // The answer has no body: what the server holds is read again, and it is what stays.
    expect(client.getQueryState(stateKey)?.isInvalidated).toBe(true);
  });

  it('shows MUTED after a DELETE, which is a mute, not a removal', async () => {
    mock.onDelete('/forum/posts/hello/subscription').reply(204);
    client.setQueryData(stateKey, { state: 'WATCHING' });
    const { result } = renderHook(() => useSetSubscription('hello'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(false);
    });

    expect(client.getQueryData(stateKey)).toEqual({ state: 'MUTED' });
  });

  it('leaves the state of another discussion alone', async () => {
    mock.onPut('/forum/posts/hello/subscription').reply(204);
    const other = [...getGetDiscussionNotificationStateQueryKey('other'), { viewer: 'alice' }];
    client.setQueryData(other, { state: 'MUTED' });
    const { result } = renderHook(() => useSetSubscription('hello'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(true);
    });

    expect(client.getQueryData(other)).toEqual({ state: 'MUTED' });
  });

  it('leaves the state as it was when the server did not accept the change', async () => {
    mock.onPut('/forum/posts/hello/subscription').reply(500, {});
    client.setQueryData(stateKey, { state: 'MUTED' });
    const { result } = renderHook(() => useSetSubscription('hello'), { wrapper });

    await act(async () => {
      await expect(result.current.mutateAsync(true)).rejects.toBeDefined();
    });

    expect(client.getQueryData(stateKey)).toEqual({ state: 'MUTED' });
    expect(client.getQueryState(stateKey)?.isInvalidated).toBe(false);
  });

  it('prints nothing when the screen words the failure itself', async () => {
    mock.onPut('/forum/posts/hello/subscription').reply(500, {});
    const { result } = renderHook(() => useSetSubscription('hello', { toastOnError: false }), {
      wrapper,
    });

    await act(async () => {
      await expect(result.current.mutateAsync(true)).rejects.toBeDefined();
    });

    expect(toast.error).not.toHaveBeenCalled();
  });

  it('drops the answer when another account took the session over meanwhile', async () => {
    mock.onPut('/forum/posts/hello/subscription').reply(() => {
      // Same session generation, a different user: the cached profile is another account's now.
      signInUser(client, { id: 2, username: 'bob' });
      return [204];
    });
    client.setQueryData(stateKey, { state: 'MUTED' });
    const { result } = renderHook(() => useSetSubscription('hello'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(true).catch(() => undefined);
    });

    expect(client.getQueryData(stateKey)).toEqual({ state: 'MUTED' });
  });

  it('keeps the answer when the account was not known yet at the press and is known when it arrives', async () => {
    client.removeQueries({ queryKey: ['/users/me'] });
    mock.onPut('/forum/posts/hello/subscription').reply(() => {
      // The profile has resolved meanwhile: the same session, an account that was unknown at the press.
      signInUser(client, { id: 1, username: 'alice' });
      return [204];
    });
    client.setQueryData(stateKey, { state: 'MUTED' });
    const { result } = renderHook(() => useSetSubscription('hello'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(true);
    });

    expect(client.getQueryData(stateKey)).toEqual({ state: 'WATCHING' });
  });

  it('says the answer was dropped, instead of resolving as a success, when another account took over', async () => {
    mock.onPut('/forum/posts/hello/subscription').reply(() => {
      // The answer is in, but the cached profile is another account's now.
      signInUser(client, { id: 2, username: 'bob' });
      return [204];
    });
    client.setQueryData(stateKey, { state: 'MUTED' });
    client.setQueryData(getGetPostQueryKey('hello'), POST);
    const { result } = renderHook(() => useSetSubscription('hello'), { wrapper });

    await act(async () => {
      await expect(result.current.mutateAsync(true)).rejects.toBeInstanceOf(StaleAnswerError);
    });

    expect(client.getQueryData(stateKey)).toEqual({ state: 'MUTED' });
    expect(client.getQueryData<PostDto>(getGetPostQueryKey('hello'))?.subscribed).toBe(false);
    // Not a failure of the change either: the next account is not told "we could not update".
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('says it too when nobody is signed in any more when the answer arrives', async () => {
    mock.onPut('/forum/posts/hello/subscription').reply(() => {
      useStore.setState({ isAuthenticated: false });
      return [204];
    });
    const { result } = renderHook(() => useSetSubscription('hello'), { wrapper });

    await act(async () => {
      await expect(result.current.mutateAsync(true)).rejects.toBeInstanceOf(StaleAnswerError);
    });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('says nothing for a request that the end of the session cancelled', async () => {
    mock.onPut('/forum/posts/hello/subscription').reply(() => {
      sessionEvents.advance();
      return [204];
    });
    const { result } = renderHook(() => useSetSubscription('hello'), { wrapper });

    let failure: unknown;
    await act(async () => {
      failure = await result.current.mutateAsync(true).catch((error: unknown) => error);
    });

    expect(isStaleAnswer(failure)).toBe(true);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('still words a real failure', async () => {
    expect(isStaleAnswer(new Error('boom'))).toBe(false);
    expect(isStaleAnswer({ isAxiosError: true, response: { status: 500 } })).toBe(false);
  });

  it('drops the answer for a session that ended meanwhile: the next account never gets it', async () => {
    mock.onPut('/forum/posts/hello/subscription').reply(() => {
      sessionEvents.advance();
      return [204];
    });
    client.setQueryData(stateKey, { state: 'MUTED' });
    client.setQueryData(getGetPostQueryKey('hello'), POST);
    const { result } = renderHook(() => useSetSubscription('hello'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(true).catch(() => undefined);
    });

    expect(client.getQueryData(stateKey)).toEqual({ state: 'MUTED' });
    expect(client.getQueryData<PostDto>(getGetPostQueryKey('hello'))?.subscribed).toBe(false);
  });
});
