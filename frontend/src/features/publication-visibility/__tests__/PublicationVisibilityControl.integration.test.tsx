import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import PublicationVisibilityControl from '@/features/publication-visibility/PublicationVisibilityControl';
import { apiClient } from '@/shared/api/client/api';
import { usePost } from '@/shared/api/forum/usePost';
import type { PostDto } from '@/shared/api/generated/models/postDto.dto';
import { sessionEvents } from '@/shared/auth/sessionEvents';
import { toast } from '@/shared/lib/toast';
import { useStore } from '@/store';
import { SIGNED_OUT, signInUser } from '@/test/session';

/**
 * The owner's withdraw and restore control -> the shared hook -> the generated operation -> the
 * real ApiClient (axios, CSRF, interceptors). Only the network is faked, and it answers as the API
 * documents: `PATCH /forum/posts/{slug}` with `{status}` is 200 with the post, 403 for a locked post
 * or another author, 404 for a post that is gone.
 */

vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;

const POST = {
  id: 5,
  slug: 'hello',
  title: 'Hello thread',
  content: 'Body',
  author: { id: 1, username: 'alice', displayName: 'Alice A.', avatarUrl: null, role: 'USER' },
  category: null,
  commentCount: 4,
  createdAt: '2026-11-18T10:00:00Z',
  updatedAt: '2026-11-18T10:00:00Z',
  lastActivityAt: '2026-11-18T10:00:00Z',
  myVote: null,
  pinned: false,
  status: 'PUBLISHED',
  subscribed: false,
  tags: [],
  viewCount: 10,
  voteScore: 3,
} as PostDto;

/** What the page does: the status comes from the post in the cache, which the hook updates. */
function Harness() {
  const { data } = usePost('hello');
  if (!data) return null;
  return <PublicationVisibilityControl slug={data.slug} status={data.status} />;
}

function renderControl() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  signInUser(client, { ...POST.author, status: 'ACTIVE' });
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <Harness />
      </QueryClientProvider>
    ),
  };
}

const patches = () => mock.history.patch;

/** The server keeps the status: a change is what the next read of the post returns, as in life. */
let stored = POST.status as string;
function serve(
  initial: string,
  patch: (body: { status: string }) => [number, unknown] | null = () => null
) {
  stored = initial;
  mock.onGet('/forum/posts/hello').reply(() => [200, { ...POST, status: stored }]);
  mock.onPatch('/forum/posts/hello').reply((config) => {
    const body = JSON.parse(config.data) as { status: string };
    const refused = patch(body);
    if (refused) return refused;
    stored = body.status;
    return [200, { ...POST, status: stored }];
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  serve('PUBLISHED');
});
afterEach(() => mock.restore());

describe('withdrawing a published post', () => {
  it('offers Withdraw post, and asks first what it does before anything is sent', async () => {
    renderControl();
    const user = userEvent.setup();

    const trigger = await screen.findByRole('button', { name: 'Withdraw post' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await user.click(trigger);

    const dialog = await screen.findByRole('alertdialog', { name: 'Withdraw this post?' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute('aria-controls', dialog.id);
    for (const text of [
      /only you can see/i,
      /not found/i,
      /feed, search, tags and recommendations/i,
      /public statistics/i,
      /your public profile/i,
      /comments, votes and openings are kept/i,
      /restore it at any time/i,
    ]) {
      expect(within(dialog).getByText(text)).toBeVisible();
    }
    expect(patches()).toHaveLength(0);
  });

  it('puts focus on the safe choice, and Escape keeps the post and returns focus to the button', async () => {
    renderControl();
    const user = userEvent.setup();
    const trigger = await screen.findByRole('button', { name: 'Withdraw post' });
    await user.click(trigger);

    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByRole('button', { name: 'Keep published' })).toHaveFocus();
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(trigger).toHaveFocus();
    expect(patches()).toHaveLength(0);
  });

  it('keeps the post when "Keep published" is chosen', async () => {
    renderControl();
    const user = userEvent.setup();
    const trigger = await screen.findByRole('button', { name: 'Withdraw post' });
    await user.click(trigger);
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Keep published' })
    );

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(trigger).toHaveFocus();
    expect(patches()).toHaveLength(0);
  });

  it('withdraws on confirmation: sends the status, announces it, and offers to restore with focus kept', async () => {
    renderControl();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Withdraw post' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Withdraw' })
    );

    expect(await screen.findByRole('button', { name: 'Restore publication' })).toHaveFocus();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(patches()).toHaveLength(1);
    expect(JSON.parse(patches()[0].data)).toEqual({ status: 'DRAFT' });
    expect(patches()[0].headers?.['X-CSRF-TOKEN']).toBe('csrf');
    expect(toast.success).toHaveBeenCalledWith('Post withdrawn. Only you can see it now.');
  });

  it('sends one request however often the button is activated, and keeps focus while it runs', async () => {
    let release: (value: [number, unknown]) => void = () => {};
    mock.onPatch('/forum/posts/hello').reply(() => new Promise((resolve) => (release = resolve)));
    const finish = () => {
      stored = 'DRAFT';
      release([200, { ...POST, status: 'DRAFT' }]);
    };
    renderControl();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Withdraw post' }));
    const dialog = await screen.findByRole('alertdialog');
    const confirm = within(dialog).getByRole('button', { name: 'Withdraw' });
    await user.click(confirm);
    const busy = await within(dialog).findByRole('button', { name: 'Withdrawing…' });
    expect(busy).toHaveAttribute('aria-disabled', 'true');
    expect(busy).toHaveFocus();
    await user.click(busy);
    await user.keyboard('{Enter}');
    expect(patches()).toHaveLength(1);

    await act(async () => finish());
    expect(await screen.findByRole('button', { name: 'Restore publication' })).toBeVisible();
    expect(patches()).toHaveLength(1);
  });
});

describe('while the change is on its way', () => {
  async function pending() {
    let release: (value: [number, unknown]) => void = () => {};
    mock.onPatch('/forum/posts/hello').reply(() => new Promise((resolve) => (release = resolve)));
    renderControl();
    const user = userEvent.setup();
    const trigger = await screen.findByRole('button', { name: 'Withdraw post' });
    await user.click(trigger);
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw' }));
    await within(dialog).findByRole('button', { name: 'Withdrawing…' });
    return { user, trigger, dialog, release };
  }

  it('does not let "Keep published" close the question: the change is already on its way', async () => {
    const { user, dialog, release } = await pending();
    await user.click(within(dialog).getByRole('button', { name: 'Keep published' }));
    expect(screen.getByRole('alertdialog')).toBeVisible();

    // It then fails: the message is in the question the user is still looking at.
    await act(async () => release([500, {}]));
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not withdraw/i);
  });

  it('does not let the button that opened the question close it either', async () => {
    const { user, trigger, dialog } = await pending();
    await user.click(trigger);
    expect(dialog).toBeVisible();
    expect(screen.getByRole('alertdialog')).toBeVisible();
  });

  it('keeps the keyboard where it was when Try again is pressed', async () => {
    let failures = 1;
    serve('PUBLISHED', () => (failures-- > 0 ? [500, {}] : null));
    renderControl();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Withdraw post' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Withdraw' })
    );
    await screen.findByRole('alert');

    await user.tab();
    await user.tab();
    const retry = within(screen.getByRole('alertdialog')).getByRole('button', {
      name: 'Try again',
    });
    expect(retry).toHaveFocus();
    await user.keyboard('{Enter}');
    // The alert is gone, and focus did not fall to the page: it is on the same button.
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    expect(await screen.findByRole('button', { name: 'Restore publication' })).toHaveFocus();
  });
});

describe('when the user does not stay to see it', () => {
  async function startWithdraw() {
    let release: (value: [number, unknown]) => void = () => {};
    mock.onPatch('/forum/posts/hello').reply(() => new Promise((resolve) => (release = resolve)));
    const view = renderControl();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Withdraw post' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Withdraw' })
    );
    await waitFor(() => expect(patches()).toHaveLength(1));
    return { view, release };
  }

  it('still says the post was withdrawn when the page was left meanwhile', async () => {
    const { view, release } = await startWithdraw();
    view.unmount();
    await act(async () => release([200, { ...POST, status: 'DRAFT' }]));
    expect(toast.success).toHaveBeenCalledWith('Post withdrawn. Only you can see it now.');
  });

  it('still says it failed when the page was left meanwhile', async () => {
    const { view, release } = await startWithdraw();
    view.unmount();
    await act(async () => release([500, {}]));
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/could not withdraw/i));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('says nothing either when the session ends just after the server answered', async () => {
    const view = renderControl();
    // The answer is in, and the session ends while the caches are being brought up to date.
    vi.spyOn(view.client, 'cancelQueries').mockImplementationOnce(async () => {
      sessionEvents.advance();
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Withdraw post' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Withdraw' })
    );
    await waitFor(() => expect(patches()).toHaveLength(1));
    await waitFor(() => expect(view.client.isMutating()).toBe(0));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('says nothing to the next account about the last one’s post', async () => {
    const { release } = await startWithdraw();
    sessionEvents.advance();
    await act(async () => release([200, { ...POST, status: 'DRAFT' }]));
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('says nothing about a failure to the next account either', async () => {
    const { release } = await startWithdraw();
    sessionEvents.advance();
    await act(async () => release([500, {}]));
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('restoring a withdrawn post', () => {
  beforeEach(() => {
    mock.reset();
    mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
    serve('DRAFT');
  });

  it('offers Restore publication, says what it does, and publishes again on confirmation', async () => {
    renderControl();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Restore publication' }));

    const dialog = await screen.findByRole('alertdialog', { name: 'Publish this post again?' });
    expect(within(dialog).getByText(/anyone can read it again/i)).toBeVisible();
    expect(within(dialog).getByText(/original date/i)).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Keep withdrawn' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Publish again' }));

    expect(await screen.findByRole('button', { name: 'Withdraw post' })).toHaveFocus();
    expect(JSON.parse(patches()[0].data)).toEqual({ status: 'PUBLISHED' });
    expect(toast.success).toHaveBeenCalledWith('Post published again. Everyone can read it.');
  });
});

describe('when the change fails', () => {
  async function confirmWithdraw() {
    renderControl();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Withdraw post' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Withdraw' })
    );
    return user;
  }

  it('says so in fixed words, keeps the post as it was, keeps the choice open and takes focus', async () => {
    serve('PUBLISHED', () => [500, { detail: 'PSQLException secret-host:5432' }]);
    await confirmWithdraw();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/could not withdraw/i);
    expect(alert).toHaveTextContent(/nothing was changed/i);
    expect(document.body).not.toHaveTextContent('PSQLException');
    expect(alert).toHaveFocus();
    expect(screen.getByRole('alertdialog')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Restore publication' })).toBeNull();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('tries again from the same dialog and succeeds', async () => {
    let failures = 1;
    serve('PUBLISHED', () => (failures-- > 0 ? [500, {}] : null));
    const user = await confirmWithdraw();
    await screen.findByRole('alert');

    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Try again' })
    );
    expect(await screen.findByRole('button', { name: 'Restore publication' })).toHaveFocus();
    expect(patches()).toHaveLength(2);
  });

  it('says a refusal is a refusal (a locked post), and reads the post again to show what it is now', async () => {
    serve('PUBLISHED', () => [403, { detail: 'Post is locked' }]);
    await confirmWithdraw();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/locked|permission/i);
    await waitFor(() =>
      expect(
        mock.history.get.filter((call) => call.url === '/forum/posts/hello').length
      ).toBeGreaterThan(1)
    );
  });

  it('says a post that is gone is gone', async () => {
    serve('PUBLISHED', () => [404, {}]);
    await confirmWithdraw();
    expect(await screen.findByRole('alert')).toHaveTextContent(/no longer/i);
  });
});

describe('who gets the control', () => {
  it.each(['LOCKED', 'DELETED'])('offers nothing on a %s post', async (status) => {
    serve(status);
    renderControl();
    await waitFor(() =>
      expect(mock.history.get.some((call) => call.url === '/forum/posts/hello')).toBe(true)
    );
    expect(screen.queryByRole('button', { name: /withdraw|restore/i })).toBeNull();
  });

  it('renders nothing for a guest even if it is given a published post', async () => {
    useStore.setState({ ...SIGNED_OUT });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <PublicationVisibilityControl slug="hello" status="PUBLISHED" />
      </QueryClientProvider>
    );
    expect(screen.queryByRole('button')).toBeNull();
  });
});
