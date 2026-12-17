import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { useSetPublicationStatus } from '@/shared/api/forum/usePublicationStatus';
import { AUTHOR_POSTS_QUERY_KEY } from '@/shared/api/forum/authorPosts.const';
import { orvalTransport } from '@/shared/api/client/orvalTransport';
import {
  getGetMyPostsQueryKey,
  getGetPostQueryKey,
  getGetPublicActivityQueryKey,
  getGetPublicProfileAnalyticsQueryKey,
  getGetRecommendedPostsQueryKey,
  getGetTrendingPostsQueryKey,
  getListCategoriesQueryKey,
  getListPostsQueryKey,
  getListTagsQueryKey,
  getMySubscriptionsQueryKey,
  getPublicProfileQueryKey,
  getSearchQueryKey,
  getGetPlatformSummaryQueryKey,
  getGetActivityTrendQueryKey,
} from '@/shared/api/generated/orbita.api';
import { currentUserQueryKey } from '@/shared/api/profile/currentUser';
import { sessionEvents } from '@/shared/auth/sessionEvents';
import { toast } from '@/shared/lib/toast';
import { useStore } from '@/store';
import { signInUser } from '@/test/session';

vi.mock('@/shared/api/client/orvalTransport', () => ({ orvalTransport: vi.fn() }));
vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const post = {
  id: 5,
  slug: 'hello',
  title: 'Hello',
  content: 'Body',
  author: { id: 1, username: 'alice' },
  status: 'PUBLISHED',
  voteScore: 7,
  viewCount: 9,
  commentCount: 2,
  updatedAt: '2026-12-01T10:00:00Z',
  lastActivityAt: '2026-12-01T10:00:00Z',
};
const saved = {
  ...post,
  status: 'DRAFT',
  // Engagement in the answer may be older than the page's: only the status is taken from it.
  voteScore: 1,
  viewCount: 1,
  commentCount: 0,
  updatedAt: '2026-12-02T10:00:00Z',
  lastActivityAt: '2026-12-02T10:00:00Z',
};

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const detail = getGetPostQueryKey('hello');
const mine = getGetMyPostsQueryKey({ period: '7d' });

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  signInUser(client, { id: 1, username: 'alice' });
  vi.mocked(orvalTransport).mockResolvedValue(saved);
});
afterEach(() => {
  client.clear();
  vi.clearAllMocks();
});

const change = async (status: 'DRAFT' | 'PUBLISHED' = 'DRAFT') => {
  const { result } = renderHook(() => useSetPublicationStatus(), { wrapper });
  await act(async () => {
    await result.current.mutateAsync({ slug: 'hello', data: { status } });
  });
  return result;
};

describe('useSetPublicationStatus', () => {
  it('sends only the status of that post, through the shared transport', async () => {
    await change('DRAFT');
    const call = vi.mocked(orvalTransport).mock.calls[0];
    expect(call[0]).toMatchObject({
      url: '/forum/posts/hello',
      method: 'PATCH',
      data: { status: 'DRAFT' },
    });
    expect(call[1]).toMatchObject({ skipErrorToast: true });
  });

  it('writes the server’s status into the post on screen and keeps its newer engagement', async () => {
    client.setQueryData(detail, post);
    await change();
    expect(client.getQueryData(detail)).toMatchObject({
      status: 'DRAFT',
      updatedAt: saved.updatedAt,
      lastActivityAt: saved.lastActivityAt,
      title: 'Hello',
      content: 'Body',
      voteScore: 7,
      viewCount: 9,
      commentCount: 2,
    });
  });

  it('does not create a detail that was not cached', async () => {
    await change();
    expect(client.getQueryData(detail)).toBeUndefined();
  });

  it('changes the status of that post in the own list and leaves the other rows alone', async () => {
    client.setQueryData(mine, {
      posts: {
        content: [
          { id: 5, slug: 'hello', status: 'PUBLISHED' },
          { id: 6, slug: 'other', status: 'PUBLISHED' },
        ],
      },
    });
    await change();
    expect(client.getQueryData(mine)).toMatchObject({
      posts: {
        content: [
          { slug: 'hello', status: 'DRAFT' },
          { slug: 'other', status: 'PUBLISHED' },
        ],
      },
    });
  });

  it('marks every list, count and statistic that depends on what is public as out of date', async () => {
    const keys = {
      feed: getListPostsQueryKey({ page: 0 }),
      author: [...AUTHOR_POSTS_QUERY_KEY, 'alice'],
      search: getSearchQueryKey({ q: 'x' }),
      tags: getListTagsQueryKey(),
      categories: getListCategoriesQueryKey(),
      trending: getGetTrendingPostsQueryKey({ period: '7d' }),
      recommended: getGetRecommendedPostsQueryKey({ limit: 10 }),
      publicActivity: getGetPublicActivityQueryKey({ period: '7d' }),
      platform: getGetPlatformSummaryQueryKey(),
      trend: getGetActivityTrendQueryKey({ metric: 'posts', period: '7d' } as never),
      publicSummary: getGetPublicProfileAnalyticsQueryKey('alice', { period: '7d' }),
      publicProfile: getPublicProfileQueryKey('alice'),
      me: currentUserQueryKey,
      subscriptions: getMySubscriptionsQueryKey({ page: 0 }),
      mine,
    };
    for (const key of Object.values(keys)) client.setQueryData(key, { stale: false });
    await change();
    for (const [name, key] of Object.entries(keys)) {
      expect(client.getQueryState(key)?.isInvalidated, name).toBe(true);
    }
  });

  it('changes nothing in the cache, and prints nothing, when the server refuses', async () => {
    client.setQueryData(detail, post);
    client.setQueryData(mine, {
      posts: { content: [{ id: 5, slug: 'hello', status: 'PUBLISHED' }] },
    });
    vi.mocked(orvalTransport).mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 403 },
    });
    const { result } = renderHook(() => useSetPublicationStatus(), { wrapper });
    await act(async () => {
      await expect(
        result.current.mutateAsync({ slug: 'hello', data: { status: 'DRAFT' } })
      ).rejects.toBeDefined();
    });
    expect(client.getQueryData(detail)).toMatchObject({ status: 'PUBLISHED' });
    expect(client.getQueryData(mine)).toMatchObject({
      posts: { content: [{ status: 'PUBLISHED' }] },
    });
    expect(client.getQueryState(detail)?.isInvalidated).toBe(false);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('drops the answer when the session changed meanwhile: the next account never gets it', async () => {
    client.setQueryData(detail, post);
    const cancel = vi.spyOn(client, 'cancelQueries').mockImplementationOnce(async () => {
      sessionEvents.advance();
    });
    await change();
    expect(client.getQueryData(detail)).toMatchObject({ status: 'PUBLISHED' });
    cancel.mockRestore();
  });

  it('does not touch the reads of the next account when the answer is for one that is gone', async () => {
    client.setQueryData(detail, post);
    const cancel = vi.spyOn(client, 'cancelQueries');
    vi.mocked(orvalTransport).mockImplementationOnce(async () => {
      // The session ended while the change was on its way.
      sessionEvents.advance();
      return saved;
    });
    await change();
    // Not even a cancel: whoever is signed in now may be reading this very post.
    expect(cancel).not.toHaveBeenCalled();
    expect(client.getQueryData(detail)).toMatchObject({ status: 'PUBLISHED' });
    cancel.mockRestore();
  });

  it('drops the answer when nobody is signed in any more', async () => {
    client.setQueryData(detail, post);
    vi.mocked(orvalTransport).mockImplementationOnce(async () => {
      useStore.setState({ isAuthenticated: false });
      return saved;
    });
    await change();
    expect(client.getQueryData(detail)).toMatchObject({ status: 'PUBLISHED' });
  });
});
