import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import { useState } from 'react';
import DashboardPage from '@/pages/dashboard/ui/DashboardPage';
import { apiClient } from '@/shared/api/client/api';
import { toast } from '@/shared/lib/toast';
import { downloadFile } from '@/shared/lib/downloadFile';
import { blobText, parseCsv } from '@/test/csvParse';
import { useStore } from '@/store';
import {
  fakeAnalyticsServer,
  makeActivity,
  makeComparison,
  makeCategories,
  DEFAULT_ANALYTICS,
  requestsTo,
} from '@/test/fakeAnalyticsServer';

vi.mock('react-router', async () =>
  (await import('@/test/routerMock')).routerMock({
    useSearchParams: () => useState(() => new URLSearchParams()),
  })
);

/**
 * DashboardPage -> hooks -> generated operations -> the real ApiClient (axios, interceptors).
 * Only the network is faked, by stand-ins that answer as the analytics contract documents.
 */

vi.mock('@/shared/lib/downloadFile', () => ({ downloadFile: vi.fn() }));
vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <DashboardPage />
      </QueryClientProvider>
    ),
  };
}

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  // The category selector reads the forum's categories: without them it would add its own alert.
  mock.onGet('/forum/categories').reply(200, []);
  useStore.setState({ isAuthenticated: true });
});

afterEach(() => {
  mock.restore();
  vi.restoreAllMocks();
});

// "Posts" and "Comments" are also the names of the chart's metric choice: look for the figure cards.
const card = (label: string) =>
  screen
    .getAllByText(label)
    .find((node) => !node.closest('fieldset'))!
    .closest('div')!.parentElement!;

describe('previous-period comparison', () => {
  const heading = 'Compared with the previous period';

  it('shows both UTC windows and equivalent values, including a measured zero baseline', async () => {
    fakeAnalyticsServer(mock, {
      comparison: (period) => {
        const fixture = makeComparison(31, 5, period);
        const end = '2026-11-18T10:00:24.125Z';
        return {
          ...fixture,
          generatedAt: end,
          current: { ...fixture.current, end },
          previous: {
            ...fixture.previous,
            start: new Date(2 * Date.parse(fixture.current.start) - Date.parse(end)).toISOString(),
            posts: 24,
          },
          posts: { current: 31, previous: 24, change: 7, changePercent: 29.2 },
        };
      },
    });
    renderPage();

    const region = within(screen.getByRole('region', { name: heading }));
    const table = within(await region.findByRole('table'));
    const posts = within(table.getByRole('rowheader', { name: 'Posts' }).closest('tr')!);
    const comments = within(table.getByRole('rowheader', { name: 'Comments' }).closest('tr')!);
    expect(posts.getByRole('cell', { name: '31' })).toBeInTheDocument();
    expect(posts.getByRole('cell', { name: '24' })).toBeInTheDocument();
    expect(posts.getByRole('cell', { name: 'Increase +7' })).toBeInTheDocument();
    expect(posts.getByRole('cell', { name: '+29.2%' })).toBeInTheDocument();
    expect(comments.getByRole('cell', { name: /percentage unavailable/i })).toHaveTextContent(
      'n/a'
    );
    expect(comments.getByRole('cell', { name: '0' })).toBeInTheDocument();
    expect(comments.getByRole('cell', { name: /\+5/ })).toBeInTheDocument();
    const mobile = within(region.getByRole('group', { name: 'Comparison values' }));
    // Posts, comments and openings: one group each.
    expect(mobile.getAllByText('Previous')).toHaveLength(3);
    expect(mobile.getByText('24')).toBeInTheDocument();
    expect(mobile.getByText('+29.2%')).toBeInTheDocument();

    const currentEnd = '2026-11-18T10:00:24.125Z';
    const start = '2026-11-12T00:00:00Z';
    const previousStart = new Date(2 * Date.parse(start) - Date.parse(currentEnd)).toISOString();
    expect(
      [...region.getByRole('region', { name: 'Comparison windows' }).querySelectorAll('time')].map(
        (time) => time.dateTime
      )
    ).toEqual([start, currentEnd, previousStart, start]);
    expect(region.getAllByText('18 Nov 2026 10:00:24.125 UTC')).toHaveLength(2);
    expect(region.getByText(/window starts are inclusive/i)).toBeInTheDocument();
    expect(region.getByText(/records that are public now/i)).toBeInTheDocument();

    const explanation = region.getByRole('button', { name: 'Percentage information' });
    if (explanation.getAttribute('aria-expanded') === 'false') await userEvent.click(explanation);
    expect(region.getByText(/previous count is a real 0/i)).toBeVisible();
  });

  it('shares one response across the dashboard and sidebar when the period changes', async () => {
    fakeAnalyticsServer(mock);
    renderPage();
    const region = within(screen.getByRole('region', { name: heading }));
    const sidebar = within(screen.getByRole('region', { name: 'Community activity' }));
    await region.findByRole('table');
    expect(sidebar.getByText('Current 60 · Previous 40 · Change +20')).toBeInTheDocument();

    const month = screen.getByRole('radio', { name: 'Last 30 days' });
    await userEvent.click(month);
    expect(month).toBeChecked();
    await sidebar.findByText('Current 210 · Previous 40 · Change +170');
    const windows = region.getByRole('region', { name: 'Comparison windows' });
    expect(windows).toHaveTextContent('20 Oct 2026 00:00 UTC');
    expect(windows).not.toHaveTextContent('12 Nov 2026');
    expect(
      requestsTo(mock, '/analytics/public/comparison').map((request) => request.params)
    ).toEqual([{ period: '7d' }, { period: '30d' }]);
  });

  it.each([
    { current: 15, previous: 15, changePercent: 0, direction: 'No change 0' },
    { current: 25_001, previous: 25_000, changePercent: 0, direction: 'Increase +1' },
    { current: 0, previous: 0, changePercent: null, direction: 'No change 0' },
  ])('labels a $current versus $previous comparison using the count change', async (scenario) => {
    const { current, previous, changePercent, direction } = scenario;
    fakeAnalyticsServer(mock, {
      comparison: (period) => {
        const fixture = makeComparison(current, current, period);
        const metric = { current, previous, change: current - previous, changePercent };
        return {
          ...fixture,
          posts: metric,
          comments: metric,
          previous: { ...fixture.previous, posts: previous, comments: previous },
        };
      },
    });
    renderPage();
    const region = within(screen.getByRole('region', { name: heading }));
    const table = within(await region.findByRole('table'));
    expect(table.getAllByRole('cell', { name: direction })).toHaveLength(2);
    if (previous > 0) {
      expect(table.getAllByRole('cell', { name: '0.0%' })).toHaveLength(2);
      const explanation = region.getByRole('button', { name: 'Percentage information' });
      expect(explanation).toHaveAttribute('aria-expanded', 'false');
      await userEvent.click(explanation);
      expect(region.getByText(/rounded to one decimal place/)).toBeVisible();
    } else {
      expect(table.getAllByRole('cell', { name: 'Percentage unavailable' })).toHaveLength(2);
      expect(region.getByText('Neither window recorded public posts or comments.')).toBeVisible();
    }
  });

  it('keeps other sections and returns focus to the comparison heading after retry', async () => {
    mock.onGet('/analytics/public/comparison').replyOnce(500, { detail: 'stack trace' });
    fakeAnalyticsServer(mock);
    renderPage();

    const region = within(screen.getByRole('region', { name: heading }));
    const retry = await region.findByRole('button', { name: 'Try again' });
    expect(screen.getByRole('region', { name: 'Community activity' })).toHaveTextContent(
      'Comparison could not be loaded'
    );
    expect(await screen.findByRole('link', { name: 'Hot this week' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Posts by category' })).toHaveTextContent(
      '60 public posts'
    );
    expect(document.body).not.toHaveTextContent('stack trace');

    retry.focus();
    await userEvent.keyboard('{Enter}');
    await region.findByRole('table');
    await waitFor(() => expect(region.getByRole('heading', { name: heading })).toHaveFocus());
    expect(requestsTo(mock, '/analytics/public/comparison')).toHaveLength(2);
  });
});

describe('showing the real figures', () => {
  it("shows the public figures with their change, and the user's own", async () => {
    fakeAnalyticsServer(mock);
    renderPage();

    expect(await within(card('Posts')).findByText('60')).toBeInTheDocument();
    const posts = within(card('Posts'));
    expect(posts.getByText('60')).toBeInTheDocument();
    expect(posts.getByText('vs previous period: 40')).toBeInTheDocument();
    expect(posts.getByText('+50.0%')).toBeInTheDocument();
    const comments = within(card('Comments'));
    expect(comments.getByText('100')).toBeInTheDocument();
    expect(comments.getByText('vs previous period: 0')).toBeInTheDocument();
    expect(comments.getByText('n/a')).toBeInTheDocument();
    expect(within(card('Your posts')).getByText('12')).toBeInTheDocument();
    expect(within(card('Upvotes you received')).getByText('300')).toBeInTheDocument();
    expect(screen.getAllByText('All time')).toHaveLength(2);
  });

  it('draws the activity chart and the category chart with a text alternative of the values', async () => {
    fakeAnalyticsServer(mock);
    renderPage();

    expect(
      await screen.findByRole('group', {
        name: 'Posts per day, Last 7 days, UTC. Nov 16, 2026: 20 posts, Nov 17, 2026: 30 posts, Nov 18, 2026: 10 posts',
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('group', {
        name: 'Posts by category, Last 7 days, UTC. AI / Tech: 35, Gaming: 20, No category: 5',
      })
    ).toBeInTheDocument();
  });

  it('switches the activity chart between posts and comments, and lists the days in a table', async () => {
    fakeAnalyticsServer(mock);
    renderPage();
    await screen.findByRole('group', { name: /^Posts per day/ });

    await userEvent.click(screen.getByRole('radio', { name: 'Comments' }));

    expect(
      screen.getByRole('img', {
        name: 'Comments per day, Last 7 days, UTC. Nov 16, 2026: 50 comments, Nov 17, 2026: 30 comments, Nov 18, 2026: 20 comments',
      })
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Data table' }));
    const table = screen.getByRole('table', { name: /comments per day/i });
    expect(within(table).getByRole('columnheader', { name: 'Comments' })).toBeInTheDocument();
    expect(within(table).getByRole('rowheader', { name: 'Nov 17, 2026' })).toBeInTheDocument();
    expect(within(table).getByRole('cell', { name: '30' })).toBeInTheDocument();
  });

  it('lists the most active posts as the server ranks them, each with a link', async () => {
    fakeAnalyticsServer(mock);
    renderPage();

    const hot = await screen.findByRole('link', { name: 'Hot this week' });
    expect(hot).toHaveAttribute('href', '/forum/post-1');
    const rows = within(
      within(screen.getByRole('region', { name: 'Most active posts' })).getByRole('list', {
        name: /ranked/,
      })
    ).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(within(rows[1]).getByRole('link', { name: 'Second best' })).toBeInTheDocument();
  });

  it('shows figures and comparison under the window choice, then the charts and top posts', async () => {
    fakeAnalyticsServer(mock);
    renderPage();
    await screen.findByRole('link', { name: 'Hot this week' });

    const order = [
      'Time window',
      'Key figures',
      'Compared with the previous period',
      'Posts and comments by day',
      'Most active posts',
    ].map((name) => screen.getByRole(name === 'Time window' ? 'group' : 'region', { name }));
    order.slice(1).forEach((node, index) => {
      expect(
        order[index].compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    });
  });

  it('asks for the five most active posts of the window', async () => {
    fakeAnalyticsServer(mock);
    renderPage();
    await screen.findByRole('link', { name: 'Hot this week' });

    expect(requestsTo(mock, '/analytics/trending-posts')[0].params).toEqual({
      period: '7d',
      limit: 5,
    });
  });
});

describe('what each card says about its figures', () => {
  it('names the UTC window, the read time and that today may grow, on every card', async () => {
    fakeAnalyticsServer(mock);
    useStore.setState({ isAuthenticated: false });
    renderPage();

    const figures = await screen.findByRole('region', { name: 'Key figures' });
    await within(figures).findByText('60');
    const comparison = screen.getByRole('region', { name: 'Compared with the previous period' });
    expect(comparison).toHaveTextContent('Current: 12 Nov 2026 00:00 UTC – 18 Nov 2026 10:00 UTC');
    expect(comparison).toHaveTextContent('Read at 18 Nov 2026 10:00 UTC');
    expect(comparison).toHaveTextContent('The current UTC day is still in progress');

    const chart = screen.getByRole('region', { name: 'Posts and comments by day' });
    await within(chart).findByRole('group', { name: /^Posts per day/ });
    expect(chart).toHaveTextContent('60 public posts and 100 comments in this window');
    expect(chart).toHaveTextContent('Nov 12, 2026 – Nov 19, 2026 (end exclusive), UTC');
    expect(chart).toHaveTextContent('Updated Nov 18, 2026, 10:00 UTC');
    expect(chart).toHaveTextContent('Counts for today may grow.');
    expect(within(chart).getByText('Nov 18, 2026, 10:00 UTC').tagName).toBe('TIME');
    expect(within(chart).getByText('Nov 18, 2026, 10:00 UTC')).toHaveAttribute(
      'datetime',
      '2026-11-18T10:00:00Z'
    );

    const categories = screen.getByRole('region', { name: 'Posts by category' });
    await within(categories).findByText('60 public posts');
    expect(categories).toHaveTextContent('Counts for today may grow.');
  });

  it('draws the activity as one bar per day, as in the design, and not as a line', async () => {
    fakeAnalyticsServer(mock);
    renderPage();
    const chart = screen.getByRole('region', { name: 'Posts and comments by day' });
    await within(chart).findByRole('group', { name: /^Posts per day/ });

    expect(chart.querySelectorAll('rect[data-point="measured"]')).toHaveLength(
      DEFAULT_ANALYTICS.activity('7d', {}).days.length
    );
    expect(chart.querySelectorAll('circle[data-point]')).toHaveLength(0);
    await userEvent.click(screen.getByRole('radio', { name: 'Last 30 days' }));
    await waitFor(() =>
      expect(chart.querySelectorAll('rect[data-point="measured"]')).toHaveLength(
        DEFAULT_ANALYTICS.activity('30d', {}).days.length
      )
    );
  });

  it('gives the posts and the comments card their own picture', async () => {
    fakeAnalyticsServer(mock);
    renderPage();
    await within(card('Posts')).findByText('60');

    const picture = (label: string) => card(label).querySelector('svg')?.innerHTML ?? '';
    expect(picture('Posts')).not.toBe('');
    expect(picture('Posts')).not.toBe(picture('Comments'));
    expect(picture('Your posts')).not.toBe(picture('Upvotes you received'));
  });

  it('shows a comparison skeleton while loading, followed by its own window information', async () => {
    fakeAnalyticsServer(mock);
    renderPage();
    const comparison = within(
      screen.getByRole('region', { name: 'Compared with the previous period' })
    );
    expect(comparison.getByRole('status', { name: 'Loading comparison' })).toBeInTheDocument();
    expect(
      comparison.queryByRole('region', { name: 'Comparison windows' })
    ).not.toBeInTheDocument();
    expect(
      await comparison.findByRole('region', { name: 'Comparison windows' })
    ).toBeInTheDocument();
  });

  it('makes no claim of live data anywhere on the page', async () => {
    fakeAnalyticsServer(mock);
    useStore.setState({ isAuthenticated: false });
    renderPage();
    await screen.findByRole('group', { name: /Posts per day/ });

    // The cards the page words itself; the top posts are users' titles.
    for (const name of ['Key figures', 'Posts and comments by day', 'Posts by category']) {
      const region = screen.getByRole('region', { name });
      expect(region.textContent).not.toMatch(/real-time|realtime|\blive\b|right now/i);
    }
    expect(screen.getByRole('heading', { level: 1 }).parentElement?.textContent).not.toMatch(
      /real-time|realtime|\blive\b|right now/i
    );
  });

  it('shows the same totals in the key figures, the chart and the categories, in both windows', async () => {
    fakeAnalyticsServer(mock);
    useStore.setState({ isAuthenticated: false });
    renderPage();
    const figures = await screen.findByRole('region', { name: 'Key figures' });
    const chart = screen.getByRole('region', { name: 'Posts and comments by day' });
    const categories = screen.getByRole('region', { name: 'Posts by category' });

    for (const period of ['7d', '30d'] as const) {
      if (period === '30d')
        await userEvent.click(screen.getByRole('radio', { name: 'Last 30 days' }));
      const { posts, comments } = DEFAULT_ANALYTICS.comparison(period, {});
      await within(chart).findByText(
        new RegExp(`^${posts.current} public posts and ${comments.current} comments`)
      );
      await within(categories).findByText(`${posts.current} public posts`);
      expect(within(figures).getByText(String(posts.current))).toBeInTheDocument();
      expect(within(figures).getByText(String(comments.current))).toBeInTheDocument();
    }
  });

  it('shows the totals of an empty window as zeros, not as a missing figure', async () => {
    fakeAnalyticsServer(mock, {
      activity: () => makeActivity([['2026-11-18', 0, 0]]),
    });
    useStore.setState({ isAuthenticated: false });
    renderPage();

    const chart = screen.getByRole('region', { name: 'Posts and comments by day' });
    expect(await within(chart).findByText(/^0 public posts and 0 comments/)).toBeInTheDocument();
  });
});

describe('the time window', () => {
  it('asks every endpoint again for 30 days and shows the answers', async () => {
    fakeAnalyticsServer(mock);
    renderPage();
    await within(card('Posts')).findByText('60');
    expect(screen.getByRole('radio', { name: 'Last 7 days' })).toBeChecked();

    await userEvent.click(screen.getByRole('radio', { name: 'Last 30 days' }));

    expect(await within(card('Posts')).findByText('210')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Last 30 days' })).toBeChecked();
    expect(screen.getAllByText('Last 30 days').length).toBeGreaterThan(0);
    for (const url of [
      '/analytics/public/comparison',
      '/analytics/public/activity',
      '/analytics/public/categories',
      '/analytics/trending-posts',
    ]) {
      expect(requestsTo(mock, url).some((request) => request.params.period === '30d')).toBe(true);
    }
    expect(await screen.findByRole('link', { name: 'Hot this month' })).toBeInTheDocument();
  });
});

describe('when there is nothing or something fails', () => {
  it('says so for a window with no activity, and for no active post', async () => {
    fakeAnalyticsServer(mock, {
      activity: () => makeActivity([['2026-11-18', 0, 0]]),
      categories: () => makeCategories([['Quiet', 0]]),
      trending: () => [],
    });
    renderPage();

    expect(
      await screen.findByText('No post has had activity in this window yet.')
    ).toBeInTheDocument();
    // Both endpoints return rows with real zero counts, not missing rows.
    expect(screen.getByText('No posts recorded in this period.')).toBeInTheDocument();
    expect(screen.getByText('No public posts in this window yet.')).toBeInTheDocument();
  });

  it('shows the comparison failure in key figures, with no toast and no server text', async () => {
    fakeAnalyticsServer(mock);
    mock.onGet('/analytics/public/comparison').reply(500, { detail: 'PSQLException at db:5432' });
    renderPage();

    const figures = within(screen.getByRole('region', { name: 'Key figures' }));
    expect(await figures.findByText('Comparison could not be loaded')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('PSQLException');
    expect(toast.error).not.toHaveBeenCalled();
    expect(within(card('Your posts')).getByText('12')).toBeInTheDocument();
  });

  it('shows "Not available" for the user\'s own figures when they fail', async () => {
    fakeAnalyticsServer(mock);
    mock.onGet('/analytics/me').reply(500);
    renderPage();

    await within(card('Posts')).findByText('60');
    await waitFor(() => expect(screen.getAllByText('Not available')).toHaveLength(2));
  });

  it('lets the user retry a failed chart, and shows it afterwards', async () => {
    // The first answer is registered before the stand-in, which answers once it has been used.
    mock.onGet('/analytics/public/activity').replyOnce(500, { detail: 'stack trace' });
    fakeAnalyticsServer(mock);
    renderPage();

    const alerts = await screen.findAllByRole('alert');
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent('We could not load this. Please try again.');
    expect(document.body).not.toHaveTextContent('stack trace');

    await userEvent.click(within(alerts[0]).getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('group', { name: /Posts per day, Last 7 days/ })
    ).toBeInTheDocument();
  });

  it('distinguishes a decrease to zero from zero in both windows', async () => {
    fakeAnalyticsServer(mock, { comparison: () => makeComparison(0, 0) });
    renderPage();

    const table = within(await screen.findByRole('table', { name: /public posts and comments/i }));
    const posts = within(table.getByRole('rowheader', { name: 'Posts' }).closest('tr')!);
    const comments = within(table.getByRole('rowheader', { name: 'Comments' }).closest('tr')!);
    expect(posts.getByRole('cell', { name: 'Decrease −40' })).toBeInTheDocument();
    expect(posts.getByRole('cell', { name: '−100.0%' })).toBeInTheDocument();
    expect(comments.getByRole('cell', { name: 'No change 0' })).toBeInTheDocument();
    expect(comments.getByRole('cell', { name: /percentage unavailable/i })).toBeInTheDocument();
  });

  it('keeps the last figures and says so, with a retry, when a refresh fails', async () => {
    fakeAnalyticsServer(mock);
    const { client } = renderPage();
    const figures = await screen.findByRole('region', { name: 'Key figures' });
    const comparison = within(
      screen.getByRole('region', { name: 'Compared with the previous period' })
    );
    expect(await within(figures).findByText('60')).toBeInTheDocument();

    // The first handler that matches answers, so the failing one replaces the stand-ins.
    mock.resetHandlers();
    mock.onGet('/analytics/public/comparison').reply(500, { detail: 'PSQLException' });
    mock.onGet('/analytics/public/activity').reply(500, { detail: 'PSQLException' });
    await client.invalidateQueries({ queryKey: ['/analytics/public/comparison'] });
    await client.invalidateQueries({ queryKey: ['/analytics/public/activity'] });

    expect(await comparison.findByText('· Stale')).toBeInTheDocument();
    expect(
      comparison.getByText('Could not refresh. Showing values read at 18 Nov 2026 10:00 UTC.')
    ).toBeInTheDocument();
    const chart = screen.getByRole('region', { name: 'Posts and comments by day' });
    const chartAlert = await within(chart).findByRole('alert');
    expect(chartAlert).toHaveTextContent('Could not update the activity chart.');
    // The values stay, no figure turns into "Not available", and no server text or toast appears.
    expect(within(figures).getByText('60')).toBeInTheDocument();
    expect(
      within(chart).getByRole('group', { name: /Posts per day, Last 7 days/ })
    ).toBeInTheDocument();
    expect(screen.queryByText('Not available')).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('PSQLException');
    expect(toast.error).not.toHaveBeenCalled();

    // Retry asks again, and the notices go once the answers are good.
    mock.resetHandlers();
    fakeAnalyticsServer(mock);
    await userEvent.click(comparison.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(comparison.queryByText('· Stale')).not.toBeInTheDocument());
    await userEvent.click(within(chartAlert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(within(chart).queryByRole('alert')).not.toBeInTheDocument());
  });

  it('offers a guest the public figures only: no own totals, no request for them, nothing broken', async () => {
    fakeAnalyticsServer(mock);
    useStore.setState({ isAuthenticated: false });
    renderPage();

    await within(card('Posts')).findByText('60');
    expect(card('Posts')).toBeInTheDocument();
    expect(card('Comments')).toBeInTheDocument();
    expect(screen.queryByText('Your posts')).not.toBeInTheDocument();
    expect(screen.queryByText('Upvotes you received')).not.toBeInTheDocument();
    expect(screen.queryByText('Not available')).not.toBeInTheDocument();
    expect(requestsTo(mock, '/analytics/me')).toHaveLength(0);
  });
});

describe('category distribution integration', () => {
  it('keeps public totals, API shares, the graph and the table consistent for both windows', async () => {
    fakeAnalyticsServer(mock);
    useStore.setState({ isAuthenticated: false });
    renderPage();
    const categories = screen.getByRole('region', { name: 'Posts by category' });
    for (const period of ['7d', '30d'] as const) {
      if (period === '30d')
        await userEvent.click(screen.getByRole('radio', { name: 'Last 30 days' }));
      const expected = DEFAULT_ANALYTICS.categories(period);
      await within(categories).findByText(`${expected.totalPosts} public posts`);
      expect(expected.totalPosts).toBe(DEFAULT_ANALYTICS.activity(period, {}).totalPosts);
      expect(expected.totalPosts).toBe(DEFAULT_ANALYTICS.comparison(period, {}).posts.current);
      const toggle = within(categories).getByRole('button', { name: 'Category data table' });
      if (toggle.getAttribute('aria-expanded') === 'false') await userEvent.click(toggle);
      const table = within(categories).getByRole('table');
      for (const row of expected.categories) {
        const header = within(table).getByRole('rowheader', {
          name: row.category?.name ?? 'No category',
        });
        expect(header.parentElement).toHaveTextContent(String(row.posts));
      }
      expect(
        requestsTo(mock, '/analytics/public/categories').filter(
          (request) => request.params.period === period
        )
      ).toHaveLength(1);
    }
    expect(requestsTo(mock, '/analytics/me')).toHaveLength(0);
    expect(mock.history.post).toHaveLength(0);
  });

  it('isolates a category failure from activity and the other dashboard sections', async () => {
    fakeAnalyticsServer(mock);
    mock.onGet('/analytics/public/categories').reply(500);
    renderPage();
    expect(await screen.findByRole('group', { name: /^Posts per day/ })).toBeInTheDocument();
    const categories = screen.getByRole('region', { name: 'Posts by category' });
    expect(await within(categories).findByRole('alert')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Hot this week' })).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('CSV export of the displayed tables (PWDRZ-192)', () => {
  const activityCard = () => screen.getByRole('region', { name: 'Posts and comments by day' });
  const categoryCard = () => screen.getByRole('region', { name: 'Posts by category' });
  const activityButton = () =>
    within(activityCard()).findByRole('button', { name: 'Download CSV of the daily activity' });
  const categoryButton = () =>
    within(categoryCard()).findByRole('button', { name: 'Download CSV of the posts by category' });

  /** The last file the page offered: its name and the cells it holds. */
  async function lastFile() {
    const [blob, filename] = vi.mocked(downloadFile).mock.calls.at(-1)!;
    return { filename, cells: parseCsv(await blobText(blob)), blob };
  }

  it('downloads the daily activity of the window, row by row as the table shows it', async () => {
    fakeAnalyticsServer(mock);
    renderPage();
    const button = await activityButton();
    await userEvent.click(within(activityCard()).getByRole('button', { name: 'Data table' }));
    const shown = within(within(activityCard()).getByRole('table'))
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getByRole('rowheader').textContent);

    await userEvent.click(button);

    const { filename, cells, blob } = await lastFile();
    const week = DEFAULT_ANALYTICS.activity('7d', {});
    expect(filename).toBe('orbita-activity-7d-all-2026-11-18.csv');
    expect(blob.type).toBe('text/csv;charset=utf-8');
    const [, ...rows] = cells;
    expect(rows).toHaveLength(week.days.length);
    expect(rows.map((row) => [row[5], row[6], row[7]])).toEqual(
      week.days.map((day) => [day.date, String(day.posts), String(day.comments)])
    );
    // The same days, in the same order, as the rows on the page.
    expect(
      rows.map((row) =>
        new Date(`${row[5]}T00:00:00Z`).toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          timeZone: 'UTC',
        })
      )
    ).toEqual(shown.map((text) => text!.replace(/ \(.*\)$/, '')));
    for (const row of rows) {
      expect([row[0], row[1], ...row.slice(2, 5)]).toEqual([
        'Last 7 days',
        'All categories',
        week.windowStart,
        week.windowEnd,
        week.generatedAt,
      ]);
    }
  });

  it('exports the new selection when the window changes, from the new response', async () => {
    fakeAnalyticsServer(mock);
    renderPage();
    await userEvent.click(await activityButton());
    expect((await lastFile()).filename).toContain('-7d-');

    await userEvent.click(screen.getByRole('radio', { name: 'Last 30 days' }));
    await userEvent.click(await activityButton());

    const { filename, cells } = await lastFile();
    const month = DEFAULT_ANALYTICS.activity('30d', {});
    expect(filename).toBe('orbita-activity-30d-all-2026-11-18.csv');
    expect(cells.slice(1)).toHaveLength(month.days.length);
    expect(cells[1][0]).toBe('Last 30 days');
    expect(cells[1][2]).toBe(month.windowStart);
  });

  it('can be used from the keyboard alone', async () => {
    fakeAnalyticsServer(mock);
    renderPage();
    const button = await activityButton();

    button.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');

    expect(vi.mocked(downloadFile)).toHaveBeenCalledTimes(2);
    expect(button).toHaveFocus();
  });

  it('downloads the category table, each row as the table shows it, with "No category" last', async () => {
    fakeAnalyticsServer(mock);
    renderPage();
    await userEvent.click(await categoryButton());

    const { filename, cells } = await lastFile();
    const data = DEFAULT_ANALYTICS.categories('7d');
    expect(filename).toBe('orbita-categories-7d-2026-11-18.csv');
    const [, ...rows] = cells;
    expect(rows.map((row) => [row[4], row[6]])).toEqual(
      data.categories.map((row) => [row.category?.name ?? 'No category', String(row.posts)])
    );
    expect(rows.at(-1)![4]).toBe('No category');
    await userEvent.click(
      within(categoryCard()).getByRole('button', { name: 'Category data table' })
    );
    const table = within(within(categoryCard()).getByRole('table'));
    for (const row of rows) {
      expect(table.getByRole('rowheader', { name: row[4] }).parentElement).toHaveTextContent(
        Number(row[6]).toLocaleString('en-US')
      );
    }
  });

  it('asks the server for nothing and sends nothing when it exports', async () => {
    fakeAnalyticsServer(mock);
    renderPage();
    const button = await activityButton();
    await categoryButton();
    const before = mock.history.get.length;

    await userEvent.click(button);
    await userEvent.click(await categoryButton());

    expect(mock.history.get).toHaveLength(before);
    expect(mock.history.post).toHaveLength(0);
    expect(mock.history.put).toHaveLength(0);
  });

  it('offers nothing to download while a table is loading or has failed, and does not invent data', async () => {
    fakeAnalyticsServer(mock);
    mock.onGet('/analytics/public/activity').reply(() => new Promise(() => {}));
    mock.onGet('/analytics/public/categories').reply(500, { detail: 'PSQLException' });
    renderPage();

    expect(await within(categoryCard()).findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Download CSV/ })).toBeNull();
    expect(downloadFile).not.toHaveBeenCalled();
  });

  it('offers nothing to download for a response with no days: the chart says so, and no table is made up', async () => {
    fakeAnalyticsServer(mock, {
      activity: (period) => ({ ...DEFAULT_ANALYTICS.activity(period, {}), days: [] }),
    });
    renderPage();

    expect(
      await within(activityCard()).findByText('No public posts or comments in this window yet.')
    ).toBeInTheDocument();
    expect(
      within(activityCard()).queryByRole('button', { name: /Download CSV/ })
    ).not.toBeInTheDocument();
    expect(downloadFile).not.toHaveBeenCalled();
  });

  it('cannot export figures that could not be refreshed, and says why, with the focus kept', async () => {
    fakeAnalyticsServer(mock);
    const { client } = renderPage();
    const button = await activityButton();
    const category = await categoryButton();

    mock.resetHandlers();
    mock.onGet('/analytics/public/activity').reply(500, { detail: 'PSQLException' });
    mock.onGet('/analytics/public/categories').reply(500, { detail: 'PSQLException' });
    await client.invalidateQueries({ queryKey: ['/analytics/public/activity'] });
    await client.invalidateQueries({ queryKey: ['/analytics/public/categories'] });

    await waitFor(() => expect(button).toHaveAttribute('aria-disabled', 'true'));
    expect(button).toHaveAccessibleDescription(/could not be refreshed/i);
    expect(category).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(category);
    button.focus();
    await userEvent.keyboard('{Enter}');
    expect(downloadFile).not.toHaveBeenCalled();
    expect(button).toHaveFocus();

    // Once the answers are good again, the export is back, with the new figures.
    mock.resetHandlers();
    fakeAnalyticsServer(mock);
    await userEvent.click(within(activityCard()).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'));
    await userEvent.click(button);
    expect(downloadFile).toHaveBeenCalledTimes(1);
  });

  it('cannot export figures while they are being refreshed', async () => {
    fakeAnalyticsServer(mock);
    const { client } = renderPage();
    const button = await activityButton();

    mock.resetHandlers();
    mock.onGet('/analytics/public/activity').reply(() => new Promise(() => {}));
    void client.invalidateQueries({ queryKey: ['/analytics/public/activity'] });

    await waitFor(() => expect(button).toHaveAttribute('aria-disabled', 'true'));
    expect(button).toHaveAccessibleDescription(/being refreshed/i);
    await userEvent.click(button);
    expect(downloadFile).not.toHaveBeenCalled();
  });
});
