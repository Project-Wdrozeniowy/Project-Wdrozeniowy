import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { CommentSection } from '../CommentSection';
import { apiClient } from '@/shared/api/client/api';
import { useStore } from '@/store';
import { signInUser } from '@/test/session';
import type { PagedResponse } from '@/shared/api/client/pagination.dto';
import type { Comment } from '@/shared/api/forum/comment.dto';
import type { UserProfileDto as UserProfile } from '@/shared/api/generated/models/userProfileDto.dto';

/**
 * CommentSection -> useComments -> commentService -> the real ApiClient.
 * Only the network is faked, so planned URLs, bodies and UI behavior are covered.
 * The comments API is published; PWDRZ-67 still owns full acceptance and must
 * reconcile these fixtures with the implemented contract before live acceptance.
 */

const LIST_URL = '/forum/posts/hello/comments';

const alice: UserProfile = {
  id: 1,
  username: 'alice',
  displayName: 'Alice',
  avatarUrl: null,
  bio: null,
  role: 'USER',
  status: 'ACTIVE',
  postCount: 0,
  commentCount: 0,
  createdAt: '2026-10-01T10:00:00Z',
};

function comment(id: number, overrides: Partial<Comment> = {}): Comment {
  return {
    id,
    postId: 10,
    parentId: null,
    content: `Comment ${id}`,
    status: 'VISIBLE',
    voteScore: 0,
    depth: 0,
    author: { id: 1, username: 'alice', displayName: 'Alice', avatarUrl: null, role: 'USER' },
    replies: [],
    createdAt: '2026-10-10T10:00:00Z',
    updatedAt: '2026-10-10T10:00:00Z',
    ...overrides,
  };
}

function pageOf(
  items: Comment[],
  { page = 0, totalElements = items.length, last = true } = {}
): PagedResponse<Comment> {
  return {
    content: items,
    page,
    size: 20,
    totalElements,
    totalPages: last ? page + 1 : page + 2,
    first: page === 0,
    last,
  };
}

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;

let client: QueryClient;

function renderSection(props: { locked?: boolean } = {}) {
  return render(
    <QueryClientProvider client={client}>
      <CommentSection slug="hello" postId={5} {...props} />
    </QueryClientProvider>
  );
}

function signedIn(user: UserProfile = alice) {
  signInUser(client, user);
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  useStore.setState({ isAuthenticated: false, isInitialized: true });
});

afterEach(() => {
  mock.restore();
});

describe('CommentSection – reading', () => {
  it('requests the comments of the post by slug, 20 per page', async () => {
    mock.onGet(LIST_URL).reply(200, pageOf([comment(1)]));
    renderSection();

    await screen.findByText('Comment 1');
    expect(mock.history.get).toHaveLength(1);
    expect(mock.history.get[0].params).toEqual({ page: 0, size: 20 });
  });

  it('shows a loading message first', () => {
    mock.onGet(LIST_URL).reply(() => new Promise(() => {}));
    renderSection();

    expect(screen.getByText('Loading comments…')).toBeInTheDocument();
  });

  it('shows an empty state', async () => {
    mock.onGet(LIST_URL).reply(200, pageOf([]));
    renderSection();

    expect(await screen.findByText('No comments yet. Be the first!')).toBeInTheDocument();
  });

  it('renders replies under their parent', async () => {
    mock
      .onGet(LIST_URL)
      .reply(200, pageOf([comment(1, { replies: [comment(2, { parentId: 1, depth: 1 })] })]));
    renderSection();

    expect(await screen.findByText('Comment 1')).toBeInTheDocument();
    expect(screen.getByText('Comment 2')).toBeInTheDocument();
  });

  it('counts threads, not all comments, because the count covers top-level comments only', async () => {
    mock.onGet(LIST_URL).reply(200, pageOf([comment(1)], { totalElements: 1 }));
    const { unmount } = renderSection();
    expect(await screen.findByRole('heading', { name: 'Comments (1 thread)' })).toBeInTheDocument();
    unmount();

    mock.reset();
    mock.onGet(LIST_URL).reply(200, pageOf([comment(1), comment(2)], { totalElements: 5 }));
    renderSection();
    expect(
      await screen.findByRole('heading', { name: 'Comments (5 threads)' })
    ).toBeInTheDocument();
  });

  it.each([500, 501])(
    'shows a fixed error for %i, including the current backend stub',
    async (status) => {
      mock.onGet(LIST_URL).reply(status, { status, detail: 'PSQLException at com.devpulse' });
      renderSection();

      expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load comments.');
      expect(document.body).not.toHaveTextContent('PSQLException');
    }
  );

  it('loads the next page and appends it', async () => {
    mock
      .onGet(LIST_URL)
      .reply((config) =>
        config.params.page === 0
          ? [200, pageOf([comment(1)], { totalElements: 2, last: false })]
          : [200, pageOf([comment(2)], { page: 1, totalElements: 2, last: true })]
      );
    renderSection();
    await screen.findByText('Comment 1');

    await userEvent.setup().click(screen.getByRole('button', { name: 'Load more comments' }));

    expect(await screen.findByText('Comment 2')).toBeInTheDocument();
    expect(screen.getByText('Comment 1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more comments' })).not.toBeInTheDocument();
  });
});

describe('CommentSection – guests', () => {
  it('offers to sign in and shows no form or action buttons', async () => {
    mock.onGet(LIST_URL).reply(200, pageOf([comment(1)]));
    renderSection();

    await screen.findByText('Comment 1');
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(screen.queryByLabelText('Add a comment')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reply' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });
});

describe('CommentSection – while the session is being restored', () => {
  it('shows neither the sign-in prompt nor the form until we know who the user is', async () => {
    useStore.setState({ isAuthenticated: false, isInitialized: false });
    mock.onGet(LIST_URL).reply(200, pageOf([comment(1)]));
    renderSection();

    await screen.findByText('Comment 1');
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Add a comment')).not.toBeInTheDocument();
  });

  it('then shows the form for a restored session, without ever showing the prompt', async () => {
    useStore.setState({ isAuthenticated: false, isInitialized: false });
    mock.onGet(LIST_URL).reply(200, pageOf([comment(1)]));
    renderSection();
    await screen.findByText('Comment 1');

    act(() => signInUser(client, alice));

    expect(await screen.findByLabelText('Add a comment')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
  });

  it('shows the sign-in prompt once the restore found no session', async () => {
    useStore.setState({ isAuthenticated: false, isInitialized: false });
    mock.onGet(LIST_URL).reply(200, pageOf([comment(1)]));
    renderSection();
    await screen.findByText('Comment 1');

    act(() => useStore.getState().setInitialized());

    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument();
  });
});

describe('CommentSection – signed in', () => {
  beforeEach(() => signedIn());

  it('posts a comment with only its content and shows the refreshed list', async () => {
    let created = false;
    mock
      .onGet(LIST_URL)
      .reply(() => [200, pageOf(created ? [comment(1), comment(2)] : [comment(1)])]);
    mock.onPost(LIST_URL).reply(() => {
      created = true;
      return [201, comment(2)];
    });
    renderSection();
    await screen.findByText('Comment 1');
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('Add a comment'), '  A new comment  ');
    await user.click(screen.getByRole('button', { name: 'Post comment' }));

    expect(await screen.findByText('Comment 2')).toBeInTheDocument();
    expect(JSON.parse(mock.history.post[0].data)).toEqual({ content: 'A new comment' });
    expect(screen.getByLabelText('Add a comment')).toHaveValue('');
  });

  it('replies with the id of the parent', async () => {
    mock.onGet(LIST_URL).reply(200, pageOf([comment(7)]));
    mock.onPost(LIST_URL).reply(201, comment(8, { parentId: 7, depth: 1 }));
    renderSection();
    await screen.findByText('Comment 7');
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Reply' }));
    await user.type(screen.getByLabelText('Reply to Alice'), 'A reply');
    await user.click(screen.getByRole('button', { name: 'Post reply' }));

    await waitFor(() => expect(mock.history.post).toHaveLength(1));
    expect(JSON.parse(mock.history.post[0].data)).toEqual({ content: 'A reply', parentId: 7 });
  });

  it('shows the server message when posting fails (for example the depth limit)', async () => {
    mock.onGet(LIST_URL).reply(200, pageOf([comment(1)]));
    mock
      .onPost(LIST_URL)
      .reply(422, { status: 422, detail: 'Maximum comment nesting depth (5) exceeded' });
    renderSection();
    await screen.findByText('Comment 1');
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('Add a comment'), 'Too deep');
    await user.click(screen.getByRole('button', { name: 'Post comment' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Maximum comment nesting depth (5) exceeded'
    );
    expect(screen.getByLabelText('Add a comment')).toHaveValue('Too deep');
  });

  it('shows a fixed message for a server error, never its text', async () => {
    mock.onGet(LIST_URL).reply(200, pageOf([comment(1)]));
    mock.onPost(LIST_URL).reply(500, { status: 500, detail: 'PSQLException at com.devpulse' });
    renderSection();
    await screen.findByText('Comment 1');
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('Add a comment'), 'Hello');
    await user.click(screen.getByRole('button', { name: 'Post comment' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong. Please try again.'
    );
    expect(document.body).not.toHaveTextContent('PSQLException');
  });

  it('shows the same fixed message for a network failure when deleting', async () => {
    mock.onGet(LIST_URL).reply(200, pageOf([comment(1)]));
    mock.onDelete('/forum/comments/1').networkError();
    renderSection();
    await screen.findByText('Comment 1');

    await userEvent.setup().click(screen.getByRole('button', { name: 'Delete' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong. Please try again.'
    );
    expect(document.body).not.toHaveTextContent('Network Error');
  });

  it('deletes an own comment by id, and offers delete only for comments the user may delete', async () => {
    const bobs = comment(2, {
      author: { id: 2, username: 'bob', displayName: 'Bob', avatarUrl: null, role: 'USER' },
    });
    let deleted = false;
    mock.onGet(LIST_URL).reply(() => [200, pageOf(deleted ? [bobs] : [comment(1), bobs])]);
    mock.onDelete('/forum/comments/1').reply(() => {
      deleted = true;
      return [204];
    });
    renderSection();
    await screen.findByText('Comment 1');

    // One Delete button: Alice's own comment. Bob's comment has none.
    const deleteButtons = screen.getAllByRole('button', { name: 'Delete' });
    expect(deleteButtons).toHaveLength(1);
    await userEvent.setup().click(deleteButtons[0]);

    await waitFor(() => expect(screen.queryByText('Comment 1')).not.toBeInTheDocument());
    expect(screen.getByText('Comment 2')).toBeInTheDocument();
    expect(mock.history.delete).toHaveLength(1);
  });

  it('lets a moderator delete anyone’s comment', async () => {
    signedIn({ ...alice, id: 9, username: 'mod', displayName: 'Mod', role: 'MODERATOR' });
    mock.onGet(LIST_URL).reply(200, pageOf([comment(1)]));
    renderSection();
    await screen.findByText('Comment 1');

    expect(
      within(screen.getByRole('list')).getByRole('button', { name: 'Delete' })
    ).toBeInTheDocument();
  });
});

describe('CommentSection – editing an own comment (PWDRZ-193)', () => {
  const mine = () => screen.findByRole('button', { name: 'Edit comment by Alice' });
  const bob = {
    id: 2,
    username: 'bob',
    displayName: 'Bob',
    avatarUrl: null,
    role: 'USER' as const,
  };

  it('sends PATCH with the new text, shows it where the comment was, and posts nothing', async () => {
    mock.onGet(LIST_URL).reply(
      200,
      pageOf([
        comment(1),
        comment(2, {
          content: 'Second',
          replies: [comment(3, { parentId: 2, depth: 1, content: 'A reply' })],
        }),
        comment(4),
      ])
    );
    mock.onPatch('/forum/comments/2').reply(200, {
      ...comment(2, { content: 'Second, corrected', updatedAt: '2026-10-11T08:00:00Z' }),
      replies: [],
    });
    signedIn();
    renderSection();
    const second = (await screen.findByText('Second')).closest('li')!;
    await userEvent.click(
      within(second).getAllByRole('button', { name: 'Edit comment by Alice' })[0]
    );
    await userEvent.type(
      within(second).getByRole('textbox', { name: /^Edit your comment/ }),
      ', corrected'
    );

    await userEvent.click(within(second).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(screen.getByText('Second, corrected')).toBeInTheDocument());
    expect(JSON.parse(mock.history.patch[0].data)).toEqual({ content: 'Second, corrected' });
    // The thread is where it was: the same order, the reply still under its comment, nothing posted.
    const items = screen.getAllByRole('listitem').filter((item) => item.id.startsWith('comment-'));
    expect(items.map((item) => item.id)).toEqual([
      'comment-1',
      'comment-2',
      'comment-3',
      'comment-4',
    ]);
    expect(screen.getByText('A reply')).toBeInTheDocument();
    expect(mock.history.post).toHaveLength(0);
    expect(mock.history.get.filter((call) => call.url === LIST_URL)).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Comments (3 threads)' })).toBeInTheDocument();
  });

  it('keeps the original when it is cancelled, and when saving fails', async () => {
    mock.onGet(LIST_URL).reply(200, pageOf([comment(1)]));
    mock.onPatch('/forum/comments/1').reply(500, { detail: 'PSQLException secret-host' });
    signedIn();
    renderSection();
    await userEvent.click(await mine());
    await userEvent.type(screen.getByRole('textbox', { name: /^Edit your comment/ }), ' extra');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not save your change. Please try again.'
    );
    expect(screen.queryByText(/PSQLException|secret-host/)).toBeNull();
    expect(screen.getByRole('textbox', { name: /^Edit your comment/ })).toHaveValue(
      'Comment 1 extra'
    );

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Comment 1')).toBeInTheDocument();
  });

  it('shows what the server says about a text it rejects', async () => {
    mock.onGet(LIST_URL).reply(200, pageOf([comment(1)]));
    mock.onPatch('/forum/comments/1').reply(400, { detail: 'content must not be blank' });
    signedIn();
    renderSection();
    await userEvent.click(await mine());
    await userEvent.type(screen.getByRole('textbox', { name: /^Edit your comment/ }), '!');

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('content must not be blank');
  });

  it('says the comment can no longer be edited on a 403, and keeps the typed text', async () => {
    mock.onGet(LIST_URL).reply(200, pageOf([comment(1)]));
    mock.onPatch('/forum/comments/1').reply(403, { detail: 'Post is locked' });
    signedIn();
    renderSection();
    await userEvent.click(await mine());
    await userEvent.type(screen.getByRole('textbox', { name: /^Edit your comment/ }), '!');

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This comment can no longer be edited.'
    );
    expect(screen.getByRole('textbox', { name: /^Edit your comment/ })).toHaveValue('Comment 1!');
  });

  it('says the session has ended on a 401, with the text kept, instead of leaving the form silent', async () => {
    mock.onGet(LIST_URL).reply(200, pageOf([comment(1)]));
    mock.onPatch('/forum/comments/1').reply(401, { status: 401 });
    signedIn();
    renderSection();
    await userEvent.click(await mine());
    await userEvent.type(screen.getByRole('textbox', { name: /^Edit your comment/ }), '!');

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your session has ended. Sign in again to save your change.'
    );
    expect(screen.getByRole('textbox', { name: /^Edit your comment/ })).toHaveValue('Comment 1!');
  });

  it('says the comment is gone on a 404 and reads the thread again, which shows it deleted', async () => {
    mock.onGet(LIST_URL).replyOnce(200, pageOf([comment(1)]));
    mock.onPatch('/forum/comments/1').reply(404, { detail: 'Comment not found' });
    signedIn();
    renderSection();
    await userEvent.click(await mine());
    await userEvent.type(screen.getByRole('textbox', { name: /^Edit your comment/ }), '!');
    mock
      .onGet(LIST_URL)
      .reply(200, pageOf([comment(1, { status: 'DELETED', content: null, author: null })]));

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('[comment deleted]')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /^Edit your comment/ })).toBeNull();
    expect(mock.history.get.filter((call) => call.url === LIST_URL)).toHaveLength(2);
  });

  it("offers Edit on own comments only: not on another member's, not to a guest", async () => {
    mock.onGet(LIST_URL).reply(200, pageOf([comment(1), comment(2, { author: bob })]));
    signedIn();
    const { unmount } = renderSection();
    await screen.findByText('Comment 2');

    expect(screen.getAllByRole('button', { name: /^Edit/ })).toHaveLength(1);
    expect(
      within(screen.getByText('Comment 2').closest('li')!).queryByRole('button', { name: /^Edit/ })
    ).toBeNull();
    unmount();

    useStore.setState({ isAuthenticated: false, isInitialized: true });
    client.clear();
    renderSection();
    await screen.findByText('Comment 2');
    expect(screen.queryByRole('button', { name: /^Edit/ })).toBeNull();
  });

  it('offers no Edit on a locked post', async () => {
    mock.onGet(LIST_URL).reply(200, pageOf([comment(1)]));
    signedIn();
    renderSection({ locked: true });
    await screen.findByText('Comment 1');

    expect(screen.queryByRole('button', { name: /^Edit/ })).toBeNull();
  });
});
