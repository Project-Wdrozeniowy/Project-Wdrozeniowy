import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import AuthorPage from '@/pages/author/ui/AuthorPage';
import { apiClient } from '@/shared/api/client/api';
import type { UserProfileDto } from '@/shared/api/generated/models/userProfileDto.dto';
import { useStore } from '@/store';
import { makePost } from '@/test/fakeAnalyticsServer';
import { SIGNED_OUT, signInUser } from '@/test/session';

/**
 * AuthorPage -> hooks -> generated operations -> the real ApiClient (axios, interceptors). Only
 * the network is faked, and answers as the API documents (`GET /users/{username}` and
 * `GET /forum/posts?author=`).
 */

const route = vi.hoisted(() => ({ username: 'alice' }));
vi.mock('react-router', async () =>
  (await import('@/test/routerMock')).routerMock({
    useParams: () => ({ username: route.username }),
    useNavigate: () => vi.fn(),
  })
);
vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;

const PROFILE: UserProfileDto = {
  id: 1,
  username: 'alice',
  displayName: 'Alice A.',
  avatarUrl: null,
  bio: 'Full-stack developer.',
  role: 'USER',
  status: 'ACTIVE',
  postCount: 12,
  commentCount: 5,
  createdAt: '2026-10-01T10:00:00.000Z',
};

const posts = (ids: number[], page: number, last: boolean) => ({
  content: ids.map((id) => makePost(id, `Post ${id}`)),
  page,
  size: 10,
  totalElements: 12,
  totalPages: 2,
  first: page === 0,
  last,
});
const postRequests = () => mock.history.get.filter((call) => call.url === '/forum/posts');

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <AuthorPage />
    </QueryClientProvider>
  );
  return { client, ...view };
}

beforeEach(() => {
  vi.clearAllMocks();
  route.username = 'alice';
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  useStore.setState({ ...SIGNED_OUT });
});
afterEach(() => mock.restore());

describe('the public page of an author, for a guest', () => {
  it('shows a loading state until the profile is there', async () => {
    mock.onGet('/users/alice').reply(() => new Promise(() => {}));
    renderPage();

    expect(await screen.findByRole('status', { name: 'Loading this profile' })).toBeVisible();
  });

  it('shows the public fields and the public posts of the author, and asks for nothing private', async () => {
    mock.onGet('/users/alice').reply(200, PROFILE);
    mock.onGet('/forum/posts').reply(200, posts([1, 2], 0, true));
    renderPage();

    expect(await screen.findByRole('heading', { level: 1, name: 'Alice A.' })).toBeVisible();
    expect(screen.getByText('@alice')).toBeVisible();
    expect(screen.getByText('Member')).toBeVisible();
    expect(screen.getByText('Joined October 2026')).toBeVisible();
    expect(screen.getByText('12 Posts')).toBeVisible();
    expect(screen.getByText('Full-stack developer.')).toBeVisible();
    const region = await screen.findByRole('region', { name: 'Posts by Alice A.' });
    expect(await within(region).findByRole('link', { name: 'Post 1' })).toHaveAttribute(
      'href',
      '/forum/post-1'
    );
    expect(postRequests()[0].params).toEqual({
      author: 'alice',
      page: 0,
      size: 10,
      sort: 'createdAt',
    });
    // A guest has no session: nothing but the public reads is asked (the summary is public too).
    expect(mock.history.get.map((call) => call.url).sort()).toEqual([
      '/analytics/public/profiles/alice/summary',
      '/forum/posts',
      '/users/alice',
    ]);
  });

  it('has no editor, no settings and no private field', async () => {
    mock.onGet('/users/alice').reply(200, { ...PROFILE, email: 'alice@example.com' });
    mock.onGet('/forum/posts').reply(200, posts([1], 0, true));
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'Alice A.' });

    expect(screen.queryByText(/alice@example\.com/)).toBeNull();
    expect(screen.queryByRole('link', { name: /edit profile/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /settings/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /open your profile/i })).toBeNull();
    // The tabs of the own profile are not here: another user's comments have no API.
    for (const name of ['Comments', 'Saved', 'Activity', 'Subscriptions']) {
      expect(screen.queryByRole('link', { name })).toBeNull();
    }
    expect(screen.queryByText(/votes cast|upvotes received/i)).toBeNull();
  });

  it('pages through the posts by a button', async () => {
    mock.onGet('/users/alice').reply(200, PROFILE);
    mock
      .onGet('/forum/posts', { params: { author: 'alice', page: 0, size: 10, sort: 'createdAt' } })
      .reply(200, posts([1, 2], 0, false));
    mock
      .onGet('/forum/posts', { params: { author: 'alice', page: 1, size: 10, sort: 'createdAt' } })
      .reply(200, posts([3], 1, true));
    renderPage();
    const region = await screen.findByRole('region', { name: 'Posts by Alice A.' });
    await within(region).findByRole('link', { name: 'Post 1' });

    await userEvent.setup().click(within(region).getByRole('button', { name: 'Load more' }));

    expect(await within(region).findByRole('link', { name: 'Post 3' })).toBeInTheDocument();
    expect(within(region).queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  it('says the author has not published anything, by name', async () => {
    mock.onGet('/users/alice').reply(200, PROFILE);
    mock.onGet('/forum/posts').reply(200, { ...posts([], 0, true), totalElements: 0 });
    renderPage();

    expect(await screen.findByText('Alice A. has not published a post yet.')).toBeVisible();
  });

  it('shows another author when the address changes, never the previous one', async () => {
    mock.onGet('/users/alice').reply(200, PROFILE);
    mock.onGet('/users/bob').reply(200, { ...PROFILE, id: 2, username: 'bob', displayName: null });
    mock.onGet('/forum/posts').reply(200, posts([], 0, true));
    const view = renderPage();
    await screen.findByRole('heading', { level: 1, name: 'Alice A.' });

    route.username = 'bob';
    view.rerender(
      <QueryClientProvider client={view.client}>
        <AuthorPage key="next" />
      </QueryClientProvider>
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'bob' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Alice A.' })).toBeNull();
  });
});

describe('an author who cannot be shown', () => {
  it('says the profile is not available for a user that does not exist, and asks for no posts', async () => {
    mock.onGet('/users/ghost').reply(404, { detail: 'User not found' });
    route.username = 'ghost';
    renderPage();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'This profile is not available' })
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to the forum' })).toHaveAttribute(
      'href',
      '/forum'
    );
    expect(postRequests()).toHaveLength(0);
    expect(screen.queryByText(/User not found/)).toBeNull();
  });

  it.each(['BANNED', 'DEACTIVATED'] as const)(
    'says the same for a %s account, so its state is not disclosed, and shows none of its data',
    async (status) => {
      mock.onGet('/users/alice').reply(200, { ...PROFILE, status, bio: 'Secret bio text' });
      renderPage();

      expect(
        await screen.findByRole('heading', { level: 1, name: 'This profile is not available' })
      ).toBeVisible();
      expect(screen.queryByText('Alice A.')).toBeNull();
      expect(screen.queryByText('Secret bio text')).toBeNull();
      expect(screen.queryByText(/banned|deactivated/i)).toBeNull();
      expect(postRequests()).toHaveLength(0);
    }
  );

  it('shows a fixed message and a retry when the profile cannot be loaded, then the profile', async () => {
    mock.onGet('/users/alice').replyOnce(500, { detail: 'PSQLException secret-host' });
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not load this profile. Please try again.'
    );
    expect(screen.queryByText(/PSQLException|secret-host/)).toBeNull();
    expect(postRequests()).toHaveLength(0);

    mock.onGet('/users/alice').reply(200, PROFILE);
    mock.onGet('/forum/posts').reply(200, posts([1], 0, true));
    await userEvent.setup().click(screen.getByRole('button', { name: /try again|retry/i }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Alice A.' })).toBeVisible();
  });
});

describe('the address and the account', () => {
  it('asks for the posts by the username the API answered, whatever the case of the address', async () => {
    route.username = 'ALICE';
    mock.onGet('/users/ALICE').reply(200, PROFILE);
    mock.onGet('/forum/posts').reply(200, posts([1], 0, true));
    renderPage();

    await screen.findByRole('link', { name: 'Post 1' });
    expect(postRequests()[0].params.author).toBe('alice');
  });

  it('keeps the error on screen, saying it retries, while the profile is asked for again', async () => {
    mock.onGet('/users/alice').replyOnce(500, {});
    mock.onGet('/users/alice').reply(() => new Promise(() => {}));
    renderPage();
    await screen.findByRole('alert');

    await userEvent.setup().click(screen.getByRole('button', { name: /try again|retry/i }));

    expect(await screen.findByRole('button', { name: /trying again/i })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Loading this profile' })).toBeNull();
  });
});

describe('the own username', () => {
  const me = { ...PROFILE, email: 'alice@example.com', status: 'ACTIVE' };

  it('is the same read-only view, with a way to the own profile and no editor', async () => {
    mock.onGet('/users/alice').reply(200, PROFILE);
    mock.onGet('/forum/posts').reply(200, posts([1], 0, true));
    const { client } = renderPage();
    signInUser(client, me);

    expect(await screen.findByRole('link', { name: 'Open your profile' })).toHaveAttribute(
      'href',
      '/profile'
    );
    expect(screen.getByText('This is how others see your profile.')).toBeVisible();
    expect(screen.queryByRole('link', { name: /edit profile/i })).toBeNull();
    expect(screen.queryByText(/alice@example\.com/)).toBeNull();
  });

  it('is not offered to another signed-in member', async () => {
    mock.onGet('/users/alice').reply(200, PROFILE);
    mock.onGet('/forum/posts').reply(200, posts([1], 0, true));
    const { client } = renderPage();
    signInUser(client, { ...me, id: 9, username: 'bob' });

    await screen.findByRole('heading', { level: 1, name: 'Alice A.' });
    expect(screen.queryByRole('link', { name: 'Open your profile' })).toBeNull();
  });
});
