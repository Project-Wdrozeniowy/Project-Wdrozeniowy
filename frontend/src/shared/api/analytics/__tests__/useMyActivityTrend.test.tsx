import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { apiClient } from '@/shared/api/client/api';
import { useMyActivityTrend } from '@/shared/api/analytics/useMyActivityTrend';
import { toast } from '@/shared/lib/toast';
import { useStore } from '@/store';

vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const trend = {
  period: '7d',
  windowStart: '2026-11-20T00:00:00Z',
  windowEnd: '2026-11-27T00:00:00Z',
  generatedAt: '2026-11-26T14:30:00.000Z',
  collectedFrom: '2026-11-23T10:15:00.000Z',
  postsInWindow: 0,
  commentsInWindow: 0,
  days: [],
};

let client: QueryClient;
let mock: MockAdapter;
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mock = new MockAdapter((apiClient as unknown as { client: AxiosInstance }).client);
  useStore.setState({ isAuthenticated: true });
});
afterEach(() => {
  client.clear();
  mock.restore();
  useStore.setState({ isAuthenticated: false });
});

describe('useMyActivityTrend (PWDRZ-209 contract)', () => {
  it('asks the API for the chosen window, once per window', async () => {
    mock.onGet('/analytics/me/activity').reply(200, trend);
    const { result, rerender } = renderHook(({ period }) => useMyActivityTrend(period), {
      wrapper,
      initialProps: { period: '7d' as '7d' | '30d' },
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    rerender({ period: '30d' });
    await waitFor(() => expect(mock.history.get).toHaveLength(2));

    expect(mock.history.get.map((call) => call.params)).toEqual([
      { period: '7d' },
      { period: '30d' },
    ]);
  });

  it('keeps each window in its own cache entry, so going back to a window needs no request', async () => {
    mock.onGet('/analytics/me/activity').reply(200, trend);
    const { result, rerender } = renderHook(({ period }) => useMyActivityTrend(period), {
      wrapper,
      initialProps: { period: '7d' as '7d' | '30d' },
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    rerender({ period: '30d' });
    await waitFor(() => expect(mock.history.get).toHaveLength(2));
    rerender({ period: '7d' });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mock.history.get).toHaveLength(2);
  });

  it('requests nothing for a guest: the series is private to its owner', async () => {
    useStore.setState({ isAuthenticated: false });
    renderHook(() => useMyActivityTrend('7d'), { wrapper });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(mock.history.get).toHaveLength(0);
  });

  it('does not print the server text as a toast: the card words its own failure', async () => {
    mock.onGet('/analytics/me/activity').reply(500, { detail: 'PSQLException' });
    const { result } = renderHook(() => useMyActivityTrend('7d'), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(toast.error).not.toHaveBeenCalled();
  });
});
