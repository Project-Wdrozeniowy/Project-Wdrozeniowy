import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import { apiClient } from '@/shared/api/client/api';
import { useStore } from '@/store';
import { fakeAnalyticsServer } from '@/test/fakeAnalyticsServer';
import { SIGNED_OUT, signInUser } from '@/test/session';
import Sidebar from '@/widgets/sidebar/Sidebar';

/** Which card the sidebar leads with: the guest's invitation or the member's own card. */

vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;

beforeEach(() => {
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  fakeAnalyticsServer(mock);
  useStore.setState({ ...SIGNED_OUT });
});
afterEach(() => mock.restore());

it('shows a guest the invitation, which promises only what members can do', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Sidebar />
    </QueryClientProvider>
  );

  expect(await screen.findByText('Join the community')).toBeVisible();
  expect(
    screen.getByText('Sign in to publish posts, comment, vote and subscribe to discussions.')
  ).toBeVisible();
  expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/register');
  expect(document.body).not.toHaveTextContent(/\bsav(e|es|ed|ing)\b|bookmark|personali[sz]/i);
});

it('shows a member their own card instead, with no invitation to sign in', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  signInUser(client, {
    id: 1,
    username: 'alice',
    displayName: 'Alice A.',
    avatarUrl: null,
    bio: null,
    role: 'USER',
    status: 'ACTIVE',
    postCount: 3,
    commentCount: 4,
    createdAt: '2026-10-01T10:00:00Z',
  });
  render(
    <QueryClientProvider client={client}>
      <Sidebar />
    </QueryClientProvider>
  );

  expect(await screen.findByText('Alice A.')).toBeVisible();
  expect(screen.queryByText('Join the community')).toBeNull();
  expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Sign up' })).toBeNull();
});
