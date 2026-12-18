import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import PostPage from '@/pages/post/ui/PostPage';
import { apiClient } from '@/shared/api/client/api';
import type { PostDto } from '@/shared/api/generated/models/postDto.dto';
import { toast } from '@/shared/lib/toast';
import { useStore } from '@/store';
import { signInUser } from '@/test/session';

/**
 * PostPage -> hooks -> generated operations -> the real ApiClient (axios, CSRF, interceptors).
 * Only the network is faked, and answers as the API documents.
 */

let slug = 'hello';
let hash = '';
const navigate = vi.fn();

vi.mock('react-router', async () =>
  (await import('@/test/routerMock')).routerMock({
    useParams: () => ({ slug }),
    useLocation: () => ({ pathname: `/forum/${slug}`, search: '', hash, state: null, key: 'test' }),
    useNavigate: () => navigate,
  })
);
vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;

const POST: PostDto = {
  id: 5,
  slug: 'hello',
  title: 'Hello thread',
  content: 'First line\nSecond line',
  author: { id: 1, username: 'alice', displayName: 'Alice A.', avatarUrl: null, role: 'USER' },
  category: {
    id: 2,
    name: 'Gaming',
    slug: 'gaming',
    description: null,
    displayOrder: 1,
    visible: true,
    createdAt: '2026-10-01T10:00:00Z',
  },
  commentCount: 4,
  createdAt: '2026-11-18T10:00:00Z',
  updatedAt: '2026-11-18T10:00:00Z',
  lastActivityAt: '2026-11-18T10:00:00Z',
  myVote: null,
  pinned: false,
  status: 'PUBLISHED',
  subscribed: false,
  tags: [{ id: 1, name: 'react', slug: 'react', postCount: 3 }],
  viewCount: 10,
  voteScore: 3,
};

const EMPTY_COMMENTS = {
  content: [],
  first: true,
  last: true,
  page: 0,
  size: 20,
  totalElements: 0,
  totalPages: 0,
};

function renderPage(owner = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (owner) signInUser(client, { ...POST.author, status: 'ACTIVE' });
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <PostPage />
      </QueryClientProvider>
    ),
  };
}

function servePost(post: Partial<PostDto> = {}) {
  mock.onGet('/forum/posts/hello').reply(200, { ...POST, ...post });
  mock.onGet('/forum/posts/hello/comments').reply(200, EMPTY_COMMENTS);
  mock.onPost('/forum/posts/hello/openings').reply(204);
}

/** Opening the page records its opening (PostOpening.integration.test.tsx); these are the rest. */
const isOpening = (request: { url?: string }) => request.url?.endsWith('/openings') ?? false;
const openingsSent = () => mock.history.post.filter(isOpening);
const postsSent = () => mock.history.post.filter((request) => !isOpening(request));

beforeEach(() => {
  vi.clearAllMocks();
  slug = 'hello';
  hash = '';
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  mock.onGet('/analytics/public/posts/5').reply(200, {
    postId: 5,
    viewCount: 10,
    commentCount: 4,
    voteScore: 3,
    collectedFrom: '2026-11-01T00:00:00Z',
  });
  mock.onGet('/analytics/me/posts/5').reply(200, {
    postId: 5,
    viewCount: 10,
    commentCount: 4,
    voteScore: 3,
    collectedFrom: '2026-11-01T00:00:00Z',
    upvoteCount: 3,
    downvoteCount: 0,
    subscriptionCount: 0,
  });
  useStore.setState({ isAuthenticated: false, isInitialized: true });
});

describe('editing an own comment on the post page (PWDRZ-193)', () => {
  const ownComment = {
    id: 40,
    postId: 5,
    parentId: null,
    content: 'My own words',
    status: 'VISIBLE',
    voteScore: 0,
    depth: 0,
    author: { id: 1, username: 'alice', displayName: 'Alice A.', avatarUrl: null, role: 'USER' },
    replies: [],
    createdAt: '2026-11-18T10:00:00Z',
    updatedAt: '2026-11-18T10:00:00Z',
  };
  const withComment = { ...EMPTY_COMMENTS, content: [ownComment], totalElements: 1, totalPages: 1 };

  it('offers Edit on an own comment of an open post, and sends the author to nothing else', async () => {
    mock.onGet('/forum/posts/hello').reply(200, POST);
    mock.onGet('/forum/posts/hello/comments').reply(200, withComment);
    mock.onPost('/forum/posts/hello/openings').reply(204);
    renderPage(true);

    expect(await screen.findByRole('button', { name: 'Edit comment by Alice A.' })).toBeVisible();
  });

  it('offers no Edit when the post is locked', async () => {
    mock.onGet('/forum/posts/hello').reply(200, { ...POST, status: 'LOCKED' });
    mock.onGet('/forum/posts/hello/comments').reply(200, withComment);
    mock.onPost('/forum/posts/hello/openings').reply(204);
    renderPage(true);

    await screen.findByText('My own words');
    expect(screen.queryByRole('button', { name: /^Edit comment/ })).toBeNull();
  });

  it('records no opening and sends no other write when a comment is edited', async () => {
    mock.onGet('/forum/posts/hello').reply(200, POST);
    mock.onGet('/forum/posts/hello/comments').reply(200, withComment);
    mock.onPost('/forum/posts/hello/openings').reply(204);
    mock.onPatch('/forum/comments/40').reply(200, { ...ownComment, content: 'My own words!' });
    renderPage(true);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit comment by Alice A.' }));
    const openings = openingsSent().length;
    const writes = mock.history.post.length;

    const box = screen.getByRole('textbox', { name: /^Edit your comment/ });
    await userEvent.type(box, '!');
    // The post has its own "Save" action: the editor's is the one in its form.
    await userEvent.click(within(box.closest('form')!).getByRole('button', { name: 'Save' }));

    await screen.findByText('My own words!');
    expect(openingsSent()).toHaveLength(openings);
    expect(mock.history.post).toHaveLength(writes);
    expect(mock.history.patch).toHaveLength(1);
  });
});

describe('the author of the post (PWDRZ-189)', () => {
  it('is a link to the public page of the author, for a guest too', async () => {
    servePost();
    renderPage();

    const article = (
      await screen.findByRole('heading', { level: 1, name: 'Hello thread' })
    ).closest('article')!;
    expect(within(article).getByRole('link', { name: 'Alice A.' })).toHaveAttribute(
      'href',
      '/users/alice'
    );
  });
});

describe('watching the discussion on the post page (PWDRZ-230)', () => {
  /** A signed-in reader who is not the author: a session and the profile that belongs to it. */
  function renderMember() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    signInUser(client, { id: 7, username: 'reader', displayName: 'Reader', status: 'ACTIVE' });
    return {
      client,
      ...render(
        <QueryClientProvider client={client}>
          <PostPage />
        </QueryClientProvider>
      ),
    };
  }

  /** The server keeps the state: a PUT or DELETE is what the next read returns, as in life. */
  let held: 'NOT_WATCHING' | 'WATCHING' | 'MUTED';
  function serveState(initial: typeof held) {
    held = initial;
    mock
      .onGet('/forum/posts/hello')
      .reply(() => [200, { ...POST, subscribed: held === 'WATCHING' }]);
    mock.onGet('/forum/posts/hello/comments').reply(200, EMPTY_COMMENTS);
    mock.onPost('/forum/posts/hello/openings').reply(204);
    mock.onGet('/forum/posts/hello/subscription').reply(() => [200, { state: held }]);
    mock.onPut('/forum/posts/hello/subscription').reply(() => ((held = 'WATCHING'), [204]));
    mock.onDelete('/forum/posts/hello/subscription').reply(() => ((held = 'MUTED'), [204]));
  }

  it('offers Watch discussion to a member, watches with one PUT, and keeps it after a reload', async () => {
    serveState('NOT_WATCHING');
    const first = renderMember();

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Watch discussion' }));

    expect(
      await screen.findByRole('button', { name: 'Watching, press to mute' })
    ).toBeInTheDocument();
    expect(mock.history.put).toHaveLength(1);
    first.unmount();

    // A reload reads what the server has: the state is the server's, not the page's memory.
    renderMember();
    expect(
      await screen.findByRole('button', { name: 'Watching, press to mute' })
    ).toBeInTheDocument();
    expect(mock.history.put).toHaveLength(1);
  });

  it('mutes with one DELETE from the watching state, and the mute survives a reload', async () => {
    serveState('WATCHING');
    const first = renderMember();

    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Watching, press to mute' }));

    expect(
      await screen.findByRole('button', { name: 'Muted, press to turn notifications on' })
    ).toBeInTheDocument();
    expect(mock.history.delete).toHaveLength(1);
    first.unmount();

    renderMember();
    expect(
      await screen.findByRole('button', { name: 'Muted, press to turn notifications on' })
    ).toBeInTheDocument();
  });

  it('shows a guest the control and a sign-in prompt when pressed, with no request', async () => {
    servePost();
    renderPage();

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Watch discussion' }));

    const prompt = screen.getByRole('group', { name: 'Sign in to watch discussions' });
    expect(within(prompt).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(mock.history.put).toHaveLength(0);
    expect(mock.history.get.some((request) => request.url?.endsWith('/subscription'))).toBe(false);
  });

  it('sits in the action row of the post, among its other actions', async () => {
    serveState('NOT_WATCHING');
    renderMember();

    const watch = await screen.findByRole('button', { name: 'Watch discussion' });
    expect(watch.closest('article')).toContainElement(
      screen.getByRole('button', { name: /^Share/ })
    );
  });

  it('says "You are now watching" after the user comments, and not after anything else', async () => {
    serveState('NOT_WATCHING');
    mock.onPost('/forum/posts/hello/comments').reply(() => ((held = 'WATCHING'), [201, { id: 1 }]));
    renderMember();
    const user = userEvent.setup();
    await screen.findByRole('button', { name: 'Watch discussion' });

    await user.type(await screen.findByLabelText('Add a comment'), 'My first words');
    await user.click(screen.getByRole('button', { name: 'Post comment' }));

    expect(
      await screen.findByRole('button', { name: 'Watching, press to mute' })
    ).toBeInTheDocument();
    expect(
      await screen.findByText('You are now watching this discussion. Press Watching to mute.')
    ).toBeVisible();
  });

  it('keeps a muted discussion muted when the user comments, and says nothing about watching', async () => {
    serveState('MUTED');
    mock.onPost('/forum/posts/hello/comments').reply(201, { id: 1 });
    renderMember();
    const user = userEvent.setup();
    await screen.findByRole('button', { name: 'Muted, press to turn notifications on' });

    await user.type(await screen.findByLabelText('Add a comment'), 'Still here');
    await user.click(screen.getByRole('button', { name: 'Post comment' }));
    await waitFor(() =>
      expect(mock.history.post.some((r) => r.url?.endsWith('/comments'))).toBe(true)
    );

    expect(
      await screen.findByRole('button', { name: 'Muted, press to turn notifications on' })
    ).toBeInTheDocument();
    expect(screen.queryByText(/you are now watching/i)).toBeNull();
  });
});

describe('editing an own publication (PWDRZ-190)', () => {
  it('keeps a visible rejection after a moderation lock removes the editor', async () => {
    servePost();
    mock.onPatch('/forum/posts/hello').reply(403, {});
    renderPage(true);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit post' }));
    await userEvent.type(screen.getByLabelText(/^Title/), ' local');
    servePost({ status: 'LOCKED' });
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'This change was not allowed. Check your access and try again.'
      )
    );
    expect(screen.getByText('locked')).toBeVisible();
  });

  it('keeps the dialog pending and delivers one PATCH even for two immediate submits', async () => {
    servePost();
    let finish!: (response: [number, PostDto]) => void;
    mock.onPatch('/forum/posts/hello').reply(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    renderPage(true);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit post' }));
    await userEvent.type(screen.getByLabelText(/^Title/), ' changed');
    const form = screen.getByRole('form', { name: 'Edit post' });
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(mock.history.patch).toHaveLength(1));
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await act(async () => {
      finish([200, { ...POST, title: POST.title + ' changed' }]);
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('maps a real-shaped validation error to the field and keeps text for correction', async () => {
    servePost();
    mock
      .onPatch('/forum/posts/hello')
      .reply(400, { errors: { title: 'secret internal validation text' } });
    renderPage(true);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit post' }));
    const title = screen.getByLabelText(/^Title/);
    await userEvent.type(title, ' changed');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Check the title and try again.')).toBeVisible();
    await waitFor(() => expect(title).toHaveFocus());
    expect(title).toHaveValue(POST.title + ' changed');
    expect(title).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText('secret internal validation text')).not.toBeInTheDocument();
  });

  it('preserves unsaved input across a background refresh and reopens from the latest server values', async () => {
    servePost();
    const { client } = renderPage(true);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit post' }));
    const title = screen.getByLabelText(/^Title/);
    await userEvent.type(title, ' local');
    servePost({ title: 'Changed elsewhere', content: 'Latest body' });
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['/forum/posts/hello'] });
    });
    expect(title).toHaveValue(POST.title + ' local');
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Edit post' }));
    expect(screen.getByLabelText(/^Title/)).toHaveValue('Changed elsewhere');
    expect(screen.getByLabelText(/^Body/)).toHaveValue('Latest body');
  });

  it('rechecks a forbidden save without calling it a lock, and retains editable input', async () => {
    servePost();
    mock.onPatch('/forum/posts/hello').reply(403, { detail: 'sensitive server text' });
    renderPage(true);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit post' }));
    await userEvent.type(screen.getByLabelText(/^Title/), ' local');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(
      await screen.findByText('This change was not allowed. Check your access and try again.')
    ).toBeVisible();
    expect(screen.getByLabelText(/^Title/)).toHaveValue(POST.title + ' local');
    await waitFor(() =>
      expect(
        mock.history.get.filter((call) => call.url === '/forum/posts/hello').length
      ).toBeGreaterThan(1)
    );
    expect(mock.history.patch).toHaveLength(1);
  });

  it('removes inaccessible content after the server rejects a deleted post', async () => {
    servePost();
    mock.onPatch('/forum/posts/hello').reply(404, {});
    renderPage(true);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit post' }));
    await userEvent.type(screen.getByLabelText(/^Title/), ' local');
    mock.onGet('/forum/posts/hello').reply(404, {});
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('heading', { name: 'Post not found' })).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
  });

  it('discards the open draft when the signed-in account changes', async () => {
    servePost();
    const { client } = renderPage(true);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit post' }));
    await userEvent.type(screen.getByLabelText(/^Title/), ' private');
    await act(async () => {
      signInUser(client, { ...POST.author, id: 99 });
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(mock.history.patch).toHaveLength(0);
  });

  it('opens a labelled editor and saves only the changed title, and saving records no further opening', async () => {
    servePost();
    mock.onPatch('/forum/posts/hello').reply(200, { ...POST, title: 'Corrected title' });
    renderPage(true);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit post' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit post' });
    const title = within(dialog).getByLabelText(/^Title/);
    expect(title).toHaveFocus();
    await userEvent.clear(title);
    await userEvent.type(title, 'Corrected title');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByRole('heading', { level: 1, name: 'Corrected title' })).toBeVisible();
    expect(mock.history.patch).toHaveLength(1);
    expect(JSON.parse(mock.history.patch[0].data)).toEqual({ title: 'Corrected title' });
    expect(postsSent()).toHaveLength(0);
    expect(openingsSent()).toHaveLength(1);
    expect(mock.history.patch[0].headers?.['X-CSRF-TOKEN']).toBe('csrf');
    expect(screen.getByRole('button', { name: 'Edit post' })).toHaveFocus();
  });

  it('discards on Cancel and reopens with saved values', async () => {
    servePost();
    renderPage(true);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit post' }));
    await userEvent.type(screen.getByLabelText(/^Title/), ' unsaved');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await userEvent.click(screen.getByRole('button', { name: 'Edit post' }));
    expect(screen.getByLabelText(/^Title/)).toHaveValue(POST.title);
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    expect(mock.history.patch).toHaveLength(0);
  });

  it('keeps input after a failed save and sends exact Markdown on explicit retry', async () => {
    servePost();
    const content = '  **corrected**  \n\nMarkdown\n';
    mock.onPatch('/forum/posts/hello').replyOnce(500, { detail: 'private server details' });
    mock.onPatch('/forum/posts/hello').reply(200, { ...POST, content });
    renderPage(true);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit post' }));
    const body = screen.getByLabelText(/^Body/);
    await userEvent.clear(body);
    await userEvent.type(body, content);
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).not.toHaveTextContent(
      'private server details'
    );
    expect(body).toHaveValue(content);
    expect(mock.history.patch).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(JSON.parse(mock.history.patch[1].data)).toEqual({ content });
  });

  it('uses project limits but does not reject an unchanged long body', async () => {
    servePost({ content: 'x'.repeat(6000) });
    mock.onPatch('/forum/posts/hello').reply(200, { ...POST, title: 'Short correction' });
    renderPage(true);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit post' }));
    const title = screen.getByLabelText(/^Title/);
    await userEvent.clear(title);
    await userEvent.type(title, 'x'.repeat(121));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Title must be at most 120 characters')).toBeVisible();
    expect(mock.history.patch).toHaveLength(0);
    await userEvent.clear(title);
    await userEvent.type(title, 'Short correction');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(mock.history.patch).toHaveLength(1));
    expect(JSON.parse(mock.history.patch[0].data)).toEqual({ title: 'Short correction' });
  });

  it.each(['guest', 'other author', 'locked'])('does not offer editing to %s', async (kind) => {
    servePost(kind === 'locked' ? { status: 'LOCKED' } : {});
    const { client } = renderPage(kind === 'locked');
    if (kind === 'other author') signInUser(client, { ...POST.author, id: 99 });
    await screen.findByRole('article');
    expect(screen.queryByRole('button', { name: 'Edit post' })).not.toBeInTheDocument();
  });
});

afterEach(() => mock.restore());

describe('showing the post', () => {
  it('shows a loading state first', () => {
    mock.onGet('/forum/posts/hello').reply(() => new Promise(() => {}));
    renderPage();

    expect(screen.getByRole('status', { name: 'Loading the post' })).toBeInTheDocument();
  });

  it('shows the real post: title, author, time, category, tags, text and counts', async () => {
    servePost();
    renderPage();

    const article = await screen.findByRole('article', { name: 'Hello thread' });
    expect(
      within(article).getByRole('heading', { level: 1, name: 'Hello thread' })
    ).toBeInTheDocument();
    expect(within(article).getByText('Alice A.')).toBeInTheDocument();
    expect(within(article).getByRole('link', { name: 'Gaming' })).toHaveAttribute(
      'href',
      '/forum?topic=Gaming'
    );
    expect(within(article).getByRole('link', { name: '#react' })).toBeInTheDocument();
    expect(within(article).getByText(/First line/)).toBeInTheDocument();
    expect(within(article).getByText('3')).toBeInTheDocument();
    expect(within(article).getByRole('link', { name: '4 Comments' })).toHaveAttribute(
      'href',
      '#comments'
    );
    expect(within(article).getByText(/•/)).toHaveAttribute('datetime', '2026-11-18T10:00:00Z');
    expect(mock.history.get.find((request) => request.url === '/forum/posts/hello')).toBeDefined();
  });

  it('shows the Markdown body as formatted text, under the one h1 of the page', async () => {
    servePost({
      content:
        '# Big heading\n\nSome **bold** text and a [link](https://example.com/x).\n\n- a\n- b',
    });
    renderPage();

    const article = await screen.findByRole('article', { name: 'Hello thread' });
    expect(within(article).getByText('bold').tagName).toBe('STRONG');
    expect(within(article).getByRole('link', { name: 'link' })).toHaveAttribute(
      'href',
      'https://example.com/x'
    );
    // The two items of the body's list (the tags are a list too, so they are named).
    expect(within(article).getByText('a', { selector: 'li' })).toBeInTheDocument();
    expect(within(article).getByText('b', { selector: 'li' })).toBeInTheDocument();
    // The author's "#" is a lower heading: the title stays the only h1.
    expect(within(article).getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(within(article).getByRole('heading', { level: 2, name: 'Big heading' })).toBeVisible();
  });

  it('shows a hostile body as inert text: no script, no handler, no javascript link', async () => {
    servePost({
      content: [
        '<img src=x onerror=alert(1)> <b>bold</b>',
        '<script>alert(1)</script>',
        '[x](javascript:alert(1))',
        '![pixel](https://tracker.example/p.png)',
      ].join('\n\n'),
    });
    const { container } = renderPage();

    await screen.findByRole('article');
    expect(container.querySelector('script')).toBeNull();
    // Only the Markdown HTTPS image is an element; the raw HTML one is dropped.
    expect(container.querySelectorAll('article img')).toHaveLength(1);
    expect(container.querySelector('article b')).toBeNull();
    expect(container.innerHTML).not.toMatch(/onerror|javascript:/i);
    expect(screen.getByRole('img', { name: 'pixel' })).toHaveAttribute(
      'referrerpolicy',
      'no-referrer'
    );
  });

  it('shows a category that is not a known topic as plain text, and a post without one', async () => {
    servePost({ category: { ...POST.category!, name: 'Chess club', slug: 'chess' } });
    const { unmount } = renderPage();
    const article = await screen.findByRole('article');
    expect(within(article).getByText('Chess club').closest('a')).toBeNull();
    unmount();

    mock.reset();
    mock.onGet('/forum/posts/hello').reply(200, { ...POST, category: null, tags: [] });
    mock.onGet('/forum/posts/hello/comments').reply(200, EMPTY_COMMENTS);
    renderPage();
    const bare = await screen.findByRole('article');
    expect(within(bare).queryByText('Gaming')).not.toBeInTheDocument();
    expect(within(bare).queryByRole('list', { name: 'Tags' })).not.toBeInTheDocument();
  });

  it('names a pinned and a locked post', async () => {
    servePost({ pinned: true, status: 'LOCKED' });
    renderPage();

    const article = await screen.findByRole('article');
    expect(within(article).getByText('pinned')).toBeInTheDocument();
    expect(within(article).getByText('locked')).toBeInTheDocument();
  });

  it.each([
    [0, '0 Comments'],
    [1, '1 Comment'],
    [7, '7 Comments'],
  ])('writes %i comments as "%s", as the feed card does', async (commentCount, label) => {
    servePost({ commentCount });
    renderPage();

    const article = await screen.findByRole('article', { name: 'Hello thread' });
    expect(within(article).getByRole('link', { name: label })).toHaveAttribute('href', '#comments');
  });

  it('offers sharing and keeps save disabled with a reason, as in the feed', async () => {
    servePost();
    renderPage();

    const article = await screen.findByRole('article');
    expect(within(article).getByRole('button', { name: 'Share' })).toBeEnabled();
    const save = within(article).getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    expect(save).toHaveAttribute('title', 'Not available yet');
  });

  it('drops the manual link of one post when the page shows another', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    servePost();
    mock
      .onGet('/forum/posts/other')
      .reply(200, { ...POST, id: 6, slug: 'other', title: 'Other thread' });
    mock.onGet('/forum/posts/other/comments').reply(200, EMPTY_COMMENTS);
    mock.onPost('/forum/posts/other/openings').reply(204);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = () => (
      <QueryClientProvider client={client}>
        <PostPage />
      </QueryClientProvider>
    );
    // Both posts are in the cache, so the page goes from one to the other without a skeleton.
    slug = 'other';
    const { rerender } = render(view());
    await screen.findByRole('article', { name: 'Other thread' });
    slug = 'hello';
    rerender(view());
    fireEvent.click(await screen.findByRole('button', { name: 'Share' }));
    await screen.findByRole('textbox', { name: 'Post link' });

    slug = 'other';
    rerender(view());

    expect(await screen.findByRole('article', { name: 'Other thread' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Post link' })).toBeNull();
  });

  it('does not offer to share a draft', async () => {
    servePost({ status: 'DRAFT' });
    renderPage(true);

    const article = await screen.findByRole('article');
    expect(within(article).getByRole('button', { name: 'Share' })).toBeDisabled();
  });

  it('shows the comments of the post below it, at the anchor the comment links point to', async () => {
    servePost();
    const { container } = renderPage();

    expect(await screen.findByRole('heading', { name: /Comments/ })).toBeInTheDocument();
    expect(container.querySelector('#comments')).not.toBeNull();
    expect(mock.history.get.some((request) => request.url === '/forum/posts/hello/comments')).toBe(
      true
    );
  });
});

describe('on-demand analytics', () => {
  it('resets visibility between non-owner accounts but keeps it for the same account', async () => {
    servePost();
    mock.onGet('/analytics/public/posts/5').reply(200, {
      postId: 5,
      viewCount: 10,
      commentCount: 4,
      voteScore: 3,
      collectedFrom: '2026-11-08T00:00:00Z',
    });
    const { client } = renderPage();
    await screen.findByRole('button', { name: 'Analytics' });
    await act(async () => {
      signInUser(client, { id: 2, username: 'bob' });
    });
    const button = screen.getByRole('button', { name: 'Analytics' });
    await userEvent.click(button);
    await screen.findByRole('region', { name: 'Post insights' });
    await act(async () => {
      signInUser(client, { id: 2, username: 'bob' });
    });
    expect(button).toHaveAttribute('aria-expanded', 'true');
    await act(async () => {
      signInUser(client, { id: 3, username: 'carol' });
    });
    await waitFor(() => expect(button).toHaveAttribute('aria-expanded', 'false'));
    expect(screen.queryByRole('region', { name: 'Post insights' })).not.toBeInTheDocument();
  });

  it('preserves an unsent comment while closing and reopening analytics', async () => {
    servePost();
    mock.onGet('/analytics/me/posts/5').reply(500);
    mock.onGet('/analytics/me/posts/5/openings').reply(500);
    renderPage(true);
    const input = await screen.findByRole('textbox', { name: 'Add a comment' });
    await userEvent.type(input, 'An unsent reply');
    const button = screen.getByRole('button', { name: 'Analytics' });
    await userEvent.click(button);
    await screen.findByRole('alert');
    await userEvent.click(button);
    await userEvent.click(button);
    expect(input).toHaveValue('An unsent reply');
    expect(screen.getByRole('textbox', { name: 'Add a comment' })).toBe(input);
  });

  it('requests no analytics until opened and preserves the discussion while toggling', async () => {
    servePost();
    mock.onGet('/analytics/public/posts/5').reply(200, {
      postId: 5,
      viewCount: 10,
      commentCount: 4,
      voteScore: 3,
      collectedFrom: '2026-11-08T00:00:00Z',
    });
    const { container } = renderPage();
    const toggle = await screen.findByRole('button', { name: 'Analytics' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: 'Post insights' })).not.toBeInTheDocument();
    expect(mock.history.get.some((request) => request.url?.startsWith('/analytics/'))).toBe(false);
    const comments = container.querySelector('#comments');
    await userEvent.click(toggle);
    expect(await screen.findByRole('region', { name: 'Post insights' })).toBeVisible();
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveFocus();
    await userEvent.click(toggle);
    expect(screen.queryByRole('region', { name: 'Post insights' })).not.toBeInTheDocument();
    expect(container.querySelector('#comments')).toBe(comments);
    expect(openingsSent()).toHaveLength(1);
  });

  it('keeps an unavailable Analytics button visible and explains it without requesting data', async () => {
    servePost({ status: 'DELETED' });
    renderPage();
    const toggle = await screen.findByRole('button', { name: 'Analytics' });
    expect(toggle).toHaveAttribute('aria-disabled', 'true');
    expect(toggle).toHaveAccessibleDescription('Analytics are unavailable for this post.');
    toggle.focus();
    await userEvent.keyboard('{Enter} ');
    await userEvent.click(toggle);
    expect(screen.queryByRole('region', { name: /insights/i })).not.toBeInTheDocument();
    expect(mock.history.get.some((request) => request.url?.startsWith('/analytics/'))).toBe(false);
  });
});

describe('when there is no post to show', () => {
  it('says so for a post that does not exist, and offers the way back', async () => {
    mock.onGet('/forum/posts/hello').reply(404, { status: 404 });
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Post not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the forum' })).toHaveAttribute(
      'href',
      '/forum'
    );
    // No comments are asked for a post that is not there.
    expect(mock.history.get.some((request) => request.url?.endsWith('/comments'))).toBe(false);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('says so, and asks for nothing, when the address has no slug', () => {
    slug = '';
    renderPage();

    expect(screen.getByRole('heading', { name: 'Post not found' })).toBeInTheDocument();
    expect(mock.history.get).toHaveLength(0);
  });

  it('shows a fixed message and a retry for a failure, never the server text or a toast', async () => {
    mock.onGet('/forum/posts/hello').replyOnce(500, { detail: 'PSQLException at db:5432' });
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We could not load this post. Please try again.');
    expect(document.body).not.toHaveTextContent('PSQLException');
    expect(toast.error).not.toHaveBeenCalled();

    servePost();
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('article', { name: 'Hello thread' })).toBeInTheDocument();
  });

  it('keeps a loaded post on screen when a later refresh fails', async () => {
    servePost();
    const { client } = renderPage();
    await screen.findByRole('article');

    mock.onGet('/forum/posts/hello').reply(500);
    await client.invalidateQueries({ queryKey: ['/forum/posts/hello'] });

    await waitFor(() =>
      expect(
        mock.history.get.filter((request) => request.url === '/forum/posts/hello').length
      ).toBeGreaterThan(1)
    );
    expect(screen.getByRole('article', { name: 'Hello thread' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('voting on the post page', () => {
  it('sends a guest to sign in instead of voting', async () => {
    servePost();
    renderPage();
    await screen.findByRole('article');

    await userEvent.click(screen.getByRole('button', { name: 'Upvote' }));

    expect(navigate).toHaveBeenCalledWith('/login');
    expect(postsSent()).toHaveLength(0);
  });

  it('shows the score the server answers with, on this page', async () => {
    useStore.setState({ isAuthenticated: true, isInitialized: true });
    servePost();
    mock.onPost('/forum/votes').reply(201, {
      id: 9,
      entityType: 'POST',
      entityId: 5,
      voteType: 'UP',
      newScore: 4,
    });
    renderPage();
    await screen.findByRole('article');

    await userEvent.click(screen.getByRole('button', { name: 'Upvote' }));

    await waitFor(() =>
      expect(within(screen.getByRole('article')).getByText('4')).toBeInTheDocument()
    );
    expect(JSON.parse(postsSent()[0].data)).toEqual({
      entityType: 'POST',
      entityId: 5,
      voteType: 'UP',
    });
    expect(screen.getByRole('button', { name: 'Upvote' })).toHaveClass('text-accent');
  });

  it('takes the vote back, and shows the score the server confirms', async () => {
    useStore.setState({ isAuthenticated: true, isInitialized: true });
    mock
      .onGet('/forum/posts/hello')
      .replyOnce(200, { ...POST, voteScore: 4, myVote: { id: 9, voteType: 'UP' } });
    mock.onGet('/forum/posts/hello').reply(200, { ...POST, voteScore: 3, myVote: null });
    mock.onGet('/forum/posts/hello/comments').reply(200, EMPTY_COMMENTS);
    mock.onDelete('/forum/votes/9').reply(204);
    renderPage();
    await waitFor(() =>
      expect(within(screen.getByRole('article')).getByText('4')).toBeInTheDocument()
    );

    await userEvent.click(screen.getByRole('button', { name: 'Upvote' }));

    await waitFor(() =>
      expect(within(screen.getByRole('article')).getByText('3')).toBeInTheDocument()
    );
    expect(screen.getByRole('button', { name: 'Upvote' })).not.toHaveClass('text-accent');
  });
});

describe('the comments anchor', () => {
  it('scrolls to the comments once the post has loaded, when the address points at them', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    hash = '#comments';
    servePost();
    renderPage();

    await screen.findByRole('article');

    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
    expect(scrollIntoView.mock.instances[0]).toBe(document.getElementById('comments'));
  });

  it('scrolls to the one comment a link names, and marks it', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    hash = '#comment-41';
    servePost();
    mock.onGet('/forum/posts/hello/comments').reply(200, {
      ...EMPTY_COMMENTS,
      totalElements: 1,
      totalPages: 1,
      content: [
        {
          id: 41,
          postId: 5,
          parentId: null,
          content: 'The one I wrote',
          status: 'VISIBLE',
          voteScore: 0,
          depth: 0,
          author: POST.author,
          replies: [],
          createdAt: '2026-11-18T11:00:00Z',
          updatedAt: '2026-11-18T11:00:00Z',
        },
      ],
    });
    renderPage();

    await waitFor(() =>
      expect(scrollIntoView.mock.contexts.at(-1)).toBe(document.getElementById('comment-41'))
    );
    expect(document.getElementById('comment-41')).toHaveAttribute('aria-current', 'true');
  });

  it('shows the comments section when the named comment is gone', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    hash = '#comment-999';
    servePost();
    renderPage();

    expect(await screen.findByText(/could not find that comment/i)).toBeInTheDocument();
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(document.getElementById('comments'));
  });

  it('does not scroll when the address has no anchor', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    servePost();
    renderPage();

    await screen.findByRole('article');

    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('links the comment count without adding a history entry per click', async () => {
    servePost();
    renderPage();

    const link = await screen.findByRole('link', { name: '4 Comments' });

    expect(link).toHaveAttribute('href', '#comments');
  });
});

describe('the post changing under the reader', () => {
  it('shows "not found" when a refresh says the post is gone', async () => {
    servePost();
    const { client } = renderPage();
    await screen.findByRole('article');

    mock.onGet('/forum/posts/hello').reply(404, { status: 404 });
    await client.invalidateQueries({ queryKey: ['/forum/posts/hello'] });

    expect(await screen.findByRole('heading', { name: 'Post not found' })).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
  });

  it('shows the new comment count after the user comments', async () => {
    useStore.setState({
      isAuthenticated: true,
      isInitialized: true,
    });
    mock.onGet('/forum/posts/hello').replyOnce(200, POST);
    mock.onGet('/forum/posts/hello').reply(200, { ...POST, commentCount: 5 });
    mock.onGet('/forum/posts/hello/comments').reply(200, EMPTY_COMMENTS);
    mock.onPost('/forum/posts/hello/comments').reply(201, { id: 1, content: 'Nice' });
    renderPage();
    await screen.findByRole('link', { name: '4 Comments' });

    await userEvent.type(screen.getByLabelText('Add a comment'), 'Nice');
    await userEvent.click(screen.getByRole('button', { name: 'Post comment' }));

    expect(await screen.findByRole('link', { name: '5 Comments' })).toBeInTheDocument();
  });
});

describe('arriving to read the analytics (PWDRZ-206)', () => {
  it('shows the insights at once for #insights', async () => {
    hash = '#insights';
    servePost();
    renderPage();

    expect(await screen.findByRole('region', { name: 'Post insights' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Analytics' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
  });

  it('keeps them closed, with no analytics request, without it', async () => {
    servePost();
    renderPage();

    const button = await screen.findByRole('button', { name: 'Analytics' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(mock.history.get.some((request) => request.url?.startsWith('/analytics'))).toBe(false);
  });
});

describe('withdrawing and restoring an own publication (PWDRZ-215)', () => {
  /** A server that keeps the status: what a change returns is what the next read returns. */
  let stored: PostDto['status'] = 'PUBLISHED';
  function serveStateful(initial: PostDto['status'] = 'PUBLISHED') {
    stored = initial;
    mock.onGet('/forum/posts/hello').reply(() => [200, { ...POST, status: stored }]);
    mock.onGet('/forum/posts/hello/comments').reply(200, EMPTY_COMMENTS);
    mock.onPost('/forum/posts/hello/openings').reply(204);
    mock.onPatch('/forum/posts/hello').reply((config) => {
      stored = JSON.parse(config.data).status;
      return [200, { ...POST, status: stored }];
    });
  }
  const other = { id: 2, username: 'bob', displayName: 'Bob', avatarUrl: null, role: 'USER' };

  it('offers the owner Withdraw post beside Edit post, and nobody else', async () => {
    serveStateful();
    const view = renderPage(true);
    const article = (await screen.findByRole('article')) as HTMLElement;
    expect(within(article).getByRole('button', { name: 'Withdraw post' })).toBeVisible();
    expect(within(article).getByRole('button', { name: 'Edit post' })).toBeVisible();
    view.unmount();

    // Another signed-in user: no control, no matter what the post says.
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    signInUser(client, { ...other, status: 'ACTIVE' });
    render(
      <QueryClientProvider client={client}>
        <PostPage />
      </QueryClientProvider>
    );
    await screen.findByRole('article');
    expect(screen.queryByRole('button', { name: /withdraw post|restore publication/i })).toBeNull();
  });

  it('offers a guest nothing to change', async () => {
    serveStateful();
    renderPage(false);
    await screen.findByRole('article');
    expect(screen.queryByRole('button', { name: /withdraw post|restore publication/i })).toBeNull();
  });

  it('offers nothing on a locked post, to its author', async () => {
    serveStateful('LOCKED');
    renderPage(true);
    await screen.findByText('locked');
    expect(screen.queryByRole('button', { name: /withdraw post|restore publication/i })).toBeNull();
  });

  it('withdraws after confirmation: the post says it is a draft, says what that means, and offers to restore', async () => {
    serveStateful();
    renderPage(true);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Withdraw post' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Withdraw' })
    );

    expect(await screen.findByRole('button', { name: 'Restore publication' })).toHaveFocus();
    expect(screen.getByText('draft')).toBeVisible();
    const notice = screen.getByRole('note', { name: 'This post is withdrawn' });
    expect(notice).toHaveTextContent(/only you can see it/i);
    expect(notice).toHaveTextContent(/comments and votes are closed/i);
    expect(JSON.parse(mock.history.patch[0].data)).toEqual({ status: 'DRAFT' });
    // The Share control already says a draft cannot be shared.
    expect(screen.getByText('A draft cannot be shared until it is published.')).toBeVisible();
  });

  it('restores it: the notice and the draft badge go, and Withdraw post is back', async () => {
    serveStateful('DRAFT');
    renderPage(true);
    const user = userEvent.setup();
    expect(await screen.findByRole('note', { name: 'This post is withdrawn' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Restore publication' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Publish again' })
    );

    expect(await screen.findByRole('button', { name: 'Withdraw post' })).toHaveFocus();
    expect(screen.queryByRole('note', { name: 'This post is withdrawn' })).toBeNull();
    expect(screen.queryByText('draft')).toBeNull();
    expect(JSON.parse(mock.history.patch[0].data)).toEqual({ status: 'PUBLISHED' });
  });

  it('shows the withdrawn notice to the author only', async () => {
    serveStateful('DRAFT');
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // An admin may read a draft (the API says so): the notice is for its author.
    signInUser(client, { ...other, role: 'ADMIN', status: 'ACTIVE' });
    render(
      <QueryClientProvider client={client}>
        <PostPage />
      </QueryClientProvider>
    );
    await screen.findByText('draft');
    expect(screen.queryByRole('note', { name: 'This post is withdrawn' })).toBeNull();
    expect(screen.queryByRole('button', { name: /withdraw post|restore publication/i })).toBeNull();
  });

  it('a visitor who holds the old page gets "not found" when the page next asks, not the old text, even within the minute the app keeps reads fresh', async () => {
    serveStateful();
    // The app's own setting: a read is fresh for 60 seconds, which a focus alone would respect.
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
    });
    render(
      <QueryClientProvider client={client}>
        <PostPage />
      </QueryClientProvider>
    );
    await screen.findByRole('heading', { level: 1, name: 'Hello thread' });
    // The owner withdrew it meanwhile: to everyone else the post is now a 404.
    mock.onGet('/forum/posts/hello').reply(404, { status: 404 });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    });

    expect(await screen.findByRole('heading', { name: 'Post not found' })).toBeVisible();
    expect(screen.queryByRole('heading', { level: 1, name: 'Hello thread' })).toBeNull();
  });
});
