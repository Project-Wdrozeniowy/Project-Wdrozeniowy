import { transferableAbortController } from 'node:util';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { vi } from 'vitest';
import AuthorPage from '@/pages/author/ui/AuthorPage';
import { getPublicProfileQueryKey } from '@/shared/api/generated/orbita.api';
import { apiClient } from '@/shared/api/client/api';
import type { UserProfileDto } from '@/shared/api/generated/models/userProfileDto.dto';
import { useStore } from '@/store';
import { makePost } from '@/test/fakeAnalyticsServer';
import { SIGNED_OUT, signInUser } from '@/test/session';

/**
 * The owner's published summary on the public author page (PWDRZ-212), through the real router (the
 * address, Back, the history), the real hooks and the real ApiClient. Only the network is faked, and
 * it answers as the contract documents: `GET /analytics/public/profiles/{username}/summary` is `200`
 * for a published profile and the SAME `404` for a private, a missing and an inactive one.
 */

vi.unmock('react-router');
vi.stubGlobal('AbortController', transferableAbortController().constructor);
afterAll(() => vi.unstubAllGlobals());
vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;

const profile = (username: string, displayName: string): UserProfileDto => ({
  id: username === 'alice' ? 1 : 2,
  username,
  displayName,
  avatarUrl: null,
  bio: null,
  role: 'USER',
  status: 'ACTIVE',
  postCount: 3,
  commentCount: 5,
  createdAt: '2026-10-01T10:00:00.000Z',
});

const SEVEN = {
  period: '7d',
  windowStart: '2026-03-02T00:00:00Z',
  windowEnd: '2026-03-08T14:30:38.222Z',
  generatedAt: '2026-03-08T14:30:38.222Z',
  postCount: 4,
  commentCount: 17,
};
const THIRTY = {
  period: '30d',
  windowStart: '2026-02-07T00:00:00Z',
  windowEnd: '2026-03-08T14:30:38.222Z',
  generatedAt: '2026-03-08T14:30:38.222Z',
  postCount: 11,
  commentCount: 63,
};
const SUMMARY = '/analytics/public/profiles/alice/summary';
const SEVEN_DAYS = 'Mar 2 – Mar 8, 2026 · UTC. Today is partial, counted up to 14:30 UTC.';
const THIRTY_DAYS = 'Feb 7 – Mar 8, 2026 · UTC. Today is partial, counted up to 14:30 UTC.';

const page = (ids: number[]) => ({
  content: ids.map((id) => makePost(id, `Post ${id}`)),
  page: 0,
  size: 10,
  totalElements: ids.length,
  totalPages: 1,
  first: true,
  last: true,
});

function setUp() {
  mock.onGet('/users/alice').reply(200, profile('alice', 'Alice A.'));
  mock.onGet('/users/bob').reply(200, profile('bob', 'Bob B.'));
  mock.onGet('/forum/posts').reply(200, page([1, 2]));
}
const summaryReads = () => mock.history.get.filter((call) => /\/summary$/.test(call.url ?? ''));
const address = (router: ReturnType<typeof createMemoryRouter>) =>
  router.state.location.pathname + router.state.location.search;

function renderAt(
  path: string,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  entries: string[] = [path]
) {
  const router = createMemoryRouter(
    [
      { path: '/users/:username', element: <AuthorPage /> },
      { path: '/forum', element: <p>Forum</p> },
    ],
    { initialEntries: entries, initialIndex: entries.length - 1 }
  );
  const view = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  return { router, client, ...view };
}
const card = () => screen.findByRole('region', { name: 'Activity summary' });

beforeEach(() => {
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  useStore.setState({ ...SIGNED_OUT });
});
afterEach(() => mock.restore());

describe('the published summary, for a guest', () => {
  it('shows the two counts as terms and values, the exact window and what the counts mean', async () => {
    setUp();
    mock.onGet(SUMMARY).reply(200, SEVEN);
    renderAt('/users/alice');

    const region = await card();
    expect(within(region).getByRole('heading', { name: 'Activity summary' })).toBeVisible();
    expect(await within(region).findByText(SEVEN_DAYS)).toBeVisible();
    expect(within(region).getByText('Public')).toBeVisible();
    const terms = Array.from(region.querySelectorAll('dt')).map((term) => term.textContent);
    const values = Array.from(region.querySelectorAll('dd')).map((value) => value.textContent);
    expect(terms).toEqual(['Posts', 'Comments']);
    expect(values).toEqual(['4', '17']);
    expect(
      within(region).getByText('Public posts and visible comments made in this period.')
    ).toBeVisible();
    expect(
      within(region).getByText(
        'Counts include only posts and comments that are public now, so they can change later.'
      )
    ).toBeVisible();
    expect(summaryReads()[0].params).toEqual({ period: '7d' });
  });

  it('has a Period radio group, seven days chosen, and no chart', async () => {
    setUp();
    mock.onGet(SUMMARY).reply(200, SEVEN);
    renderAt('/users/alice');

    const region = await card();
    const group = await within(region).findByRole('group', { name: 'Period' });
    expect(within(group).getByRole('radio', { name: '7 days' })).toBeChecked();
    expect(within(group).getByRole('radio', { name: '30 days' })).not.toBeChecked();
    expect(region.querySelector('svg[role="img"], canvas, table')).toBeNull();
  });

  it('asks for thirty days when it is chosen and puts it in the address without adding a history entry', async () => {
    setUp();
    mock.onGet(SUMMARY, { params: { period: '7d' } }).reply(200, SEVEN);
    mock.onGet(SUMMARY, { params: { period: '30d' } }).reply(200, THIRTY);
    const { router } = renderAt('/users/alice', undefined, ['/forum', '/users/alice']);
    const user = userEvent.setup();

    const region = await card();
    await user.click(await within(region).findByRole('radio', { name: '30 days' }));
    expect(await within(region).findByText(THIRTY_DAYS)).toBeVisible();
    expect(Array.from(region.querySelectorAll('dd')).map((value) => value.textContent)).toEqual([
      '11',
      '63',
    ]);
    expect(address(router)).toBe('/users/alice?period=30d');

    // Seven days is the default: choosing it again leaves no parameter in the address.
    await user.click(within(region).getByRole('radio', { name: '7 days' }));
    expect(await within(region).findByText(SEVEN_DAYS)).toBeVisible();
    expect(address(router)).toBe('/users/alice');

    // The period is state of the page, not a place: Back leaves the page, not the choice.
    await act(() => router.navigate(-1));
    expect(address(router)).toBe('/forum');
  });

  it('opens on the period in the address after a direct visit or a reload', async () => {
    setUp();
    mock.onGet(SUMMARY).reply((config) => [200, config.params.period === '30d' ? THIRTY : SEVEN]);
    renderAt('/users/alice?period=30d');

    const region = await card();
    expect(await within(region).findByText(THIRTY_DAYS)).toBeVisible();
    expect(within(region).getByRole('radio', { name: '30 days' })).toBeChecked();
    expect(summaryReads()[0].params).toEqual({ period: '30d' });
  });

  it('keeps the control and the figures on screen while the other period loads', async () => {
    setUp();
    mock.onGet(SUMMARY, { params: { period: '7d' } }).reply(200, SEVEN);
    mock.onGet(SUMMARY, { params: { period: '30d' } }).reply(() => new Promise(() => {}));
    renderAt('/users/alice');
    const user = userEvent.setup();

    const region = await card();
    await within(region).findByText(SEVEN_DAYS);
    await user.click(within(region).getByRole('radio', { name: '30 days' }));
    const radio = within(region).getByRole('radio', { name: '30 days' });
    expect(radio).toBeChecked();
    expect(radio).toHaveFocus();
    expect(region.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('shows a measured zero as 0, not as missing, with its own words', async () => {
    setUp();
    mock.onGet(SUMMARY).reply(200, { ...SEVEN, postCount: 0, commentCount: 0 });
    renderAt('/users/alice');

    const region = await card();
    expect(
      await within(region).findByText('No public posts or comments in this period.')
    ).toBeVisible();
    expect(Array.from(region.querySelectorAll('dd')).map((value) => value.textContent)).toEqual([
      '0',
      '0',
    ]);
    expect(within(region).queryByText(/not available/i)).toBeNull();
  });

  it('calls only both zeros empty: one zero beside a count is a count', async () => {
    setUp();
    mock.onGet(SUMMARY).reply(200, { ...SEVEN, postCount: 0, commentCount: 5 });
    renderAt('/users/alice');

    const region = await card();
    await within(region).findByText(SEVEN_DAYS);
    expect(Array.from(region.querySelectorAll('dd')).map((value) => value.textContent)).toEqual([
      '0',
      '5',
    ]);
    expect(within(region).queryByText('No public posts or comments in this period.')).toBeNull();
  });

  it('says the same neutral thing for every 404, keeps the posts and shows no badge', async () => {
    setUp();
    mock
      .onGet(SUMMARY)
      .reply(404, { status: 404, detail: 'Public profile analytics summary unavailable' });
    renderAt('/users/alice');

    const region = await card();
    expect(
      await within(region).findByText('Activity summary is not available for this profile.')
    ).toBeVisible();
    expect(within(region).queryByText('Public')).toBeNull();
    expect(within(region).queryByRole('radio')).toBeNull();
    expect(region.querySelector('dl')).toBeNull();
    // No server text, and the ordinary public posts are still there.
    expect(screen.queryByText(/Public profile analytics summary unavailable/)).toBeNull();
    expect(
      await within(await screen.findByRole('region', { name: 'Posts by Alice A.' })).findByRole(
        'link',
        { name: 'Post 1' }
      )
    ).toBeVisible();
  });

  it('asks for nothing that belongs to the owner alone', async () => {
    setUp();
    mock.onGet(SUMMARY).reply(200, SEVEN);
    renderAt('/users/alice');
    await card();
    await screen.findByText(SEVEN_DAYS);

    const urls = mock.history.get.map((call) => call.url ?? '');
    expect(
      urls.filter((url) => /\/me($|\/)|analytics-visibility|\/analytics\/me/.test(url))
    ).toEqual([]);
  });
});

describe('failures and recovery', () => {
  it('shows a loading state with a polite announcement, then the figures', async () => {
    setUp();
    let release: (value: [number, unknown]) => void = () => {};
    mock.onGet(SUMMARY).reply(() => new Promise((resolve) => (release = resolve)));
    renderAt('/users/alice');

    expect(
      await screen.findByRole('status', { name: 'Loading the activity summary' })
    ).toBeVisible();
    release([200, SEVEN]);
    expect(await screen.findByText(SEVEN_DAYS)).toBeVisible();
    expect(screen.queryByRole('status', { name: 'Loading the activity summary' })).toBeNull();
  });

  it('says a failed read in fixed words, never in the server’s, and recovers by Try again with focus on the period control', async () => {
    setUp();
    mock.onGet(SUMMARY).replyOnce(500, { status: 500, detail: 'PSQLException secret-host:5432' });
    mock.onGet(SUMMARY).reply(200, SEVEN);
    renderAt('/users/alice');
    const user = userEvent.setup();

    const region = await card();
    const alert = await within(region).findByRole('alert');
    expect(alert).toHaveTextContent('We could not load the activity summary');
    expect(alert).toHaveTextContent('The request failed. Try loading the summary again.');
    expect(document.body).not.toHaveTextContent('PSQLException');
    expect(within(region).queryByText('Public')).toBeNull();

    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await within(region).findByText(SEVEN_DAYS)).toBeVisible();
    await waitFor(() =>
      expect(within(region).getByRole('radio', { name: '7 days' })).toHaveFocus()
    );
    expect(within(region).queryByRole('alert')).toBeNull();
  });

  it('does not take focus later for a Try again that failed: only the answer to a retry moves it', async () => {
    setUp();
    mock.onGet(SUMMARY).replyOnce(500, {});
    mock.onGet(SUMMARY).replyOnce(500, {});
    mock.onGet(SUMMARY).reply(200, SEVEN);
    renderAt('/users/alice');
    const user = userEvent.setup();

    const region = await card();
    const alert = await within(region).findByRole('alert');
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(summaryReads()).toHaveLength(2));
    expect(await within(region).findByRole('alert')).toBeVisible();

    // Later the tab comes back and the read succeeds: nobody asked for focus to move.
    act(() => {
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    });
    expect(await within(region).findByText(SEVEN_DAYS)).toBeVisible();
    expect(within(region).getByRole('radio', { name: '7 days' })).not.toHaveFocus();
  });

  it('keeps the posts when the summary fails', async () => {
    setUp();
    mock.onGet(SUMMARY).reply(500, {});
    renderAt('/users/alice');

    await within(await card()).findByRole('alert');
    expect(
      await within(await screen.findByRole('region', { name: 'Posts by Alice A.' })).findByRole(
        'link',
        { name: 'Post 2' }
      )
    ).toBeVisible();
  });

  it('keeps what was read and says so when a refresh fails for another reason', async () => {
    setUp();
    mock.onGet(SUMMARY).replyOnce(200, SEVEN);
    mock.onGet(SUMMARY).reply(500, {});
    renderAt('/users/alice');

    const region = await card();
    await within(region).findByText(SEVEN_DAYS);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    });
    expect(await within(region).findByText(/may be out of date/i)).toBeVisible();
    expect(Array.from(region.querySelectorAll('dd')).map((value) => value.textContent)).toEqual([
      '4',
      '17',
    ]);
  });
});

describe('revocation and stale data', () => {
  it('drops the figures when a refresh finds the summary private again', async () => {
    setUp();
    mock.onGet(SUMMARY).replyOnce(200, SEVEN);
    mock.onGet(SUMMARY).reply(404, { status: 404 });
    renderAt('/users/alice');

    const region = await card();
    await within(region).findByText(SEVEN_DAYS);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    });
    expect(
      await within(region).findByText('Activity summary is not available for this profile.')
    ).toBeVisible();
    expect(region.querySelector('dl')).toBeNull();
    expect(screen.queryByText('17')).toBeNull();
    expect(within(region).queryByText('Public')).toBeNull();
  });

  it('shows the figures of another user only after that user’s own answer', async () => {
    setUp();
    mock.onGet(SUMMARY).reply(200, SEVEN);
    mock.onGet('/analytics/public/profiles/bob/summary').reply(() => new Promise(() => {}));
    const { router } = renderAt('/users/alice');

    await screen.findByText(SEVEN_DAYS);
    await act(() => router.navigate('/users/bob'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Bob B.' })).toBeVisible();
    expect(screen.queryByText(SEVEN_DAYS)).toBeNull();
    expect(screen.queryByText('17')).toBeNull();
    expect(
      await screen.findByRole('status', { name: 'Loading the activity summary' })
    ).toBeVisible();
  });

  it('does not carry the other period into the next profile', async () => {
    setUp();
    mock.onGet(SUMMARY).reply((config) => [200, config.params.period === '30d' ? THIRTY : SEVEN]);
    mock.onGet('/analytics/public/profiles/bob/summary').reply(404, {});
    const { router } = renderAt('/users/alice?period=30d');

    await screen.findByText(THIRTY_DAYS);
    await act(() => router.navigate('/users/bob'));
    expect(
      await screen.findByText('Activity summary is not available for this profile.')
    ).toBeVisible();
    expect(screen.queryByText(THIRTY_DAYS)).toBeNull();
  });

  it('does not move focus into the next profile when a Try again of the last one was still running', async () => {
    setUp();
    mock.onGet(SUMMARY).replyOnce(500, {});
    mock.onGet(SUMMARY).reply(() => new Promise(() => {}));
    mock
      .onGet('/analytics/public/profiles/bob/summary')
      .reply(200, { ...SEVEN, postCount: 9, commentCount: 8 });
    // Bob's profile is already known (seen earlier), so the page does not go through a skeleton
    // between the two authors: the summary card must still start afresh for the next one.
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(getPublicProfileQueryKey('bob'), profile('bob', 'Bob B.'));
    const { router } = renderAt('/users/alice', client);
    const user = userEvent.setup();

    const alert = await within(await card()).findByRole('alert');
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    await act(() => router.navigate('/users/bob'));

    const region = await card();
    expect(await within(region).findByText(SEVEN_DAYS)).toBeVisible();
    expect(Array.from(region.querySelectorAll('dd')).map((value) => value.textContent)).toEqual([
      '9',
      '8',
    ]);
    expect(within(region).getByRole('radio', { name: '7 days' })).not.toHaveFocus();
  });

  it('asks again as another account when the session changes, and never serves the earlier answer', async () => {
    setUp();
    mock.onGet(SUMMARY).replyOnce(200, SEVEN);
    mock.onGet(SUMMARY).reply(404, { status: 404 });
    const { client } = renderAt('/users/alice');

    await screen.findByText(SEVEN_DAYS);
    act(() => signInUser(client, { id: 2, username: 'bob', displayName: 'Bob B.' }));
    expect(
      await screen.findByText('Activity summary is not available for this profile.')
    ).toBeVisible();
    expect(summaryReads()).toHaveLength(2);
    expect(screen.queryByText('17')).toBeNull();
  });
});

describe('the owner’s own public page', () => {
  const owner = { id: 1, username: 'alice', displayName: 'Alice A.', email: 'a@example.com' };

  it('links to the privacy settings when the summary is private, and never asks the owner-only endpoint', async () => {
    setUp();
    mock.onGet(SUMMARY).reply(404, { status: 404 });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    signInUser(client, owner);
    renderAt('/users/alice', client);

    const region = await card();
    expect(
      await within(region).findByText('Activity summary is not available for this profile.')
    ).toBeVisible();
    expect(within(region).getByRole('link', { name: /settings/i })).toHaveAttribute(
      'href',
      '/settings/privacy'
    );
    expect(
      mock.history.get.filter((call) => /analytics-visibility|\/analytics\/me/.test(call.url ?? ''))
    ).toEqual([]);
  });

  it('shows the published summary as visitors see it, without a settings link', async () => {
    setUp();
    mock.onGet(SUMMARY).reply(200, SEVEN);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    signInUser(client, owner);
    renderAt('/users/alice', client);

    const region = await card();
    expect(await within(region).findByText(SEVEN_DAYS)).toBeVisible();
    expect(within(region).queryByRole('link', { name: /settings/i })).toBeNull();
  });

  it('shows another signed-in user no settings link, whatever the answer', async () => {
    setUp();
    mock.onGet(SUMMARY).reply(404, { status: 404 });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    signInUser(client, { id: 2, username: 'bob', displayName: 'Bob B.', email: 'b@example.com' });
    renderAt('/users/alice', client);

    const region = await card();
    await within(region).findByText('Activity summary is not available for this profile.');
    expect(within(region).queryByRole('link')).toBeNull();
  });
});
