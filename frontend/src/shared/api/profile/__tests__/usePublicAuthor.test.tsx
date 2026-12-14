import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { apiClient } from '@/shared/api/client/api';
import { usePublicAuthor } from '@/shared/api/profile/usePublicAuthor';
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
});
afterEach(() => {
  client.clear();
  mock.restore();
});

describe('usePublicAuthor (GET /users/{username})', () => {
  it('asks for the profile of that username, without a session', async () => {
    mock.onGet('/users/alice').reply(200, { id: 1, username: 'alice' });
    const { result } = renderHook(() => usePublicAuthor('alice'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(mock.history.get.map((call) => call.url)).toEqual(['/users/alice']);
  });

  it('encodes a username that is not a plain path segment', async () => {
    mock.onGet('/users/a%20b').reply(200, { id: 1, username: 'a b' });
    const { result } = renderHook(() => usePublicAuthor('a b'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(mock.history.get[0].url).toBe('/users/a%20b');
  });

  it('asks for nothing without a username', async () => {
    renderHook(() => usePublicAuthor(''), { wrapper });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(mock.history.get).toHaveLength(0);
  });

  it('keeps one profile per username and does not mix them', async () => {
    mock.onGet('/users/alice').reply(200, { id: 1, username: 'alice' });
    mock.onGet('/users/bob').reply(200, { id: 2, username: 'bob' });
    const first = renderHook(() => usePublicAuthor('alice'), { wrapper });
    const second = renderHook(() => usePublicAuthor('bob'), { wrapper });
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    await waitFor(() => expect(second.result.current.isSuccess).toBe(true));

    expect(first.result.current.data?.username).toBe('alice');
    expect(second.result.current.data?.username).toBe('bob');
  });

  it('reads the profile again when the page is opened again: a reload must not show old data', async () => {
    mock.onGet('/users/alice').reply(200, { id: 1, username: 'alice', bio: 'one' });
    const first = renderHook(() => usePublicAuthor('alice'), { wrapper });
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    first.unmount();
    mock.onGet('/users/alice').reply(200, { id: 1, username: 'alice', bio: 'two' });

    const second = renderHook(() => usePublicAuthor('alice'), { wrapper });

    await waitFor(() => expect(second.result.current.data?.bio).toBe('two'));
    expect(mock.history.get).toHaveLength(2);
  });

  it('does not retry a missing user and does not toast the server text', async () => {
    mock.onGet('/users/ghost').reply(404, { detail: 'User not found' });
    const { result } = renderHook(() => usePublicAuthor('ghost'), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(mock.history.get).toHaveLength(1);
    expect(toast.error).not.toHaveBeenCalled();
  });
});
