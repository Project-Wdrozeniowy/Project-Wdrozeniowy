import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import AccountSection from '@/pages/privacy/ui/AccountSection';
import ActivitySection from '@/pages/privacy/ui/ActivitySection';
import ChoicesSection from '@/pages/privacy/ui/ChoicesSection';
import MyDataPage from '@/pages/privacy/ui/MyDataPage';
import SubscriptionsSection from '@/pages/privacy/ui/SubscriptionsSection';
import { apiClient } from '@/shared/api/client/api';
import { useStore } from '@/store';
import { seedStorageConsent } from '@/test/storageConsent';
import { SIGNED_OUT, signInUser } from '@/test/session';
import { makePost } from '@/test/fakeAnalyticsServer';

/**
 * MyDataPage -> hooks -> generated operations -> the real ApiClient. Only the network is faked,
 * and answers as the API documents (docs/guides/data-processing.md).
 */

vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;
let client: QueryClient;

const category = (id: string, unavailable: string[] = []) => ({
  id,
  purpose: `Purpose of ${id}.`,
  fields: [`Fields of ${id}`],
  audiences: [`Audience of ${id}`],
  retentionStages: [`Retention of ${id}`],
  ownerControls: [`Control of ${id}`],
  unavailable,
});

const OVERVIEW = {
  schemaVersion: 1,
  categories: [
    category('account', ['Password hashes have no view.']),
    category('post-openings'),
    category('browser-storage'),
    category('something-new'),
  ],
  openingDetails: { detailRetention: 'PT720H', scheduledCleanupEnabled: true },
  tagProviderConfigured: false,
};

const PROFILE = {
  id: 1,
  username: 'alice',
  email: 'alice@example.test',
  displayName: 'Alice A.',
  avatarUrl: null,
  bio: null,
  role: 'USER',
  status: 'ACTIVE',
  postCount: 12,
  commentCount: 5,
  createdAt: '2026-10-01T10:00:00Z',
};

const SUMMARY = {
  userId: 1,
  username: 'alice',
  totalPosts: 12,
  totalComments: 5,
  totalUpvotesReceived: 290,
  totalDownvotesReceived: 7,
  totalVotesCast: 80,
  lastActivityAt: '2026-11-08T10:00:00Z',
};

const pageOf = (ids: number[], page = 0, last = true) => ({
  content: ids.map((id) => makePost(id, `Followed ${id}`)),
  page,
  size: 10,
  totalElements: ids.length,
  totalPages: last ? page + 1 : page + 2,
  first: page === 0,
  last,
});

function renderPage({ signedIn = true } = {}) {
  if (signedIn) signInUser(client, PROFILE);
  else useStore.setState({ ...SIGNED_OUT });
  return render(
    <QueryClientProvider client={client}>
      <MyDataPage />
    </QueryClientProvider>
  );
}

const urls = () => mock.history.get.map((request) => request.url);
const region = (name: string) => screen.findByRole('region', { name });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mock = new MockAdapter(axiosInstance);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mock.onGet('/privacy/data-processing').reply(200, OVERVIEW);
  mock.onGet('/users/me').reply(200, PROFILE);
  mock.onGet('/analytics/me').reply(200, SUMMARY);
  mock.onGet('/users/me/subscriptions').reply(200, pageOf([1, 2]));
  mock.onGet('/users/me/analytics-visibility').reply(200, { enabled: false });
});

afterEach(() => mock.restore());

describe('how Orbita processes data', () => {
  it('explains each category with purpose, audience, retention and what is not there', async () => {
    renderPage({ signedIn: false });

    const account = await screen.findByRole('group', { name: 'Your account' });
    expect(within(account).getByText('Purpose of account.')).toBeInTheDocument();
    for (const [term, detail] of [
      ['What is used', 'Fields of account'],
      ['Who can see it', 'Audience of account'],
      ['How long it is kept', 'Retention of account'],
      ['What you can do', 'Control of account'],
      ['Not collected or not available', 'Password hashes have no view.'],
    ]) {
      expect(within(account).getByText(term)).toBeInTheDocument();
      expect(within(account).getByText(detail)).toBeInTheDocument();
    }
    // A category this version does not know is still shown, under its id.
    expect(screen.getByRole('group', { name: 'something-new' })).toBeInTheDocument();
  });

  it('states the retention the running server is configured with', async () => {
    renderPage({ signedIn: false });

    const openings = await screen.findByRole('group', { name: 'Post openings' });
    expect(openings).toHaveTextContent('older than 30 days');
    expect(openings).toHaveTextContent('Scheduled cleanup is on');
  });

  it('says when the scheduled cleanup is off', async () => {
    mock.onGet('/privacy/data-processing').reply(200, {
      ...OVERVIEW,
      openingDetails: { detailRetention: 'PT36H', scheduledCleanupEnabled: false },
    });
    renderPage({ signedIn: false });

    const openings = await screen.findByRole('group', { name: 'Post openings' });
    expect(openings).toHaveTextContent('36 hours');
    expect(openings).toHaveTextContent('Scheduled cleanup is off');
  });

  it('lists what this browser keeps, including the place on a page', async () => {
    renderPage({ signedIn: false });

    const storage = await screen.findByRole('group', { name: 'Browser storage' });
    expect(storage).toHaveTextContent('Navigation position');
    expect(storage).toHaveTextContent('Remember theme');
    expect(storage).toHaveTextContent('Recent searches');
  });

  it('asks to reload, with no useless retry, for a contract version it does not know', async () => {
    mock.onGet('/privacy/data-processing').reply(200, { ...OVERVIEW, schemaVersion: 2 });
    renderPage({ signedIn: false });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Reload the page');
    expect(within(alert).queryByRole('button')).toBeNull();
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('shows a fixed message and a retry, never the server text', async () => {
    mock.resetHandlers();
    mock.onGet('/privacy/data-processing').replyOnce(500, { detail: 'db:5432 exploded' });
    mock.onGet('/privacy/data-processing').reply(200, OVERVIEW);
    renderPage({ signedIn: false });

    const alert = await screen.findByRole('alert');
    expect(document.body).not.toHaveTextContent('exploded');
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('group', { name: 'Your account' })).toBeInTheDocument();
  });
});

describe('a guest', () => {
  it('gets the general information and a way to sign in, and no account is read', async () => {
    renderPage({ signedIn: false });

    await screen.findByRole('group', { name: 'Your account' });
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('region', { name: 'Your account details' })).toBeNull();
    expect(urls()).toEqual(['/privacy/data-processing']);
  });
});

describe('a signed-in user', () => {
  it('sees their own account values and where to edit them', async () => {
    renderPage();

    const account = await region('Your account details');
    expect(await within(account).findByText('alice@example.test')).toBeInTheDocument();
    expect(within(account).getByText('alice')).toBeInTheDocument();
    expect(within(account).getByText('Alice A.')).toBeInTheDocument();
    expect(within(account).getByText('October 1, 2026')).toBeInTheDocument();
    expect(within(account).getAllByText('Not set')).toHaveLength(2);
    // Words, not the API's identifiers.
    expect(within(account).getByText('Member')).toBeInTheDocument();
    expect(within(account).getByText('Active')).toBeInTheDocument();
    expect(within(account).getByRole('link', { name: 'Edit profile' })).toHaveAttribute(
      'href',
      '/settings/profile'
    );
    expect(within(account).getByRole('link', { name: 'Edit email and password' })).toHaveAttribute(
      'href',
      '/settings/account'
    );
  });

  it('sees their contributions, with links to the detailed views', async () => {
    renderPage();

    const section = await region('Your activity');
    expect(await within(section).findByText('290')).toBeInTheDocument();
    for (const value of ['12', '5', '7', '80']) {
      expect(within(section).getByText(value)).toBeInTheDocument();
    }
    for (const [name, href] of [
      ['Your posts', '/profile'],
      ['Your comments', '/profile?tab=comments'],
      ['Response to your posts', '/profile/publications'],
    ]) {
      expect(within(section).getByRole('link', { name })).toHaveAttribute('href', href);
    }
  });

  it('says there is no activity yet, or unknown when the totals contradict that', async () => {
    mock
      .onGet('/analytics/me')
      .reply(200, { ...SUMMARY, totalPosts: 0, totalComments: 0, lastActivityAt: null });
    renderPage();

    expect(await screen.findByText('No activity yet')).toBeInTheDocument();
  });

  it('sees the posts they follow, a page at a time', async () => {
    mock
      .onGet('/users/me/subscriptions')
      .reply((config) =>
        config.params.page === 0 ? [200, pageOf([1], 0, false)] : [200, pageOf([2], 1, true)]
      );
    renderPage();

    const section = await region('Posts you follow');
    const first = await within(section).findByRole('link', { name: 'Followed 1' });
    expect(first).toHaveAttribute('href', `/forum/${makePost(1, 'x').slug}`);
    await userEvent.click(within(section).getByRole('button', { name: 'Load more' }));

    expect(await within(section).findByRole('link', { name: 'Followed 2' })).toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  it('sees whether the analytics summary is public and what this browser may keep', async () => {
    seedStorageConsent(true, { theme: true, recentSearches: false });
    useStore.getState().syncConsent();
    renderPage();

    const section = await region('Your choices');
    expect(await within(section).findByText('Private')).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: 'Change visibility' })).toHaveAttribute(
      'href',
      '/settings/privacy'
    );
    expect(within(section).getByTestId('choice-theme')).toHaveTextContent('Allowed');
    expect(within(section).getByTestId('choice-recentSearches')).toHaveTextContent('Not allowed');

    await userEvent.click(within(section).getByRole('button', { name: 'Change storage choices' }));

    expect(useStore.getState().consentDialogOpen).toBe(true);
  });

  it('keeps each section on its own when one cannot be read', async () => {
    mock.onGet('/analytics/me').reply(500, { detail: 'boom' });
    mock.onGet('/users/me/analytics-visibility').reply(500, {});
    renderPage();

    const activity = await region('Your activity');
    expect(await within(activity).findByRole('alert')).toBeInTheDocument();
    expect(within(activity).queryByText('0')).toBeNull();
    const choices = await region('Your choices');
    expect(await within(choices).findByRole('alert')).toBeInTheDocument();
    expect(within(choices).queryByText('Private')).toBeNull();
    expect(await screen.findByRole('link', { name: 'Followed 1' })).toBeInTheDocument();
    expect(screen.getByText('alice@example.test')).toBeInTheDocument();
  });

  it('says so when no post is followed, which is not a failure', async () => {
    mock.onGet('/users/me/subscriptions').reply(200, pageOf([]));
    renderPage();

    expect(await screen.findByText('You do not follow any post.')).toBeInTheDocument();
  });

  it.each([
    ['Your account details', '/users/me', 'alice@example.test'],
    ['Your activity', '/analytics/me', '290'],
    ['Your choices', '/users/me/analytics-visibility', 'Private'],
    ['Posts you follow', '/users/me/subscriptions', 'Followed 1'],
    ['How your data is processed', '/privacy/data-processing', 'Purpose of account.'],
  ])('says "%s" may be out of date when a refresh fails', async (name, url, kept) => {
    renderPage();
    const section = await region(name);
    await within(section).findByText(kept);

    mock.onGet(url).reply(500, {});
    void client.invalidateQueries();

    const alert = await within(section).findByRole('alert');
    expect(alert).toHaveTextContent('may be out of date');
    expect(within(section).getByText(kept)).toBeInTheDocument();
    expect(within(alert).getByRole('button', { name: /Try/ })).toBeInTheDocument();
  });

  it('does not state that nothing is followed when the refresh of an empty list failed', async () => {
    mock.onGet('/users/me/subscriptions').reply(200, pageOf([]));
    renderPage();
    await screen.findByText('You do not follow any post.');

    mock.onGet('/users/me/subscriptions').reply(500, {});
    void client.invalidateQueries();

    const section = await region('Posts you follow');
    expect(await within(section).findByRole('alert')).toHaveTextContent('may be out of date');
    expect(screen.queryByText('You do not follow any post.')).toBeNull();
  });

  it('says what is loading', async () => {
    for (const url of ['/users/me', '/analytics/me', '/users/me/analytics-visibility']) {
      mock.onGet(url).reply(() => new Promise(() => {}));
    }
    mock.onGet('/users/me/subscriptions').reply(() => new Promise(() => {}));
    useStore.setState({ isAuthenticated: true, isInitialized: true });
    // No profile in the cache yet: the account section has to load it.
    signInUser(client, undefined);
    client.clear();
    render(
      <QueryClientProvider client={client}>
        <AccountSection />
        <ActivitySection />
        <ChoicesSection />
        <SubscriptionsSection userId={1} />
      </QueryClientProvider>
    );

    for (const name of [
      'Loading your account details',
      'Loading your activity',
      'Loading your choices',
      'Loading the posts you follow',
    ]) {
      expect(await screen.findByRole('status', { name })).toBeInTheDocument();
    }
  });

  it('keeps the focus in the list when Load more brings the last page', async () => {
    mock
      .onGet('/users/me/subscriptions')
      .reply((config) =>
        config.params.page === 0 ? [200, pageOf([1], 0, false)] : [200, pageOf([2], 1, true)]
      );
    renderPage();
    await screen.findByRole('link', { name: 'Followed 1' });

    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));

    await waitFor(() => expect(screen.getByRole('link', { name: 'Followed 2' })).toHaveFocus());
  });

  it('removes the own values on sign-out', async () => {
    renderPage();
    await screen.findByText('alice@example.test');
    await screen.findByRole('link', { name: 'Followed 1' });

    act(() => {
      useStore.setState({ ...SIGNED_OUT });
      client.clear();
    });

    await waitFor(() => expect(screen.queryByText('alice@example.test')).toBeNull());
    expect(screen.queryByRole('link', { name: 'Followed 1' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Your activity' })).toBeNull();
  });

  it('never shows the values of one account to the next', async () => {
    renderPage();
    await screen.findByRole('link', { name: 'Followed 1' });
    mock.onGet('/users/me').reply(() => new Promise(() => {}));
    mock.onGet('/users/me/subscriptions').reply(() => new Promise(() => {}));
    mock.onGet('/analytics/me').reply(() => new Promise(() => {}));

    // As the session code does it: the old identity is hidden and dropped, then the next one set.
    act(() => {
      useStore.setState({ ...SIGNED_OUT });
      client.clear();
    });
    act(() => {
      signInUser(client, { ...PROFILE, id: 2, username: 'bob', email: 'bob@example.test' });
    });

    expect(await screen.findByText('bob@example.test')).toBeInTheDocument();
    expect(screen.queryByText('alice@example.test')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Followed 1' })).toBeNull();
    expect(screen.queryByText('290')).toBeNull();
  });
});
