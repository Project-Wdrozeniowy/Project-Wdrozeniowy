import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import { CommentSection } from '../CommentSection';
import { apiClient } from '@/shared/api/client/api';
import type { Comment } from '@/shared/api/forum/comment.dto';
import { useStore } from '@/store';

/** A link to one comment (`#comment-<id>`): the section finds it, page by page, and shows it. */

const LIST_URL = '/forum/posts/hello/comments';
const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;
const scrollIntoView = vi.fn();
const onTargetFound = vi.fn();

function comment(id: number, replies: Comment[] = []): Comment {
  return {
    id,
    postId: 10,
    parentId: null,
    content: `Comment ${id}`,
    status: 'VISIBLE',
    voteScore: 0,
    depth: 0,
    author: { id: 1, username: 'alice', displayName: 'Alice', avatarUrl: null, role: 'USER' },
    replies,
    createdAt: '2026-10-10T10:00:00Z',
    updatedAt: '2026-10-10T10:00:00Z',
  };
}

const pageOf = (content: Comment[], page: number, last: boolean) => ({
  content,
  page,
  size: 20,
  totalElements: 3,
  totalPages: 2,
  first: page === 0,
  last,
});

const pages = (first: Comment[], second: Comment[]) =>
  mock
    .onGet(LIST_URL)
    .reply((config) =>
      config.params.page === 0 ? [200, pageOf(first, 0, false)] : [200, pageOf(second, 1, true)]
    );

const newClient = (staleTime = 0) =>
  new QueryClient({ defaultOptions: { queries: { retry: false, staleTime } } });

const renderSection = (targetId: number, client = newClient()) =>
  render(
    <QueryClientProvider client={client}>
      <CommentSection slug="hello" postId={10} targetId={targetId} onTargetFound={onTargetFound} />
    </QueryClientProvider>
  );

const item = (id: number) => document.getElementById(`comment-${id}`);

beforeEach(() => {
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  Element.prototype.scrollIntoView = scrollIntoView;
  useStore.setState({ isAuthenticated: false, isInitialized: true });
});

afterEach(() => mock.restore());

describe('a link to one comment', () => {
  it('loads further pages until the comment is there, then marks and focuses it', async () => {
    pages([comment(1)], [comment(2, [comment(3)])]);
    renderSection(3);

    await waitFor(() => expect(item(3)).toHaveFocus());
    expect(item(3)).toHaveAttribute('aria-current', 'true');
    expect(item(1)).not.toHaveAttribute('aria-current');
    expect(onTargetFound).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/could not find/i)).toBeNull();
  });

  it('loads no further page when the comment is on the first one', async () => {
    pages([comment(1)], [comment(2)]);
    renderSection(1);

    await waitFor(() => expect(item(1)).toHaveFocus());
    expect(mock.history.get).toHaveLength(1);
  });

  it('says so when the comment is not in the discussion', async () => {
    pages([comment(1)], [comment(2)]);
    renderSection(99);

    expect(
      await screen.findByText('We could not find that comment. It may have been deleted.')
    ).toHaveAttribute('role', 'status');
    expect(onTargetFound).not.toHaveBeenCalled();
  });

  it('marks the comment but takes neither focus nor scroll from a reader who started typing', async () => {
    let release = () => {};
    mock.onGet(LIST_URL).replyOnce(200, pageOf([comment(1)], 0, false));
    mock.onGet(LIST_URL).replyOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve([200, pageOf([comment(2)], 1, true)]);
        })
    );
    renderSection(2);
    await waitFor(() => expect(mock.history.get).toHaveLength(2));

    await userEvent.keyboard('a');
    release();

    await waitFor(() => expect(item(2)).toHaveAttribute('aria-current', 'true'));
    expect(item(2)).not.toHaveFocus();
    expect(onTargetFound).not.toHaveBeenCalled();
  });

  it('keeps the retry button in place, and focused, while the retry runs', async () => {
    mock.onGet(LIST_URL).replyOnce(200, pageOf([comment(1)], 0, false));
    mock.onGet(LIST_URL).replyOnce(500, {});
    mock.onGet(LIST_URL).reply(() => new Promise(() => {}));
    renderSection(2);
    const retry = await screen.findByRole('button', { name: 'Try again' });

    await userEvent.click(retry);

    const running = await screen.findByRole('button', { name: 'Trying again…' });
    expect(running).toBe(retry);
    expect(running).toHaveFocus();
    expect(screen.queryByText('Looking for your comment…')).toBeNull();
  });

  it('asks the server again on retry when the cached thread has no further page', async () => {
    mock.onGet(LIST_URL).replyOnce(200, pageOf([comment(1)], 0, true));
    mock.onGet(LIST_URL).replyOnce(500, {});
    mock.onGet(LIST_URL).reply(200, pageOf([comment(1), comment(2)], 0, true));
    const client = newClient();
    const first = renderSection(1, client);
    await waitFor(() => expect(item(1)).toHaveFocus());
    first.unmount();
    renderSection(2, client);

    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(item(2)).toHaveFocus());
  });

  it('reads a cached thread again before saying the comment is gone', async () => {
    mock.onGet(LIST_URL).replyOnce(200, pageOf([comment(1)], 0, true));
    mock.onGet(LIST_URL).reply(200, pageOf([comment(1), comment(2)], 0, true));
    const client = newClient(60_000);
    const first = renderSection(1, client);
    await waitFor(() => expect(item(1)).toHaveFocus());
    first.unmount();

    renderSection(2, client);

    await waitFor(() => expect(item(2)).toHaveFocus());
    expect(screen.queryByText(/could not find/i)).toBeNull();
  });

  it('stops at a page that fails and offers a retry', async () => {
    mock.onGet(LIST_URL).replyOnce(200, pageOf([comment(1)], 0, false));
    mock.onGet(LIST_URL).replyOnce(500, {});
    mock.onGet(LIST_URL).reply(200, pageOf([comment(2)], 1, true));
    renderSection(2);

    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(mock.history.get).toHaveLength(2);

    await userEvent.click(retry);

    await waitFor(() => expect(item(2)).toHaveFocus());
  });
});
