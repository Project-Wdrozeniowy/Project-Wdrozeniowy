import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import ProfileComments from '@/pages/profile/ui/ProfileComments';
import { apiClient } from '@/shared/api/client/api';
import type { OwnCommentDto } from '@/shared/api/generated/models/ownCommentDto.dto';
import { toast } from '@/shared/lib/toast';
import { useStore } from '@/store';

/**
 * ProfileComments -> useOwnComments -> generated operation -> the real ApiClient.
 * Only the network is faked, and answers as `GET /users/me/comments` documents (PWDRZ-213).
 */

vi.mock('react-router', async () => (await import('@/test/routerMock')).routerMock({}));
vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;
let client: QueryClient;

function available(id: number, content = `Comment ${id}`): OwnCommentDto {
  return {
    id,
    content,
    createdAt: '2026-11-25T09:12:00Z',
    updatedAt: '2026-11-25T09:12:00Z',
    destination: {
      available: true,
      postTitle: `Post of ${id}`,
      postSlug: `post-${id}`,
      commentId: id,
      unavailableReason: null,
    },
  };
}

function unavailable(
  id: number,
  unavailableReason: 'POST_UNAVAILABLE' | 'THREAD_UNAVAILABLE'
): OwnCommentDto {
  return {
    ...available(id),
    destination: {
      available: false,
      postTitle: null,
      postSlug: null,
      commentId: null,
      unavailableReason,
    },
  };
}

function pageOf(content: OwnCommentDto[], { page = 0, last = true, total = content.length } = {}) {
  return {
    content,
    page,
    size: 10,
    totalElements: total,
    totalPages: last ? page + 1 : page + 2,
    first: page === 0,
    last,
  };
}

const view = (userId: number | null) => (
  <QueryClientProvider client={client}>
    <ProfileComments userId={userId} />
  </QueryClientProvider>
);

const requests = () => mock.history.get.filter((request) => request.url === '/users/me/comments');

beforeEach(() => {
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  client = new QueryClient();
  useStore.setState({ isAuthenticated: true, isInitialized: true });
});

afterEach(() => mock.restore());

describe('the comments of the signed-in user', () => {
  it('shows each comment with its date, its post and a link to that very comment', async () => {
    mock.onGet('/users/me/comments').reply(200, pageOf([available(55, 'Thanks, this helped.')]));
    render(view(1));

    const item = await screen.findByRole('article');
    expect(within(item).getByText('Thanks, this helped.')).toBeInTheDocument();
    expect(within(item).getByText('November 25, 2026')).toHaveAttribute(
      'datetime',
      '2026-11-25T09:12:00Z'
    );
    expect(within(item).getByRole('link', { name: 'Post of 55' })).toHaveAttribute(
      'href',
      '/forum/post-55#comment-55'
    );
    expect(screen.getByText('1 comment')).toBeInTheDocument();
    expect(requests()[0].params).toEqual({ page: 0, size: 10 });
  });

  it.each([
    ['POST_UNAVAILABLE', 'The post is no longer available.'],
    ['THREAD_UNAVAILABLE', 'This thread was hidden by a moderator.'],
  ] as const)('explains a %s destination and offers no link', async (reason, text) => {
    mock.onGet('/users/me/comments').reply(200, pageOf([unavailable(7, reason)]));
    render(view(1));

    const item = await screen.findByRole('article');
    expect(within(item).getByText('Comment 7')).toBeInTheDocument();
    expect(within(item).getByText(text)).toBeInTheDocument();
    expect(within(item).queryByRole('link')).toBeNull();
    expect(within(item).queryByRole('button')).toBeNull();
  });

  it('loads every page on request and shows a repeated comment once', async () => {
    mock
      .onGet('/users/me/comments')
      .reply((config) =>
        config.params.page === 0
          ? [200, pageOf([available(3), available(2)], { last: false, total: 3 })]
          : [200, pageOf([available(2), available(1)], { page: 1, total: 3 })]
      );
    render(view(1));
    await screen.findByText('Comment 3');

    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));

    expect(await screen.findByText('Comment 1')).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  it('says there are none and leads to the discussions', async () => {
    mock.onGet('/users/me/comments').reply(200, pageOf([]));
    render(view(1));

    expect(await screen.findByText('You have not written a comment yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse discussions' })).toHaveAttribute(
      'href',
      '/forum'
    );
  });

  it('shows loading until the list is there', () => {
    mock.onGet('/users/me/comments').reply(() => new Promise(() => {}));
    render(view(1));

    expect(screen.getByRole('status', { name: 'Loading your comments' })).toBeInTheDocument();
  });

  it('asks for nothing until it knows whose comments they are', () => {
    render(view(null));

    expect(screen.getByRole('status', { name: 'Loading your comments' })).toBeInTheDocument();
    expect(requests()).toHaveLength(0);
  });

  it('shows a fixed message and a retry, never the server text or a toast', async () => {
    mock.onGet('/users/me/comments').replyOnce(500, { detail: 'PSQLException at db:5432' });
    mock.onGet('/users/me/comments').reply(200, pageOf([available(9)]));
    render(view(1));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We could not load your comments. Please try again.');
    expect(document.body).not.toHaveTextContent('PSQLException');
    expect(toast.error).not.toHaveBeenCalled();

    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Comment 9')).toBeInTheDocument();
  });

  it('keeps the loaded comments when the next page fails', async () => {
    mock
      .onGet('/users/me/comments')
      .reply((config) =>
        config.params.page === 0 ? [200, pageOf([available(3)], { last: false })] : [500, {}]
      );
    render(view(1));
    await screen.findByText('Comment 3');

    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your comments');
    expect(screen.getByText('Comment 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Load more' })).toBeInTheDocument();
  });

  it('does not state there are none when the refresh of an empty list failed', async () => {
    mock.onGet('/users/me/comments').replyOnce(200, pageOf([]));
    mock.onGet('/users/me/comments').replyOnce(500, {});
    mock.onGet('/users/me/comments').reply(200, pageOf([available(4)]));
    render(view(1));
    await screen.findByText('You have not written a comment yet.');

    void client.invalidateQueries({ queryKey: ['/users/me/comments'] });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We could not refresh your comments.');
    expect(screen.queryByText('You have not written a comment yet.')).toBeNull();
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Comment 4')).toBeInTheDocument();
  });

  it('does not let Load more cancel a refresh that is under way', async () => {
    let release = () => {};
    mock.onGet('/users/me/comments').replyOnce(200, pageOf([available(3)], { last: false }));
    mock.onGet('/users/me/comments').replyOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve([200, pageOf([available(8)], { last: false })]);
        })
    );
    render(view(1));
    await screen.findByText('Comment 3');
    void client.invalidateQueries({ queryKey: ['/users/me/comments'] });
    await waitFor(() => expect(requests()).toHaveLength(2));

    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    release();

    expect(await screen.findByText('Comment 8')).toBeInTheDocument();
    expect(screen.queryByText('Comment 3')).toBeNull();
  });

  it('never shows the list of one account to the next', async () => {
    mock.onGet('/users/me/comments').replyOnce(200, pageOf([available(1, 'Private of one')]));
    mock.onGet('/users/me/comments').reply(() => new Promise(() => {}));
    const { rerender } = render(view(1));
    await screen.findByText('Private of one');

    rerender(view(2));

    await waitFor(() => expect(requests()).toHaveLength(2));
    expect(screen.queryByText('Private of one')).toBeNull();
  });
});
