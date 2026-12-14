import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { apiClient } from '@/shared/api/client/api';
import { useDashboardCategories } from '@/shared/api/analytics/useDashboardCategories';
import { usePublicActivity } from '@/shared/api/analytics/usePublicActivity';
import { usePublicActivityComparison } from '@/shared/api/analytics/usePublicActivityComparison';
import { toast } from '@/shared/lib/toast';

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

beforeEach(() => {
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mock.onGet('/analytics/public/activity').reply(200, { days: [] });
  mock.onGet('/analytics/public/comparison').reply(200, {});
});
afterEach(() => {
  client.clear();
  mock.restore();
});

describe.each([
  [
    'activity',
    '/analytics/public/activity',
    (scope?: object, enabled?: boolean) => usePublicActivity('7d', scope, enabled),
  ],
  [
    'comparison',
    '/analytics/public/comparison',
    (scope?: object, enabled?: boolean) => usePublicActivityComparison('7d', scope, enabled),
  ],
])('the %s of the public analytics, with a category selection', (_name, url, useIt) => {
  const paramsOf = () =>
    mock.history.get.filter((call) => call.url === url).map((call) => call.params);

  it('asks for the whole platform when no selection is given: just the window', async () => {
    const { result } = renderHook(() => useIt(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(paramsOf()).toEqual([{ period: '7d' }]);
  });

  it('asks for one category by its id', async () => {
    const { result } = renderHook(() => useIt({ categoryId: 4 }), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(paramsOf()).toEqual([{ period: '7d', categoryId: 4 }]);
  });

  it('asks for the posts without a category', async () => {
    const { result } = renderHook(() => useIt({ uncategorized: true }), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(paramsOf()).toEqual([{ period: '7d', uncategorized: true }]);
  });

  it('keeps one answer for each selection, so another selection never shows the figures of this one', async () => {
    mock.onGet(url).reply((config) => [200, { selection: JSON.stringify(config.params) }]);
    const all = renderHook(() => useIt(), { wrapper });
    const one = renderHook(() => useIt({ categoryId: 4 }), { wrapper });
    const none = renderHook(() => useIt({ uncategorized: true }), { wrapper });
    await waitFor(() => expect(all.result.current.isSuccess).toBe(true));
    await waitFor(() => expect(one.result.current.isSuccess).toBe(true));
    await waitFor(() => expect(none.result.current.isSuccess).toBe(true));

    expect(paramsOf()).toHaveLength(3);
    expect(new Set(paramsOf().map((entry) => JSON.stringify(entry))).size).toBe(3);
  });

  it('asks nothing while it is told to wait, and asks as soon as it may', async () => {
    const { result, rerender } = renderHook(({ enabled }) => useIt({ categoryId: 4 }, enabled), {
      wrapper,
      initialProps: { enabled: false },
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(paramsOf()).toHaveLength(0);
    expect(result.current.isPending).toBe(true);

    rerender({ enabled: true });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(paramsOf()).toEqual([{ period: '7d', categoryId: 4 }]);
  });

  it('does not print the server text as a toast', async () => {
    mock.reset();
    mock.onGet(url).reply(500, { detail: 'PSQLException secret-host' });
    const { result } = renderHook(() => useIt({ categoryId: 4 }), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('useDashboardCategories (GET /forum/categories)', () => {
  it('reads the categories the selector offers, without a session, once', async () => {
    mock.onGet('/forum/categories').reply(200, [{ id: 1, name: 'Gaming' }]);
    const first = renderHook(() => useDashboardCategories(), { wrapper });
    const second = renderHook(() => useDashboardCategories(), { wrapper });
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    await waitFor(() => expect(second.result.current.isSuccess).toBe(true));

    expect(mock.history.get.filter((call) => call.url === '/forum/categories')).toHaveLength(1);
  });

  it('does not retry a failure and does not print the server text', async () => {
    mock.onGet('/forum/categories').reply(500, { detail: 'PSQLException' });
    const { result } = renderHook(() => useDashboardCategories(), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(mock.history.get.filter((call) => call.url === '/forum/categories')).toHaveLength(1);
    expect(toast.error).not.toHaveBeenCalled();
  });
});
