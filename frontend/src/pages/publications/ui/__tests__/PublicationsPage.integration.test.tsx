import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { MemoryRouter, useLocation } from 'react-router';
import { vi } from 'vitest';
import PublicationsPage from '@/pages/publications/ui/PublicationsPage';
import { apiClient } from '@/shared/api/client/api';
import { toast } from '@/shared/lib/toast';
import { SIGNED_IN, signInUser } from '@/test/session';
import { useStore } from '@/store';

/** Page -> hooks -> generated operations -> the real ApiClient. Only the network is faked. */

vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

// The address holds the window, order and page, so this test needs the real router.
vi.unmock('react-router');

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;

const row = (postId: number, title: string, over: object = {}) => ({
  postId,
  title,
  slug: `post-${postId}`,
  status: 'PUBLISHED',
  createdAt: '2026-10-02T08:30:00Z',
  openingsInWindow: 24,
  commentsInWindow: 5,
  currentVoteScore: 7,
  currentUpvotes: 9,
  currentDownvotes: 2,
  totalOpenings: 180,
  totalComments: 31,
  ...over,
});

const ROWS = [
  row(1, 'Spring Boot'),
  row(2, 'Databases', { status: 'LOCKED', openingsInWindow: 8, commentsInWindow: 0 }),
  row(3, 'Charts', { status: 'DRAFT', openingsInWindow: 0, commentsInWindow: 0 }),
];

function page(content: object[], over: object = {}, paging: object = {}) {
  return {
    period: '7d',
    windowStart: '2026-12-05T00:00:00Z',
    windowEnd: '2026-12-12T00:00:00Z',
    generatedAt: '2026-12-11T14:30:00Z',
    openingsCollectedFrom: '2026-11-01T10:15:00Z',
    openingsCoverage: 'FULL',
    posts: {
      content,
      page: 0,
      size: 20,
      totalElements: content.length,
      totalPages: content.length ? 1 : 0,
      first: true,
      last: true,
      ...paging,
    },
    ...over,
  };
}

const window7 = { start: '2026-12-05T00:00:00Z', end: '2026-12-11T14:30:00Z' };
const change = (current: number) => ({
  current,
  previous: 1,
  change: current - 1,
  changePercent: null,
});
const COMPARISON = {
  period: '7d',
  generatedAt: window7.end,
  current: window7,
  previous: window7,
  posts: change(428),
  comments: change(1824),
  openings: { ...change(12640), comparable: true },
  openingsCollectedFrom: '2026-11-01T10:15:00Z',
  categoryId: null,
  uncategorized: false,
};

function Address() {
  return <output data-testid="address">{useLocation().search}</output>;
}

function renderPage(entry = '/profile/publications') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  signInUser(client, { id: 5, username: 'darya', role: 'USER' });
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <PublicationsPage />
        <Address />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { client, ...view };
}

const asked = () => mock.history.get.filter((r) => r.url === '/analytics/me/posts');
const rowOf = async (title: string) =>
  (await screen.findByRole('link', { name: title })).closest('li')!;

function answer(body: object = page(ROWS)) {
  mock.onGet('/analytics/me/posts').reply(200, body);
  mock.onGet('/analytics/public/comparison').reply(200, COMPARISON);
}

beforeEach(() => {
  vi.clearAllMocks();
  useStore.setState({ ...SIGNED_IN });
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
});
afterEach(() => mock.restore());

describe('the list', () => {
  it('shows the posts in the order of the API with one number each, openings first', async () => {
    answer();
    renderPage();

    const first = await rowOf('Spring Boot');
    expect(first).toHaveTextContent('Published · 2 Oct');
    expect(first).toHaveTextContent('24openings');
    expect(await rowOf('Databases')).toHaveTextContent('Locked');
    expect(await rowOf('Charts')).toHaveTextContent('Draft');
    expect(screen.getByRole('link', { name: 'Spring Boot' })).toHaveAttribute(
      'href',
      '/forum/post-1'
    );
    expect(screen.getByText('5 Dec – 11 Dec (UTC)')).toBeInTheDocument();
    expect(asked()[0].params).toEqual({
      period: '7d',
      sort: 'openings',
      direction: 'desc',
      page: 0,
      size: 20,
    });
  });

  it('opens a row to every value, each with its window, and closes it again', async () => {
    answer();
    renderPage();
    const first = await rowOf('Spring Boot');
    const button = within(first).getByRole('button', { name: 'Details for Spring Boot' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(within(first).queryByRole('term')).not.toBeInTheDocument();

    await userEvent.click(button);

    expect(button).toHaveAttribute('aria-expanded', 'true');
    const values = within(first)
      .getAllByRole('term')
      .map((term) => `${term.textContent}: ${term.nextSibling?.textContent}`);
    expect(values).toEqual([
      'Openings, 7 days: 24',
      'Comments, 7 days: 5',
      'Score now: 7',
      'Up now: 9',
      'Down now: 2',
      'All-time openings: 180',
      'All-time comments: 31',
    ]);
    expect(
      within(first).getByRole('link', { name: 'View insights of Spring Boot' })
    ).toHaveAttribute('href', '/forum/post-1#insights');

    await userEvent.click(button);
    expect(within(first).queryByRole('term')).not.toBeInTheDocument();
  });

  it('asks the server for another order or window and keeps both in the address', async () => {
    answer();
    renderPage();
    await rowOf('Spring Boot');

    await userEvent.click(screen.getByRole('button', { name: 'Comments' }));
    await waitFor(() => expect(asked().at(-1)?.params.sort).toBe('comments'));
    expect(await rowOf('Spring Boot')).toHaveTextContent('5comments');
    expect(screen.getByRole('button', { name: 'Comments' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    await userEvent.click(screen.getByRole('button', { name: 'Score now' }));
    await waitFor(() => expect(asked().at(-1)?.params.sort).toBe('voteScore'));
    await userEvent.click(screen.getByRole('button', { name: 'Newest' }));
    await waitFor(() => expect(asked().at(-1)?.params.sort).toBe('createdAt'));

    await userEvent.click(screen.getByRole('radio', { name: '30 days' }));
    await waitFor(() => expect(asked().at(-1)?.params.period).toBe('30d'));
    expect(screen.getByTestId('address')).toHaveTextContent('period=30d');
    expect(screen.getByTestId('address')).toHaveTextContent('sort=createdAt');
  });

  it('keeps the earlier values with their own labels while another window loads', async () => {
    answer();
    renderPage();
    const first = await rowOf('Spring Boot');
    await userEvent.click(within(first).getByRole('button', { name: 'Details for Spring Boot' }));
    mock.resetHandlers();
    mock.onGet('/analytics/me/posts').reply(() => new Promise(() => {}));
    mock.onGet('/analytics/public/comparison').reply(200, COMPARISON);

    await userEvent.click(screen.getByRole('radio', { name: '30 days' }));

    expect(await screen.findByText('Updating…')).toBeInTheDocument();
    expect(first).toHaveTextContent('Openings, 7 days');
  });

  it('pages through the posts and returns to the first page on another order', async () => {
    answer(page(ROWS, {}, { totalElements: 25, totalPages: 2, last: false }));
    renderPage();
    await rowOf('Spring Boot');
    expect(screen.getByRole('button', { name: 'Previous' })).toHaveAttribute(
      'aria-disabled',
      'true'
    );
    await userEvent.click(screen.getByRole('button', { name: 'Previous' }));

    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(asked().at(-1)?.params.page).toBe(1));
    expect(asked()).toHaveLength(2);
    expect(await screen.findByText('2 of 2')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Comments' }));
    await waitFor(() => expect(asked().at(-1)?.params.page).toBe(0));
  });

  it('goes back to the first page when the address asks for a page that is not there', async () => {
    mock
      .onGet('/analytics/me/posts')
      .reply((config) =>
        config.params.page === 0
          ? [200, page(ROWS)]
          : [200, page([], {}, { page: 8, totalElements: 3, totalPages: 1 })]
      );
    mock.onGet('/analytics/public/comparison').reply(200, COMPARISON);
    renderPage('/profile/publications?page=9');

    expect(await screen.findByRole('link', { name: 'Spring Boot' })).toBeInTheDocument();
    expect(screen.queryByText('You have no posts yet')).not.toBeInTheDocument();
  });
});

describe('unknown openings', () => {
  it('says they are counted for part of the window only', async () => {
    answer(
      page(ROWS, { openingsCoverage: 'PARTIAL', openingsCollectedFrom: '2026-12-08T10:15:00Z' })
    );
    renderPage();

    expect(
      await screen.findByText(
        'Openings are counted from 8 Dec, so they cover only part of this period.'
      )
    ).toBeInTheDocument();
  });

  it('says Not collected, never zero, when there is no coverage', async () => {
    answer(
      page([row(1, 'Spring Boot', { openingsInWindow: null, totalOpenings: 0 })], {
        openingsCoverage: 'NONE',
      })
    );
    renderPage();
    const first = await rowOf('Spring Boot');
    expect(first).toHaveTextContent('Not collectedopenings');
    await userEvent.click(within(first).getByRole('button', { name: 'Details for Spring Boot' }));

    expect(within(first).getAllByText('Not collected')).toHaveLength(3);
  });
});

describe('the platform line', () => {
  it('shows the totals of the same window and leads to the platform analytics', async () => {
    answer();
    renderPage('/profile/publications?period=7d');

    const line = await screen.findByRole('region', { name: 'Whole platform' });
    await waitFor(() =>
      expect(line).toHaveTextContent('428 posts · 1,824 comments · 12,640 openings')
    );
    expect(within(line).getByRole('link', { name: 'Platform analytics' })).toHaveAttribute(
      'href',
      '/dashboard?period=7d'
    );
  });

  it('says openings were not collected when the platform has none', async () => {
    mock.onGet('/analytics/me/posts').reply(200, page(ROWS));
    mock.onGet('/analytics/public/comparison').reply(200, {
      ...COMPARISON,
      openings: { current: null, previous: null, change: null, comparable: false },
    });
    renderPage();

    expect(await screen.findByText(/openings not collected/)).toBeInTheDocument();
  });

  it('fails on its own, with a retry, and leaves the posts', async () => {
    mock.onGet('/analytics/me/posts').reply(200, page(ROWS));
    mock.onGet('/analytics/public/comparison').replyOnce(500, { detail: 'PSQLException secret' });
    mock.onGet('/analytics/public/comparison').reply(200, COMPARISON);
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Platform totals could not be loaded.');
    expect(screen.getByRole('link', { name: 'Spring Boot' })).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('PSQLException');

    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/428 posts/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Whole platform' })).toHaveFocus();
  });
});

describe('empty and failures', () => {
  it('says there are no posts and offers to create one', async () => {
    answer(page([]));
    renderPage();

    expect(await screen.findByText('You have no posts yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create Post' })).toBeInTheDocument();
  });

  it('fails on its own, with a retry, and leaves the platform line', async () => {
    mock.onGet('/analytics/me/posts').replyOnce(500, { detail: 'PSQLException secret' });
    mock.onGet('/analytics/me/posts').reply(200, page(ROWS));
    mock.onGet('/analytics/public/comparison').reply(200, COMPARISON);
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Posts could not be loaded');
    expect(await screen.findByText(/428 posts/)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('PSQLException');
    expect(toast.error).not.toHaveBeenCalled();

    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Spring Boot' })).toBeInTheDocument();
    // The button is gone: the keyboard user stays at the section it belonged to.
    expect(screen.getByRole('region', { name: 'Your posts' })).toHaveFocus();
  });

  it('keeps the earlier values, with a notice and a retry, when a refresh fails', async () => {
    answer();
    const { client } = renderPage();
    await rowOf('Spring Boot');
    mock.resetHandlers();
    mock.onGet('/analytics/me/posts').reply(500);
    mock.onGet('/analytics/public/comparison').reply(200, COMPARISON);

    await act(() => client.invalidateQueries({ queryKey: ['/analytics/me/posts'] }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not refresh. Showing earlier values.');
    expect(screen.getByRole('link', { name: 'Spring Boot' })).toBeInTheDocument();
  });

  it('never shows the posts of the previous account to the next one', async () => {
    answer();
    const { client } = renderPage();
    await rowOf('Spring Boot');
    mock.resetHandlers();
    mock.onGet('/analytics/me/posts').reply(() => new Promise(() => {}));
    mock.onGet('/analytics/public/comparison').reply(200, COMPARISON);

    act(() => signInUser(client, { id: 6, username: 'other', role: 'USER' }));

    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Spring Boot' })).not.toBeInTheDocument()
    );
  });
});

describe('withdrawing and restoring from the list (PWDRZ-215)', () => {
  /** The server keeps each status: the list reads what the last change left. */
  let statuses: Record<string, string>;
  function serveStateful() {
    statuses = { 'post-1': 'PUBLISHED', 'post-2': 'LOCKED', 'post-3': 'DRAFT' };
    mock
      .onGet('/analytics/me/posts')
      .reply(() => [200, page(ROWS.map((item) => ({ ...item, status: statuses[item.slug] })))]);
    mock.onGet('/analytics/public/comparison').reply(200, COMPARISON);
    mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
    mock.onPatch(/\/forum\/posts\/post-\d$/).reply((config) => {
      const slug = config.url!.split('/').pop()!;
      statuses[slug] = JSON.parse(config.data).status;
      return [
        200,
        {
          slug,
          status: statuses[slug],
          updatedAt: '2026-12-12T10:00:00Z',
          lastActivityAt: '2026-12-12T10:00:00Z',
        },
      ];
    });
  }
  const open = async (title: string) => {
    const item = await rowOf(title);
    await userEvent.click(within(item).getByRole('button', { name: `Details for ${title}` }));
    return item;
  };

  it('offers the right change on each row, and nothing on a locked post', async () => {
    serveStateful();
    renderPage();

    const published = await open('Spring Boot');
    expect(within(published).getByRole('button', { name: 'Withdraw post' })).toBeVisible();
    const locked = await open('Databases');
    expect(
      within(locked).queryByRole('button', { name: /withdraw post|restore publication/i })
    ).toBeNull();
    const draft = await open('Charts');
    expect(within(draft).getByRole('button', { name: 'Restore publication' })).toBeVisible();
  });

  it('puts the change in the details, not on a closed row', async () => {
    serveStateful();
    renderPage();
    const item = await rowOf('Spring Boot');
    expect(within(item).queryByRole('button', { name: 'Withdraw post' })).toBeNull();
  });

  it('withdraws after confirmation: the row says Draft, the list is read again, and Restore is offered', async () => {
    serveStateful();
    renderPage();
    const user = userEvent.setup();
    const item = await open('Spring Boot');
    expect(within(item).getByText(/^Published ·/)).toBeVisible();
    const before = asked().length;

    await user.click(within(item).getByRole('button', { name: 'Withdraw post' }));
    await user.click(
      within(within(item).getByRole('alertdialog')).getByRole('button', { name: 'Withdraw' })
    );

    expect(await within(item).findByRole('button', { name: 'Restore publication' })).toHaveFocus();
    expect(within(item).getByText(/^Draft ·/)).toBeVisible();
    expect(JSON.parse(mock.history.patch[0].data)).toEqual({ status: 'DRAFT' });
    await waitFor(() => expect(asked().length).toBeGreaterThan(before));
    expect(toast.success).toHaveBeenCalledWith('Post withdrawn. Only you can see it now.');
  });

  it('restores a withdrawn post from the list', async () => {
    serveStateful();
    renderPage();
    const user = userEvent.setup();
    const item = await open('Charts');
    await user.click(within(item).getByRole('button', { name: 'Restore publication' }));
    await user.click(
      within(within(item).getByRole('alertdialog')).getByRole('button', { name: 'Publish again' })
    );

    expect(await within(item).findByRole('button', { name: 'Withdraw post' })).toBeVisible();
    expect(within(item).getByText(/^Published ·/)).toBeVisible();
  });
});
