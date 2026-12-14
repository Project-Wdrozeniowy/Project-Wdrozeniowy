import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import { apiClient } from '@/shared/api/client/api';
import { useStore } from '@/store';
import { makePost } from '@/test/fakeAnalyticsServer';
import AuthorPostList from '@/widgets/post-feed/ui/AuthorPostList';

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

const TEXTS = {
  label: 'Posts by Ann',
  emptyText: 'Ann has not published a post yet.',
  errorText: 'We could not load the posts of Ann.',
  refreshErrorText: 'We could not refresh the posts of Ann.',
};
const page = (ids: number[], number: number, last: boolean) => ({
  content: ids.map((id) => makePost(id, `Post ${id}`)),
  page: number,
  size: 10,
  totalElements: 12,
  totalPages: 2,
  first: number === 0,
  last,
});

function renderList(username = 'ann') {
  return render(
    <QueryClientProvider client={client}>
      <AuthorPostList
        username={username}
        {...TEXTS}
        skeleton={<div role="status" aria-label="Loading the posts of Ann" />}
      />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  useStore.setState({ isAuthenticated: false, isInitialized: true });
});
afterEach(() => {
  client.clear();
  mock.restore();
});

describe('AuthorPostList', () => {
  it('asks for the posts of that author, newest first, and shows the skeleton it is given meanwhile', async () => {
    mock.onGet('/forum/posts').reply(() => new Promise(() => {}));
    renderList();

    expect(await screen.findByRole('status', { name: 'Loading the posts of Ann' })).toBeVisible();
    expect(mock.history.get[0].params).toEqual({
      author: 'ann',
      page: 0,
      size: 10,
      sort: 'createdAt',
    });
  });

  it('asks for nothing, and shows the skeleton, until it knows whose posts they are', () => {
    renderList('');

    expect(screen.getByRole('status', { name: 'Loading the posts of Ann' })).toBeVisible();
    expect(mock.history.get).toHaveLength(0);
  });

  it('lists the posts in a region named by the screen, and pages by a button without repeating a post', async () => {
    mock
      .onGet('/forum/posts', { params: { author: 'ann', page: 0, size: 10, sort: 'createdAt' } })
      .reply(200, page([1, 2], 0, false));
    mock
      .onGet('/forum/posts', { params: { author: 'ann', page: 1, size: 10, sort: 'createdAt' } })
      .reply(200, page([2, 3], 1, true));
    renderList();

    const region = await screen.findByRole('region', { name: 'Posts by Ann' });
    await within(region).findByRole('link', { name: 'Post 1' });
    await userEvent.setup().click(within(region).getByRole('button', { name: 'Load more' }));

    await within(region).findByRole('link', { name: 'Post 3' });
    expect(within(region).getAllByRole('link', { name: 'Post 2' })).toHaveLength(1);
    expect(within(region).queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  it('says in the screen words that there is nothing', async () => {
    mock.onGet('/forum/posts').reply(200, { ...page([], 0, true), totalElements: 0 });
    renderList();

    expect(await screen.findByText('Ann has not published a post yet.')).toBeVisible();
  });

  it('shows the screen failure words and a retry, never the server text', async () => {
    mock.onGet('/forum/posts').replyOnce(500, { detail: 'PSQLException secret-host' });
    renderList();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not load the posts of Ann.'
    );
    expect(screen.queryByText(/PSQLException|secret-host/)).toBeNull();
    mock.onGet('/forum/posts').reply(200, page([1], 0, true));
    await userEvent.setup().click(screen.getByRole('button', { name: /try again|retry/i }));
    expect(await screen.findByRole('link', { name: 'Post 1' })).toBeInTheDocument();
  });

  it('keeps the posts and says they may be out of date when a refresh fails', async () => {
    mock.onGet('/forum/posts').replyOnce(200, page([1], 0, true));
    renderList();
    await screen.findByRole('link', { name: 'Post 1' });

    mock.onGet('/forum/posts').reply(500, {});
    await client.invalidateQueries({ queryKey: ['author-posts'] });

    expect(await screen.findByText('We could not refresh the posts of Ann.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Post 1' })).toBeInTheDocument();
  });
});
