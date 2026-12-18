import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import WatchButton from '@/features/post-subscription/WatchButton';
import { apiClient } from '@/shared/api/client/api';
import { invalidateDiscussionState } from '@/shared/api/forum/discussionState';
import { sessionEvents } from '@/shared/auth/sessionEvents';
import { toast } from '@/shared/lib/toast';
import { useStore } from '@/store';
import { SIGNED_OUT, signInUser } from '@/test/session';

/**
 * The thread's notification control (PWDRZ-230, the Figma page "Discussion watching") -> the state
 * and mutation hooks -> the generated operations -> the real ApiClient. Only the network is faked,
 * and it answers as the contract documents: `GET /forum/posts/{slug}/subscription` is `NOT_WATCHING`,
 * `WATCHING` or `MUTED` (401 for a guest, 404 for a discussion that is gone); `PUT` enables
 * notifications and `DELETE` mutes the discussion, each `204` with no body.
 */

vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;
let client: QueryClient;
const URL = '/forum/posts/hello/subscription';

const ALICE = { id: 1, username: 'alice', displayName: 'Alice', role: 'USER', status: 'ACTIVE' };
const BOB = { id: 2, username: 'bob', displayName: 'Bob', role: 'USER', status: 'ACTIVE' };

/** The server keeps the state: a PUT or DELETE is what the next GET returns, as in life. */
let held: 'NOT_WATCHING' | 'WATCHING' | 'MUTED';
function serve(
  initial: typeof held,
  fail: (method: 'put' | 'delete') => [number, unknown] | null = () => null
) {
  held = initial;
  mock.onGet(URL).reply(() => [200, { state: held }]);
  mock.onPut(URL).reply(() => fail('put') ?? ((held = 'WATCHING'), [204]));
  mock.onDelete(URL).reply(() => fail('delete') ?? ((held = 'MUTED'), [204]));
}

function renderControl(user: typeof ALICE | null = ALICE) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (user) signInUser(client, user);
  const view = render(
    <QueryClientProvider client={client}>
      <WatchButton slug="hello" />
    </QueryClientProvider>
  );
  return { client, ...view };
}
const button = (name: string | RegExp) => screen.findByRole('button', { name });
const reads = () => mock.history.get.filter((call) => call.url === URL);

beforeEach(() => {
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  useStore.setState({ ...SIGNED_OUT });
});
afterEach(() => mock.restore());

describe('the three states, in words', () => {
  it('Not watching: offers Watch discussion and says what turns it on', async () => {
    serve('NOT_WATCHING');
    renderControl();

    const watch = await button('Watch discussion');
    expect(
      screen.getByText(
        /get notified about new comments and replies\. commenting, replying or upvoting also turns this on\./i
      )
    ).toBeVisible();
    expect(watch).toHaveAccessibleDescription(/also turns this on/i);
    expect(screen.queryByRole('status')?.textContent ?? '').toBe('');
  });

  it('Watching: says so, and that pressing mutes', async () => {
    serve('WATCHING');
    renderControl();

    const watching = await button('Watching, press to mute');
    expect(watching).toHaveTextContent('Watching');
    expect(
      screen.getByText('You are notified about new comments and replies. Press to mute.')
    ).toBeVisible();
  });

  it('Muted: says so, that votes and comments will not turn it on, and that pressing turns it on', async () => {
    serve('MUTED');
    renderControl();

    const muted = await button('Muted, press to turn notifications on');
    expect(muted).toHaveTextContent('Muted');
    expect(
      screen.getByText(
        'No notifications from this discussion. Comments and votes will not turn them on again.'
      )
    ).toBeVisible();
  });

  it('names the control by what it shows (the visible word starts the name) and has one Tab stop', async () => {
    serve('WATCHING');
    renderControl();
    const user = userEvent.setup();

    const watching = await button('Watching, press to mute');
    await user.tab();
    expect(watching).toHaveFocus();
    await user.tab();
    expect(watching).not.toHaveFocus();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('asks the server once for a signed-in user, and shows a stable placeholder meanwhile', async () => {
    let release: (value: [number, unknown]) => void = () => {};
    mock.onGet(URL).reply(() => new Promise((resolve) => (release = resolve)));
    renderControl();

    expect(
      await screen.findByRole('status', { name: 'Loading notification settings' })
    ).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
    await act(async () => release([200, { state: 'WATCHING' }]));
    expect(await button('Watching, press to mute')).toBeVisible();
    expect(reads()).toHaveLength(1);
  });
});

describe('changing it', () => {
  it('mutes a watched discussion: pending keeps the label and focus, then the server’s state and a status', async () => {
    serve('WATCHING');
    let release: (value: [number, unknown]) => void = () => {};
    mock
      .onDelete(URL)
      .reply(() => new Promise((resolve) => ((held = 'MUTED'), (release = resolve))));
    renderControl();
    const user = userEvent.setup();

    const watching = await button('Watching, press to mute');
    await user.click(watching);
    expect(watching).toHaveFocus();
    expect(watching).toHaveAttribute('aria-disabled', 'true');
    expect(watching).toHaveAttribute('aria-busy', 'true');
    expect(watching).toHaveTextContent('Watching');
    // Further presses while it runs change nothing and send nothing.
    await user.click(watching);
    await user.keyboard('{Enter}');
    expect(mock.history.delete).toHaveLength(1);

    await act(async () => release([204, undefined]));
    const muted = await button('Muted, press to turn notifications on');
    expect(muted).toHaveFocus();
    expect(muted).not.toHaveAttribute('aria-disabled');
    expect(screen.getByRole('status')).toHaveTextContent(
      'Notifications are off for this discussion.'
    );
    expect(mock.history.delete[0].headers?.['X-CSRF-TOKEN']).toBe('csrf');
  });

  it('does not leave the last change’s status up while the next one runs', async () => {
    serve('WATCHING');
    renderControl();
    const user = userEvent.setup();
    await user.click(await button('Watching, press to mute'));
    await screen.findByText('Notifications are off for this discussion.');

    let release: (value: [number, unknown]) => void = () => {};
    mock
      .onPut(URL)
      .reply(() => new Promise((resolve) => ((held = 'WATCHING'), (release = resolve))));
    await user.click(await button('Muted, press to turn notifications on'));

    expect(screen.queryByText('Notifications are off for this discussion.')).toBeNull();
    await act(async () => release([204, undefined]));
    expect(await screen.findByText('Notifications are on for this discussion.')).toBeVisible();
  });

  it('turns notifications on again after a mute, by keyboard, with focus kept', async () => {
    serve('MUTED');
    renderControl();
    const user = userEvent.setup();

    const muted = await button('Muted, press to turn notifications on');
    await user.tab();
    expect(muted).toHaveFocus();
    await user.keyboard('{Enter}');

    const watching = await button('Watching, press to mute');
    expect(watching).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Notifications are on for this discussion.'
    );
    expect(mock.history.put).toHaveLength(1);
  });

  it('moves Not watching to Watching with Space, as the first choice of the user', async () => {
    serve('NOT_WATCHING');
    renderControl();
    const user = userEvent.setup();

    await button('Watch discussion');
    await user.tab();
    await user.keyboard(' ');

    expect(await button('Watching, press to mute')).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Notifications are on for this discussion.'
    );
  });

  it('shows what the server holds, not what was asked: the next read has the last word', async () => {
    serve('MUTED');
    // Another tab muted it again between the PUT and the read that follows.
    mock.onPut(URL).reply(() => [204]);
    renderControl();
    const user = userEvent.setup();

    await user.click(await button('Muted, press to turn notifications on'));
    expect(await button('Muted, press to turn notifications on')).toBeVisible();
    expect(mock.history.put).toHaveLength(1);
  });
});

describe('when it does not work', () => {
  it('Error: says so in fixed words, leaves the state, keeps focus on the button, and Retry tries again', async () => {
    let failures = 1;
    serve('WATCHING', () =>
      failures-- > 0 ? [500, { detail: 'PSQLException secret-host:5432' }] : null
    );
    renderControl();
    const user = userEvent.setup();

    const watching = await button('Watching, press to mute');
    await user.click(watching);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not change notifications. Nothing changed.');
    expect(document.body).not.toHaveTextContent('PSQLException');
    expect(watching).toHaveFocus();
    expect(await button('Watching, press to mute')).toBeVisible();
    expect(toast.error).not.toHaveBeenCalled();

    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await button('Muted, press to turn notifications on')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(mock.history.delete).toHaveLength(2);
  });

  it('Session expired (401): says to sign in again, keeps the state, and links to sign-in', async () => {
    serve('WATCHING', () => [401, {}]);
    renderControl();
    const user = userEvent.setup();

    await user.click(await button('Watching, press to mute'));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'Your session has expired. Sign in again to change notifications.'
    );
    expect(within(alert).getByRole('link', { name: 'Sign in again' })).toHaveAttribute(
      'href',
      '/login'
    );
  });

  it('sends one read for however often Retry is pressed while it runs', async () => {
    let release: (value: [number, unknown]) => void = () => {};
    mock.onGet(URL).replyOnce(500, {});
    mock.onGet(URL).reply(() => new Promise((resolve) => (release = resolve)));
    renderControl();
    const user = userEvent.setup();
    const retry = await within(await screen.findByRole('alert')).findByRole('button', {
      name: 'Retry',
    });

    await user.click(retry);
    await user.click(retry);
    await user.click(retry);
    expect(reads()).toHaveLength(2);

    await act(async () => release([200, { state: 'WATCHING' }]));
    expect(await button('Watching, press to mute')).toBeVisible();
    expect(reads()).toHaveLength(2);
  });

  it('Unavailable (404): no control at all, and a line that says why', async () => {
    mock.onGet(URL).reply(404, {});
    renderControl();

    expect(
      await screen.findByText('Notifications are not available for this discussion.')
    ).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('cannot read the state: says so, and Retry reads it again', async () => {
    mock.onGet(URL).replyOnce(500, {});
    mock.onGet(URL).reply(200, { state: 'WATCHING' });
    renderControl();
    const user = userEvent.setup();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load notification settings.');
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await button('Watching, press to mute')).toBeVisible();
  });
});

describe('an answer for a session that has ended', () => {
  it('shows no status and no failure: nothing was applied, and nobody is told otherwise', async () => {
    serve('WATCHING', () => {
      sessionEvents.advance();
      return null;
    });
    renderControl();
    const user = userEvent.setup();

    await user.click(await button('Watching, press to mute'));
    await waitFor(() => expect(mock.history.delete).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('');
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('a guest', () => {
  it('sees Watch discussion and why it needs a sign-in, and no request is made', async () => {
    renderControl(null);

    const watch = await button('Watch discussion');
    expect(
      screen.getByText('Sign in to get notified about new comments and replies.')
    ).toBeVisible();
    expect(mock.history.get.filter((call) => /subscription/.test(call.url ?? ''))).toEqual([]);
    expect(watch).toBeVisible();
  });

  it('is asked to sign in when pressing it, with focus kept and nothing sent', async () => {
    renderControl(null);
    const user = userEvent.setup();

    const watch = await button('Watch discussion');
    await user.click(watch);

    const prompt = screen.getByRole('group', { name: 'Sign in to watch discussions' });
    expect(within(prompt).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(watch).toHaveFocus();
    expect(watch).toHaveAttribute('aria-expanded', 'true');
    expect(mock.history.put).toHaveLength(0);
    expect(mock.history.get.filter((call) => /subscription/.test(call.url ?? ''))).toEqual([]);
  });
});

describe('automatic watching', () => {
  it('says "You are now watching" when a comment, a reply or an upvote started it, and only then', async () => {
    serve('NOT_WATCHING');
    const { client } = renderControl();
    await button('Watch discussion');

    // The user commented elsewhere on the page: the server now holds WATCHING.
    held = 'WATCHING';
    await act(async () => {
      await invalidateDiscussionState(client);
    });

    expect(await button('Watching, press to mute')).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent(
      'You are now watching this discussion. Press Watching to mute.'
    );
  });

  it('says nothing for a discussion that was already watched when it opened', async () => {
    serve('WATCHING');
    renderControl();
    await button('Watching, press to mute');
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('says nothing when the user pressed Watch discussion themselves (it says it is on)', async () => {
    serve('NOT_WATCHING');
    renderControl();
    const user = userEvent.setup();

    await user.click(await button('Watch discussion'));
    await button('Watching, press to mute');
    expect(screen.getByRole('status')).toHaveTextContent(
      'Notifications are on for this discussion.'
    );
    expect(screen.getByRole('status')).not.toHaveTextContent('You are now watching');
  });

  it('still says so after a press that failed: nothing was changed by the user, so it is the server’s doing', async () => {
    serve('NOT_WATCHING', () => [500, {}]);
    const { client } = renderControl();
    const user = userEvent.setup();
    await user.click(await button('Watch discussion'));
    await screen.findByRole('alert');

    // The user then comments elsewhere on the page: the server starts watching.
    held = 'WATCHING';
    await act(async () => {
      await invalidateDiscussionState(client);
    });

    expect(await button('Watching, press to mute')).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent(
      'You are now watching this discussion. Press Watching to mute.'
    );
  });

  it('says nothing when a mute is lifted elsewhere: that is not starting to watch', async () => {
    serve('MUTED');
    const { client } = renderControl();
    await button('Muted, press to turn notifications on');

    held = 'WATCHING';
    await act(async () => {
      await invalidateDiscussionState(client);
    });

    await button('Watching, press to mute');
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('does not let a mute be undone by a later comment: the state stays MUTED', async () => {
    serve('MUTED');
    const { client } = renderControl();
    await button('Muted, press to turn notifications on');

    // A comment while muted: the server keeps MUTED, and so does the screen.
    await act(async () => {
      await invalidateDiscussionState(client);
    });

    expect(await button('Muted, press to turn notifications on')).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('');
  });
});

describe('before the account is known', () => {
  it('shows the placeholder and asks nothing about the state until the profile is there, then asks once', async () => {
    serve('WATCHING');
    let release: (value: [number, unknown]) => void = () => {};
    mock.onGet('/users/me').reply(() => new Promise((resolve) => (release = resolve)));
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    useStore.setState({ isAuthenticated: true, isInitialized: true });
    render(
      <QueryClientProvider client={client}>
        <WatchButton slug="hello" />
      </QueryClientProvider>
    );

    expect(
      await screen.findByRole('status', { name: 'Loading notification settings' })
    ).toBeVisible();
    expect(reads()).toHaveLength(0);
    await act(async () => release([200, { ...ALICE, email: 'a@example.test' }]));

    expect(await button('Watching, press to mute')).toBeVisible();
    expect(reads()).toHaveLength(1);
  });
});

describe('another account', () => {
  it('never shows the last account’s state to the next: it reads its own', async () => {
    serve('WATCHING');
    const { client } = renderControl();
    await button('Watching, press to mute');

    held = 'MUTED';
    act(() => signInUser(client, BOB));

    expect(await button('Muted, press to turn notifications on')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Watching, press to mute' })).toBeNull();
    await waitFor(() => expect(reads()).toHaveLength(2));
  });

  it('forgets the status line of one account for the next', async () => {
    serve('MUTED');
    const { client } = renderControl();
    const user = userEvent.setup();
    await user.click(await button('Muted, press to turn notifications on'));
    await screen.findByText('Notifications are on for this discussion.');

    act(() => signInUser(client, BOB));

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(''));
  });
});
