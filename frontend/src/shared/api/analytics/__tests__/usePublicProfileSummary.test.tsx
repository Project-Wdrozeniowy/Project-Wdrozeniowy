import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { usePublicProfileSummary } from '@/shared/api/analytics/usePublicProfileSummary';
import { apiClient } from '@/shared/api/client/api';
import { useStore } from '@/store';
import { SIGNED_OUT, signInUser } from '@/test/session';

vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const summary = (username: string, period: string, posts: number) => ({
  period,
  windowStart: '2026-03-02T00:00:00Z',
  windowEnd: '2026-03-08T14:30:00Z',
  generatedAt: '2026-03-08T14:30:00Z',
  postCount: posts,
  commentCount: posts * 2,
  username,
});

let client: QueryClient;
let mock: MockAdapter;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const reads = () => mock.history.get.filter((call) => /\/summary$/.test(call.url ?? ''));

beforeEach(() => {
  client = new QueryClient();
  mock = new MockAdapter((apiClient as unknown as { client: AxiosInstance }).client);
  useStore.setState({ ...SIGNED_OUT });
});
afterEach(() => {
  client.clear();
  mock.restore();
});

describe('usePublicProfileSummary', () => {
  it('reads one profile and period from the public endpoint, and nothing when it is off', async () => {
    mock.onGet('/analytics/public/profiles/alice/summary').reply(200, summary('alice', '7d', 4));
    const off = renderHook(() => usePublicProfileSummary('alice', '7d', false), { wrapper });
    expect(off.result.current.fetchStatus).toBe('idle');
    expect(reads()).toHaveLength(0);

    const on = renderHook(() => usePublicProfileSummary('alice', '7d'), { wrapper });
    await waitFor(() => expect(on.result.current.data?.postCount).toBe(4));
    expect(reads()[0].params).toEqual({ period: '7d' });
  });

  it('does not retry a 404: private, missing and inactive profiles answer the same, once', async () => {
    mock.onGet('/analytics/public/profiles/alice/summary').reply(404, { status: 404 });
    const { result } = renderHook(() => usePublicProfileSummary('alice', '7d'), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(reads()).toHaveLength(1);
  });

  it('keeps a separate entry for every viewer: the next account never reads the last one’s answer', async () => {
    mock
      .onGet('/analytics/public/profiles/alice/summary')
      .replyOnce(200, summary('alice', '7d', 4));
    mock.onGet('/analytics/public/profiles/alice/summary').replyOnce(404, { status: 404 });
    const { result } = renderHook(() => usePublicProfileSummary('alice', '7d'), { wrapper });
    await waitFor(() => expect(result.current.data?.postCount).toBe(4));

    // Another account takes the session over: its own request is made, not the guest's data reused.
    act(() => signInUser(client, { id: 2, username: 'bob' }));
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(reads()).toHaveLength(2);
    // Only the new viewer's entry is kept: the guest's was dropped, not reused.
    const keys = client
      .getQueryCache()
      .findAll({ queryKey: ['/analytics/public/profiles/alice/summary'] })
      .map((query) => query.queryKey[2]);
    expect(keys).toEqual([{ viewer: 'bob' }]);
  });

  it('keeps the figures of the same profile on screen while another period loads, and never those of another profile', async () => {
    mock
      .onGet('/analytics/public/profiles/alice/summary', { params: { period: '7d' } })
      .reply(200, summary('alice', '7d', 4));
    mock
      .onGet('/analytics/public/profiles/alice/summary', { params: { period: '30d' } })
      .reply(() => new Promise(() => {}));
    mock.onGet('/analytics/public/profiles/bob/summary').reply(() => new Promise(() => {}));
    const { result, rerender } = renderHook(
      ({ username, period }: { username: string; period: '7d' | '30d' }) =>
        usePublicProfileSummary(username, period),
      { wrapper, initialProps: { username: 'alice', period: '7d' as const } }
    );
    await waitFor(() => expect(result.current.data?.postCount).toBe(4));

    rerender({ username: 'alice', period: '30d' as never });
    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.data?.postCount).toBe(4);

    rerender({ username: 'bob', period: '7d' });
    expect(result.current.data).toBeUndefined();
  });

  it('keeps nothing once nobody shows it, and counts every read as out of date', async () => {
    mock.onGet('/analytics/public/profiles/alice/summary').reply(200, summary('alice', '7d', 4));
    const { unmount } = renderHook(() => usePublicProfileSummary('alice', '7d'), { wrapper });
    await waitFor(() => expect(reads()).toHaveLength(1));
    unmount();
    await waitFor(() =>
      expect(
        client.getQueryCache().findAll({ queryKey: ['/analytics/public/profiles/alice/summary'] })
      ).toHaveLength(0)
    );
  });
});
