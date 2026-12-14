import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import { apiClient } from '@/shared/api/client/api';
import { useMySubscriptions } from '@/shared/api/forum/useMySubscriptions';
import { useStore } from '@/store';
import { makePost } from '@/test/fakeAnalyticsServer';
import SubscriptionList from '@/widgets/post-feed/ui/SubscriptionList';

vi.mock('react-router', async () =>
  (await import('@/test/routerMock')).routerMock({ useNavigate: () => vi.fn() })
);
vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;
let client: QueryClient;

function pageOf(ids: number[], page: number, total: number, last: boolean, size = 2) {
  return {
    content: ids.map((id) => makePost(id, `Post ${id}`)),
    page,
    size,
    totalElements: total,
    totalPages: Math.ceil(total / size),
    first: page === 0,
    last,
  };
}

function Host({ limit, size = 2 }: { limit?: number; size?: number }) {
  const query = useMySubscriptions(7, size);
  return (
    <SubscriptionList
      query={query}
      label="Subscriptions"
      limit={limit}
      footer={<a href="/subscriptions">View all subscriptions</a>}
    />
  );
}

function renderList(props: { limit?: number; size?: number } = {}) {
  return render(
    <QueryClientProvider client={client}>
      <Host {...props} />
    </QueryClientProvider>
  );
}

const section = () => screen.findByRole('region', { name: 'Subscriptions' });

beforeEach(() => {
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  useStore.setState({ isAuthenticated: true, isInitialized: true });
});
afterEach(() => {
  client.clear();
  mock.restore();
});

describe('SubscriptionList', () => {
  it('says what is loading while the first page is on its way', async () => {
    mock.onGet('/users/me/subscriptions').reply(() => new Promise(() => {}));
    renderList();

    expect(await screen.findByRole('status', { name: 'Loading your subscriptions' })).toBeVisible();
  });

  it('lists each post with a link to it and an Unsubscribe button named by its title, and counts them', async () => {
    mock.onGet('/users/me/subscriptions').reply(200, pageOf([1, 2], 0, 2, true));
    renderList();

    const region = await section();
    expect(await within(region).findByText('2 subscriptions')).toBeVisible();
    const links = within(region).getAllByRole('link', { name: /^Post \d$/ });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/forum/post-1',
      '/forum/post-2',
    ]);
    expect(within(region).getByRole('button', { name: 'Unsubscribe from Post 1' })).toBeVisible();
    expect(within(region).getByRole('button', { name: 'Unsubscribe from Post 2' })).toBeVisible();
  });

  it('counts one subscription in the singular', async () => {
    mock.onGet('/users/me/subscriptions').reply(200, pageOf([1], 0, 1, true));
    renderList();

    expect(await within(await section()).findByText('1 subscription')).toBeVisible();
  });

  it('shows each post once when a post comes again as the first of the next page', async () => {
    mock
      .onGet('/users/me/subscriptions', { params: { page: 0, size: 2 } })
      .reply(200, pageOf([1, 2], 0, 4, false));
    mock
      .onGet('/users/me/subscriptions', { params: { page: 1, size: 2 } })
      .reply(200, pageOf([2, 3], 1, 4, true));
    renderList();
    const region = await section();
    await within(region).findByText('Post 1');

    await userEvent.setup().click(within(region).getByRole('button', { name: 'Load more' }));

    await within(region).findByText('Post 3');
    expect(within(region).getAllByRole('link', { name: 'Post 2' })).toHaveLength(1);
  });

  it('loads the next page by a button, with a fixed message when that fails', async () => {
    mock
      .onGet('/users/me/subscriptions', { params: { page: 0, size: 2 } })
      .reply(200, pageOf([1, 2], 0, 3, false));
    mock
      .onGet('/users/me/subscriptions', { params: { page: 1, size: 2 } })
      .reply(500, { detail: 'PSQLException' });
    renderList();
    const region = await section();
    await within(region).findByText('Post 1');

    await userEvent.setup().click(within(region).getByRole('button', { name: 'Load more' }));

    expect(await within(region).findByRole('alert')).toHaveTextContent(
      'We could not load your subscriptions. Please try again.'
    );
    expect(within(region).getByText('Post 1')).toBeVisible();
    expect(screen.queryByText(/PSQLException/)).toBeNull();
  });

  it('shows at most the limit, offers no way to load more, and shows the footer', async () => {
    mock.onGet('/users/me/subscriptions').reply(200, pageOf([1, 2, 3, 4], 0, 9, false, 4));
    renderList({ limit: 3, size: 4 });

    const region = await section();
    await within(region).findByText('Post 1');
    expect(within(region).getAllByRole('article')).toHaveLength(3);
    expect(within(region).queryByRole('button', { name: 'Load more' })).toBeNull();
    expect(within(region).getByText('9 subscriptions')).toBeVisible();
    expect(within(region).getByRole('link', { name: 'View all subscriptions' })).toBeVisible();
  });

  it('says there is nothing yet and leads to the discussions, without the footer', async () => {
    mock.onGet('/users/me/subscriptions').reply(200, pageOf([], 0, 0, true));
    renderList();

    const region = await section();
    expect(
      await within(region).findByText('You are not subscribed to any discussion yet.')
    ).toBeVisible();
    expect(within(region).getByRole('link', { name: 'Browse discussions' })).toHaveAttribute(
      'href',
      '/forum'
    );
    expect(within(region).queryByRole('link', { name: 'View all subscriptions' })).toBeNull();
  });

  it('shows a fixed message and a retry when the list cannot be loaded, and then the list', async () => {
    mock.onGet('/users/me/subscriptions').replyOnce(500, { detail: 'PSQLException secret-host' });
    renderList();

    const region = await section();
    expect(await within(region).findByRole('alert')).toHaveTextContent(
      'We could not load your subscriptions. Please try again.'
    );
    expect(screen.queryByText(/PSQLException|secret-host/)).toBeNull();

    mock.onGet('/users/me/subscriptions').reply(200, pageOf([1], 0, 1, true));
    await userEvent.setup().click(within(region).getByRole('button', { name: /try again|retry/i }));
    expect(await within(region).findByText('Post 1')).toBeVisible();
    expect(within(region).queryByRole('alert')).toBeNull();
  });

  it('keeps the list and says it may be out of date when a refresh fails', async () => {
    mock.onGet('/users/me/subscriptions').replyOnce(200, pageOf([1], 0, 1, true));
    renderList();
    const region = await section();
    await within(region).findByText('Post 1');

    mock.onGet('/users/me/subscriptions').reply(500, { detail: 'x' });
    await client.invalidateQueries({ queryKey: ['/users/me/subscriptions'] });

    expect(
      await within(region).findByText(
        'We could not refresh your subscriptions. What you see may be out of date.'
      )
    ).toBeVisible();
    expect(within(region).getByText('Post 1')).toBeVisible();
  });

  it('does not state an empty list as true when it could only be an old answer', async () => {
    mock.onGet('/users/me/subscriptions').replyOnce(200, pageOf([], 0, 0, true));
    renderList();
    const region = await section();
    await within(region).findByText('You are not subscribed to any discussion yet.');

    mock.onGet('/users/me/subscriptions').reply(500, { detail: 'x' });
    await client.invalidateQueries({ queryKey: ['/users/me/subscriptions'] });

    expect(
      await within(region).findByText(
        'We could not refresh your subscriptions. What you see may be out of date.'
      )
    ).toBeVisible();
    expect(within(region).queryByText('You are not subscribed to any discussion yet.')).toBeNull();
  });

  it('takes the post out when it is unsubscribed, lowers the count and moves focus to the list', async () => {
    // The server's own state: a deleted subscription is gone from the list it answers next.
    let ids = [1, 2];
    mock.onGet('/users/me/subscriptions').reply(() => [200, pageOf(ids, 0, ids.length, true)]);
    mock.onDelete('/forum/posts/post-1/subscription').reply(() => {
      ids = [2];
      return [204];
    });
    renderList();
    const region = await section();
    await within(region).findByText('2 subscriptions');

    await userEvent
      .setup()
      .click(within(region).getByRole('button', { name: 'Unsubscribe from Post 1' }));

    await waitFor(() => expect(within(region).queryByText('Post 1')).toBeNull());
    expect(within(region).getByText('Post 2')).toBeVisible();
    expect(within(region).getByText('1 subscription')).toBeVisible();
    expect(region).toHaveFocus();
  });
});
