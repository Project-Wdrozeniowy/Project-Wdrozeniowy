import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { apiClient } from '@/shared/api/client/api';
import { getGetPublicProfileAnalyticsQueryKey } from '@/shared/api/generated/orbita.api';
import type { MyProfileDto } from '@/shared/api/generated/models/myProfileDto.dto';
import {
  analyticsVisibilityQueryKey,
  useAnalyticsVisibility,
  useSetAnalyticsVisibility,
} from '@/shared/api/profile/useAnalyticsVisibility';
import { currentUserQueryKey } from '@/shared/api/profile/currentUser';
import { sessionEvents } from '@/shared/auth/sessionEvents';
import { useStore } from '@/store';

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;

const ALICE: MyProfileDto = {
  id: 1,
  username: 'alice',
  email: 'alice@example.com',
  displayName: 'Alice',
  avatarUrl: null,
  bio: null,
  role: 'USER',
  status: 'ACTIVE',
  postCount: 0,
  commentCount: 0,
  createdAt: '2026-10-01T10:00:00.000Z',
};
const SUMMARY = {
  period: '7d',
  windowStart: '2026-12-05T00:00:00Z',
  windowEnd: '2026-12-11T10:00:00Z',
  generatedAt: '2026-12-11T10:00:00Z',
  postCount: 2,
  commentCount: 3,
};
const summaryKey = getGetPublicProfileAnalyticsQueryKey('alice', { period: '7d' });

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(currentUserQueryKey, ALICE);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

beforeEach(() => {
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  useStore.setState({ isAuthenticated: true, isInitialized: true, sessionStatus: 'authenticated' });
});

afterEach(() => {
  mock.restore();
});

describe('useAnalyticsVisibility', () => {
  it('reads the saved preference from the server', async () => {
    mock.onGet('/users/me/analytics-visibility').reply(200, { enabled: true });
    const { wrapper } = setup();
    const { result } = renderHook(() => useAnalyticsVisibility(), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual({ enabled: true }));
  });

  it('asks for nothing while nobody is signed in', async () => {
    useStore.setState({ isAuthenticated: false, sessionStatus: 'guest' });
    const { wrapper } = setup();
    renderHook(() => useAnalyticsVisibility(), { wrapper });
    await act(async () => {});
    expect(mock.history.get.filter((r) => r.url?.includes('analytics-visibility'))).toHaveLength(0);
  });

  it('drops the cached public summary when the server says it is private', async () => {
    mock.onGet('/users/me/analytics-visibility').reply(200, { enabled: false });
    const { client, wrapper } = setup();
    client.setQueryData(summaryKey, SUMMARY);
    renderHook(() => useAnalyticsVisibility(), { wrapper });
    await waitFor(() => expect(client.getQueryData(summaryKey)).toBeUndefined());
  });

  it('keeps the cached public summary while the server says it is public', async () => {
    mock.onGet('/users/me/analytics-visibility').reply(200, { enabled: true });
    const { client, wrapper } = setup();
    client.setQueryData(summaryKey, SUMMARY);
    const { result } = renderHook(() => useAnalyticsVisibility(), { wrapper });
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(client.getQueryData(summaryKey)).toEqual(SUMMARY);
  });
});

describe('useSetAnalyticsVisibility', () => {
  it('sends the boolean with the CSRF token and stores the server answer', async () => {
    mock.onPut('/users/me/analytics-visibility').reply(200, { enabled: true });
    const { client, wrapper } = setup();
    client.setQueryData(analyticsVisibilityQueryKey, { enabled: false });
    const { result } = renderHook(() => useSetAnalyticsVisibility(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ data: { enabled: true } });
    });
    const put = mock.history.put[0];
    expect(JSON.parse(put.data)).toEqual({ enabled: true });
    expect(put.headers?.['X-CSRF-TOKEN']).toBe('csrf');
    expect(client.getQueryData(analyticsVisibilityQueryKey)).toEqual({ enabled: true });
  });

  it('removes the cached public summary as soon as the opt-out is observed', async () => {
    mock.onPut('/users/me/analytics-visibility').reply(200, { enabled: false });
    const { client, wrapper } = setup();
    client.setQueryData(analyticsVisibilityQueryKey, { enabled: true });
    client.setQueryData(summaryKey, SUMMARY);
    client.setQueryData(getGetPublicProfileAnalyticsQueryKey('alice', { period: '30d' }), SUMMARY);
    const { result } = renderHook(() => useSetAnalyticsVisibility(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ data: { enabled: false } });
    });
    expect(client.getQueryData(summaryKey)).toBeUndefined();
    expect(
      client.getQueryData(getGetPublicProfileAnalyticsQueryKey('alice', { period: '30d' }))
    ).toBe(undefined);
    expect(client.getQueryData(analyticsVisibilityQueryKey)).toEqual({ enabled: false });
  });

  it('marks the cached public summary stale after opting in, so it is read again', async () => {
    mock.onPut('/users/me/analytics-visibility').reply(200, { enabled: true });
    const { client, wrapper } = setup();
    client.setQueryData(summaryKey, SUMMARY);
    const { result } = renderHook(() => useSetAnalyticsVisibility(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ data: { enabled: true } });
    });
    expect(client.getQueryState(summaryKey)?.isInvalidated).toBe(true);
  });

  it('keeps the previous state and the summary when the save fails', async () => {
    mock.onPut('/users/me/analytics-visibility').reply(500);
    const { client, wrapper } = setup();
    client.setQueryData(analyticsVisibilityQueryKey, { enabled: true });
    client.setQueryData(summaryKey, SUMMARY);
    const { result } = renderHook(() => useSetAnalyticsVisibility(), { wrapper });
    await act(async () => {
      await expect(result.current.mutateAsync({ data: { enabled: false } })).rejects.toBeDefined();
    });
    expect(client.getQueryData(analyticsVisibilityQueryKey)).toEqual({ enabled: true });
    expect(client.getQueryData(summaryKey)).toEqual(SUMMARY);
  });

  it("does not write the old account's answer into the next account's cache", async () => {
    mock.onPut('/users/me/analytics-visibility').reply(200, { enabled: true });
    const { client, wrapper } = setup();
    client.setQueryData(analyticsVisibilityQueryKey, { enabled: false });
    const { result } = renderHook(() => useSetAnalyticsVisibility(), { wrapper });
    let saving!: Promise<unknown>;
    act(() => {
      saving = result.current.mutateAsync({ data: { enabled: true } });
    });
    // The request has left (so the save began under the first account) ...
    await waitFor(() => expect(mock.history.put).toHaveLength(1));
    // ... and another account takes over before its answer is handled.
    act(() => {
      sessionEvents.advance();
      client.clear();
      client.setQueryData(currentUserQueryKey, { ...ALICE, id: 2, username: 'bob' });
      client.setQueryData(analyticsVisibilityQueryKey, { enabled: false });
    });
    await act(async () => {
      await saving;
    });
    expect(client.getQueryData(analyticsVisibilityQueryKey)).toEqual({ enabled: false });
  });
});
