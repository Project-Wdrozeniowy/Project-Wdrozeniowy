import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { useState } from 'react';
import { vi } from 'vitest';
import ProfileActivity from '@/pages/profile/ui/ProfileActivity';
import { apiClient } from '@/shared/api/client/api';
import type { UserActivityTrendDto } from '@/shared/api/generated/models/userActivityTrendDto.dto';
import { useStore } from '@/store';

/**
 * ProfileActivity -> hooks -> generated operations -> the real ApiClient (axios, interceptors).
 * Only the network is faked and answers as the PWDRZ-209 contract documents
 * (`GET /analytics/me/activity?period=7d|30d`) and the totals of `GET /analytics/me`.
 */

const route = vi.hoisted(() => ({ search: '' }));
vi.mock('react-router', async () =>
  (await import('@/test/routerMock')).routerMock({
    useSearchParams: () => useState(() => new URLSearchParams(route.search)),
  })
);
vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;

const SUMMARY = {
  userId: 1,
  username: 'alice',
  totalPosts: 24,
  totalComments: 130,
  totalUpvotesReceived: 210,
  totalDownvotesReceived: 12,
  totalVotesCast: 340,
  lastActivityAt: '2026-03-08T10:00:00.000Z',
};

type Day = [date: string, posts: number | null, comments: number | null];
function trend(days: Day[], overrides: Partial<UserActivityTrendDto> = {}): UserActivityTrendDto {
  const measured = days.filter(([, posts]) => posts !== null);
  return {
    period: days.length === 30 ? '30d' : '7d',
    windowStart: `${days[0][0]}T00:00:00Z`,
    windowEnd: new Date(Date.parse(`${days.at(-1)![0]}T00:00:00Z`) + 86_400_000).toISOString(),
    generatedAt: '2026-03-08T14:30:00.000Z',
    collectedFrom: '2026-02-01T00:00:00.000Z',
    postsInWindow: measured.reduce((sum, [, posts]) => sum + (posts ?? 0), 0),
    commentsInWindow: measured.reduce((sum, [, , comments]) => sum + (comments ?? 0), 0),
    days: days.map(([date, posts, comments]) => ({
      date,
      measured: posts !== null,
      posts,
      comments,
    })),
    ...overrides,
  };
}

// Mar 2 to Mar 8, 2026: four posts and seventeen comments, a quiet day and today (partial).
const WEEK = trend([
  ['2026-03-02', 0, 3],
  ['2026-03-03', 1, 2],
  ['2026-03-04', 0, 0],
  ['2026-03-05', 2, 5],
  ['2026-03-06', 0, 4],
  ['2026-03-07', 1, 2],
  ['2026-03-08', 0, 1],
]);

function monthDays(): Day[] {
  return Array.from({ length: 30 }, (_, index) => {
    const date = new Date(Date.UTC(2026, 1, 7 + index)).toISOString().slice(0, 10);
    return [date, index % 5 === 0 ? 1 : 0, index % 3] as Day;
  });
}
const MONTH = trend(monthDays());

const activityCalls = () =>
  mock.history.get.filter((call) => call.url === '/analytics/me/activity');

function answer(week: UserActivityTrendDto | number = WEEK, month: UserActivityTrendDto = MONTH) {
  mock.onGet('/analytics/me').reply(200, SUMMARY);
  mock
    .onGet('/analytics/me/activity', { params: { period: '7d' } })
    .reply(() =>
      typeof week === 'number' ? [week, { detail: 'PSQLException secret-host' }] : [200, week]
    );
  mock.onGet('/analytics/me/activity', { params: { period: '30d' } }).reply(200, month);
}

function renderSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <ProfileActivity />
      </QueryClientProvider>
    ),
  };
}

const daily = () => screen.findByRole('region', { name: 'Daily activity' });
const totals = () => screen.findByRole('region', { name: 'All-time totals' });
const figure = (scope: HTMLElement, label: string) =>
  within(scope).getByText(label, { selector: 'dt, dt *' }).closest('div')!;

async function openTable(scope: HTMLElement) {
  const user = userEvent.setup();
  await user.click(within(scope).getByRole('button', { name: 'Data table' }));
  return within(scope).getByRole('table');
}

beforeEach(() => {
  route.search = '';
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  useStore.setState({ isAuthenticated: true });
});
afterEach(() => {
  mock.restore();
  useStore.setState({ isAuthenticated: false });
});

describe('the daily activity card', () => {
  it('shows a loading state for both cards until their data arrives', async () => {
    mock.onGet('/analytics/me').reply(() => new Promise(() => {}));
    mock.onGet('/analytics/me/activity').reply(() => new Promise(() => {}));
    renderSection();

    expect(await screen.findByRole('status', { name: 'Loading chart' })).toBeVisible();
    expect(screen.getByRole('status', { name: 'Loading your totals' })).toBeVisible();
  });

  it('is owner-only by its words, named and described as in the design', async () => {
    answer();
    renderSection();

    const card = await daily();
    expect(within(card).getByRole('heading', { level: 2, name: 'Daily activity' })).toBeVisible();
    expect(within(card).getByText('Only you')).toBeVisible();
    expect(
      within(card).getByText('Your public posts and visible comments, by the day you made them.')
    ).toBeVisible();
  });

  it('shows the values and the window of the API, not constants', async () => {
    answer();
    renderSection();

    const card = await daily();
    expect(await within(card).findByText(/^Mar 2 – Mar 8, 2026 · UTC\./)).toBeVisible();
    expect(card).toHaveTextContent('Today is partial, counted up to 14:30 UTC.');
    expect(figure(card, 'Posts in this period')).toHaveTextContent('4');
    expect(figure(card, 'Comments in this period')).toHaveTextContent('17');
    expect(
      within(card).getByRole('img', { name: /^Posts per day, Last 7 days, UTC\./ })
    ).toHaveAccessibleName(/Mar 5, 2026: 2 posts/);
    expect(activityCalls().map((call) => call.params)).toEqual([{ period: '7d' }]);
  });

  it('explains the marks of the chart one by one under it, as the profile frames do', async () => {
    answer();
    renderSection();
    const card = await daily();
    await screen.findByText(/^Mar 2 – Mar 8/);

    expect(within(card).getByText('Measured value').closest('p')).toHaveTextContent(
      'Measured valueMeasured zeroToday, zero (partial)'
    );
  });

  it('asks only for the user’s own data, never the public analytics', async () => {
    answer();
    renderSection();
    await daily();
    await screen.findByText(/^Mar 2 – Mar 8/);

    expect(mock.history.get.every((call) => call.url?.startsWith('/analytics/me'))).toBe(true);
  });

  it('lists the same days in a table, with a measured zero as 0 and today marked as partial', async () => {
    answer();
    renderSection();
    const card = await daily();
    await screen.findByText(/^Mar 2 – Mar 8/);

    const table = await openTable(card);
    const rows = within(table).getAllByRole('row').slice(1);
    expect(
      rows.map((row) => [
        within(row).getByRole('rowheader').textContent,
        within(row).getByRole('cell').textContent,
      ])
    ).toEqual([
      ['2026-03-02', '0'],
      ['2026-03-03', '1'],
      ['2026-03-04', '0'],
      ['2026-03-05', '2'],
      ['2026-03-06', '0'],
      ['2026-03-07', '1'],
      ['2026-03-08 (today, partial)', '0'],
    ]);
    expect(within(table).getByRole('columnheader', { name: 'Posts' })).toBeVisible();
  });

  it('switches to 30 days with the keyboard-reachable radio group and asks the API for that window', async () => {
    answer();
    renderSection();
    const card = await daily();
    await screen.findByText(/^Mar 2 – Mar 8/);
    const user = userEvent.setup();

    await user.click(within(card).getByRole('radio', { name: '30 days' }));

    expect(await within(card).findByText(/^Feb 7 – Mar 8, 2026 · UTC\./)).toBeVisible();
    expect(activityCalls().map((call) => call.params)).toEqual([
      { period: '7d' },
      { period: '30d' },
    ]);
    const table = await openTable(card);
    expect(within(table).getAllByRole('row')).toHaveLength(31);
    expect(figure(card, 'Posts in this period')).toHaveTextContent(String(MONTH.postsInWindow));

    // Back to the week: shown from the cache, with no new request.
    await user.click(within(card).getByRole('radio', { name: '7 days' }));
    expect(await within(card).findByText(/^Mar 2 – Mar 8/)).toBeVisible();
    expect(activityCalls()).toHaveLength(2);
  });

  it('switches between posts and comments, and keeps both totals of the period in view', async () => {
    answer();
    renderSection();
    const card = await daily();
    await screen.findByText(/^Mar 2 – Mar 8/);
    const user = userEvent.setup();

    await user.click(within(card).getByRole('radio', { name: 'Comments' }));

    expect(
      within(card).getByRole('img', { name: /^Comments per day, Last 7 days, UTC\./ })
    ).toHaveAccessibleName(/Mar 5, 2026: 5 comments/);
    const table = await openTable(card);
    expect(within(table).getByRole('columnheader', { name: 'Comments' })).toBeVisible();
    expect(figure(card, 'Posts in this period')).toHaveTextContent('4');
    expect(figure(card, 'Comments in this period')).toHaveTextContent('17');
  });

  it('keeps the window, the metric and the table in the address, so a reload shows the same view', async () => {
    route.search = 'period=30d&metric=comments&activityTable=1';
    answer();
    renderSection();
    const card = await daily();

    expect(await within(card).findByText(/^Feb 7 – Mar 8/)).toBeVisible();
    expect(within(card).getByRole('radio', { name: '30 days' })).toBeChecked();
    expect(within(card).getByRole('radio', { name: 'Comments' })).toBeChecked();
    expect(within(card).getByRole('table')).toBeVisible();
    expect(activityCalls().map((call) => call.params)).toEqual([{ period: '30d' }]);
  });

  it('falls back to the week for a window the contract does not have', async () => {
    route.search = 'period=90d&metric=votes';
    answer();
    renderSection();
    const card = await daily();

    expect(await within(card).findByText(/^Mar 2 – Mar 8/)).toBeVisible();
    expect(within(card).getByRole('radio', { name: '7 days' })).toBeChecked();
    expect(within(card).getByRole('radio', { name: 'Posts' })).toBeChecked();
    expect(activityCalls().map((call) => call.params)).toEqual([{ period: '7d' }]);
  });

  it('says that days before the history are not zero, and writes them as Not measured', async () => {
    const young = trend(
      [
        ['2026-03-02', null, null],
        ['2026-03-03', null, null],
        ['2026-03-04', null, null],
        ['2026-03-05', 2, 5],
        ['2026-03-06', 0, 0],
        ['2026-03-07', 1, 2],
        ['2026-03-08', 0, 0],
      ],
      { collectedFrom: '2026-03-05T10:15:00.000Z' }
    );
    answer(young);
    renderSection();
    const card = await daily();

    expect(await within(card).findByText('Not measured', { selector: 'p' })).toBeVisible();
    expect(
      within(card).getByText('Your history starts on Mar 5, 2026 UTC. Earlier days are not zero.')
    ).toBeVisible();
    const table = await openTable(card);
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.slice(0, 3).map((row) => within(row).getByRole('cell').textContent)).toEqual([
      'Not measured',
      'Not measured',
      'Not measured',
    ]);
    expect(within(rows[4]).getByRole('cell')).toHaveTextContent(/^0$/);
    expect(figure(card, 'Posts in this period')).toHaveTextContent('3');
  });

  it('has no note about the history when every day of the window is measured', async () => {
    answer();
    renderSection();
    const card = await daily();
    await screen.findByText(/^Mar 2 – Mar 8/);

    expect(within(card).queryByText(/Your history starts/)).toBeNull();
    expect(within(card).queryByText(/Earlier days are not zero/)).toBeNull();
  });

  it('keeps the chart and says so when nothing was recorded, instead of a bare empty state', async () => {
    const quiet = trend(WEEK.days.map((day): Day => [day.date, 0, 0]));
    answer(quiet);
    renderSection();
    const card = await daily();

    expect(await within(card).findByText('No posts recorded in this period.')).toBeVisible();
    expect(figure(card, 'Posts in this period')).toHaveTextContent('0');
    expect(figure(card, 'Comments in this period')).toHaveTextContent('0');
    expect(within(card).getByRole('img', { name: /^Posts per day/ })).toBeVisible();
  });

  it('shows a fixed message and a retry, and no server text, when the series fails; retry shows the chart', async () => {
    answer(500);
    renderSection();
    const card = await daily();

    expect(await within(card).findByRole('alert')).toHaveTextContent(
      'We could not load your daily activity'
    );
    expect(screen.queryByText(/PSQLException|secret-host/)).toBeNull();
    // The totals do not depend on the series: they are still shown.
    expect(within(await totals()).getByText('210')).toBeVisible();

    answer();
    await userEvent.setup().click(within(card).getByRole('button', { name: /try again|retry/i }));
    expect(await within(card).findByText(/^Mar 2 – Mar 8/)).toBeVisible();
    expect(within(card).queryByRole('alert')).toBeNull();
  });

  it('keeps the figures on screen when a refresh fails, with a notice and a retry', async () => {
    answer();
    const { client } = renderSection();
    const card = await daily();
    await screen.findByText(/^Mar 2 – Mar 8/);

    mock.reset();
    mock.onGet('/analytics/me').reply(200, SUMMARY);
    mock.onGet('/analytics/me/activity').reply(500, { detail: 'PSQLException' });
    await client.invalidateQueries({ queryKey: ['/analytics/me/activity'] });

    expect(
      await within(card).findByText(
        'We could not refresh your activity. What you see may be out of date.'
      )
    ).toBeVisible();
    expect(figure(card, 'Posts in this period')).toHaveTextContent('4');
    expect(within(card).getByRole('img', { name: /^Posts per day/ })).toBeVisible();
    expect(within(card).getByRole('button', { name: /try again|retry/i })).toBeVisible();
  });
});

describe('the all-time totals card', () => {
  it('shows the totals of the account, separate from the period above', async () => {
    answer();
    renderSection();

    const card = await totals();
    expect(within(card).getByRole('heading', { level: 2, name: 'All-time totals' })).toBeVisible();
    expect(
      within(card).getByText('These totals cover all time, not the period above.')
    ).toBeVisible();
    for (const [label, value] of [
      ['Posts', '24'],
      ['Comments', '130'],
      ['Upvotes received', '210'],
      ['Downvotes received', '12'],
      ['Votes cast', '340'],
      ['Last active', 'March 8, 2026'],
    ]) {
      expect(await within(card).findByText(label)).toBeVisible();
      expect(figure(card, label)).toHaveTextContent(value);
    }
  });

  it('says "No activity yet" for an account that never did anything, and "Unknown" for a missing date', async () => {
    mock
      .onGet('/analytics/me')
      .replyOnce(200, { ...SUMMARY, totalPosts: 0, totalComments: 0, lastActivityAt: null });
    mock.onGet('/analytics/me/activity').reply(200, WEEK);
    const first = renderSection();
    expect(await within(await totals()).findByText('No activity yet')).toBeVisible();
    first.unmount();

    mock.reset();
    mock.onGet('/analytics/me').reply(200, { ...SUMMARY, lastActivityAt: null });
    mock.onGet('/analytics/me/activity').reply(200, WEEK);
    renderSection();
    expect(await within(await totals()).findByText('Unknown')).toBeVisible();
  });

  it('fails on its own: a fixed message and a retry, while the daily chart stays', async () => {
    answer();
    mock.onGet('/analytics/me').reply(500, { detail: 'stack trace' });
    renderSection();

    const card = await totals();
    expect(await within(card).findByRole('alert')).toHaveTextContent(
      'We could not load your totals'
    );
    expect(screen.queryByText(/stack trace/)).toBeNull();
    expect(await within(await daily()).findByText(/^Mar 2 – Mar 8/)).toBeVisible();

    mock.onGet('/analytics/me').reply(200, SUMMARY);
    await userEvent.setup().click(within(card).getByRole('button', { name: /try again|retry/i }));
    await waitFor(() => expect(within(card).getByText('210')).toBeVisible());
  });
});
