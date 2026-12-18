import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import SubscriptionsPage from '@/pages/subscriptions/ui/SubscriptionsPage';
import { apiClient } from '@/shared/api/client/api';
import type { MyProfileDto } from '@/shared/api/generated/models/myProfileDto.dto';
import { useStore } from '@/store';
import { makePost } from '@/test/fakeAnalyticsServer';

/**
 * SubscriptionsPage -> hooks -> generated operations -> the real ApiClient (axios, CSRF,
 * interceptors). Only the network is faked, and answers as the API documents
 * (`GET /users/me/subscriptions?page&size`, `DELETE /forum/posts/{slug}/subscription`).
 */

vi.mock('react-router', async () =>
  (await import('@/test/routerMock')).routerMock({ useNavigate: () => vi.fn() })
);
vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;

const PROFILE: MyProfileDto = {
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

const page = (ids: number[], number: number, total: number) => ({
  content: ids.map((id) => makePost(id, `Followed ${id}`)),
  page: number,
  size: 20,
  totalElements: total,
  totalPages: Math.ceil(total / 20),
  first: number === 0,
  last: (number + 1) * 20 >= total,
});
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);
const requests = () => mock.history.get.filter((call) => call.url === '/users/me/subscriptions');

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SubscriptionsPage />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  mock.onGet('/users/me').reply(200, PROFILE);
  useStore.setState({ isAuthenticated: true, isInitialized: true });
});
afterEach(() => mock.restore());

describe('the page of all watched discussions (PWDRZ-188, PWDRZ-230)', () => {
  it('has the page heading, a way back to the profile section, and the list', async () => {
    mock.onGet('/users/me/subscriptions').reply(200, page([1, 2], 0, 2));
    renderPage();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Discussions you’re watching' })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to your profile' })).toHaveAttribute(
      'href',
      '/profile?tab=subscriptions'
    );
    const region = await screen.findByRole('region', { name: 'All watched discussions' });
    expect(await within(region).findByRole('link', { name: 'Followed 1' })).toHaveAttribute(
      'href',
      '/forum/post-1'
    );
    expect(within(region).queryByRole('link', { name: 'View all watched discussions' })).toBeNull();
  });

  it('asks for 20 at a time, and loads the next page on request without repeating a post', async () => {
    mock
      .onGet('/users/me/subscriptions', { params: { page: 0, size: 20 } })
      .reply(200, page(range(1, 20), 0, 25));
    mock
      .onGet('/users/me/subscriptions', { params: { page: 1, size: 20 } })
      .reply(200, page(range(20, 24), 1, 25));
    renderPage();
    const region = await screen.findByRole('region', { name: 'All watched discussions' });
    await within(region).findByRole('link', { name: 'Followed 1' });

    await userEvent.setup().click(within(region).getByRole('button', { name: 'Load more' }));

    await within(region).findByRole('link', { name: 'Followed 24' });
    expect(within(region).getAllByRole('link', { name: 'Followed 20' })).toHaveLength(1);
    expect(requests().map((call) => call.params)).toEqual([
      { page: 0, size: 20 },
      { page: 1, size: 20 },
    ]);
    expect(within(region).queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  it('shows the list of this account only: nothing is asked for before the account is known', async () => {
    mock.onGet('/users/me').reply(() => new Promise(() => {}));
    renderPage();

    expect(
      await screen.findByRole('status', { name: 'Loading the discussions you’re watching' })
    ).toBeVisible();
    expect(requests()).toHaveLength(0);
  });

  it('takes a discussion out when it is muted, and offers Undo', async () => {
    let ids = [1, 2];
    mock.onGet('/users/me/subscriptions').reply(() => [200, page(ids, 0, ids.length)]);
    mock.onDelete('/forum/posts/post-2/subscription').reply(() => {
      ids = [1];
      return [204];
    });
    renderPage();
    const region = await screen.findByRole('region', { name: 'All watched discussions' });
    await within(region).findByRole('link', { name: 'Followed 2' });

    await userEvent
      .setup()
      .click(within(region).getByRole('button', { name: 'Mute notifications for Followed 2' }));

    await waitFor(() =>
      expect(within(region).queryByRole('link', { name: 'Followed 2' })).toBeNull()
    );
    expect(within(region).getByText('Muted Followed 2.')).toBeVisible();
    expect(within(region).getByRole('button', { name: 'Undo' })).toBeVisible();
    expect(mock.history.delete).toHaveLength(1);
  });

  it('says there is nothing yet, and a failure in fixed words with a retry', async () => {
    mock.onGet('/users/me/subscriptions').replyOnce(500, { detail: 'PSQLException' });
    renderPage();

    expect(
      await screen.findByText(
        'We could not load the discussions you’re watching. Please try again.'
      )
    ).toBeVisible();
    expect(screen.queryByText(/PSQLException/)).toBeNull();
    mock.onGet('/users/me/subscriptions').reply(200, page([], 0, 0));
    await userEvent.setup().click(screen.getByRole('button', { name: /try again|retry/i }));
    expect(
      await screen.findByText(
        'You are not watching any discussions yet. Comment, reply or upvote to start watching.'
      )
    ).toBeVisible();
  });

  it('says so, with a retry, when the account cannot be loaded, instead of a skeleton that never ends', async () => {
    // The first matching handler wins: drop the one of the other tests.
    mock.resetHandlers();
    mock.onGet('/users/me').replyOnce(500, { detail: 'PSQLException secret-host' });
    mock.onGet('/users/me').reply(200, PROFILE);
    mock.onGet('/users/me/subscriptions').reply(200, page([1], 0, 1));
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load/i);
    expect(screen.queryByText(/PSQLException|secret-host/)).toBeNull();
    expect(
      screen.queryByRole('status', { name: 'Loading the discussions you’re watching' })
    ).toBeNull();
    expect(requests()).toHaveLength(0);

    await userEvent.setup().click(screen.getByRole('button', { name: /try again|retry/i }));
    expect(await screen.findByRole('link', { name: 'Followed 1' })).toBeInTheDocument();
  });

  it('keeps the error on screen, saying it retries, while the account is asked for again', async () => {
    mock.resetHandlers();
    mock.onGet('/users/me').replyOnce(500, {});
    mock.onGet('/users/me').reply(() => new Promise(() => {}));
    renderPage();
    await screen.findByRole('alert');

    await userEvent.setup().click(screen.getByRole('button', { name: /try again|retry/i }));

    expect(await screen.findByRole('button', { name: /trying again/i })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(
      screen.queryByRole('status', { name: 'Loading the discussions you’re watching' })
    ).toBeNull();
  });
});
