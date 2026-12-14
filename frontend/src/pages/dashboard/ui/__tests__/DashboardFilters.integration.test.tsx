import { transferableAbortController } from 'node:util';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { vi } from 'vitest';
import DashboardPage from '@/pages/dashboard/ui/DashboardPage';
import { apiClient } from '@/shared/api/client/api';
import { downloadFile } from '@/shared/lib/downloadFile';
import { blobText, parseCsv } from '@/test/csvParse';
import { useStore } from '@/store';
import {
  DEFAULT_ANALYTICS,
  fakeAnalyticsServer,
  makeComparison,
  makeOpeningsActivity,
  requestsTo,
  withOpenings,
  type AnalyticsData,
  type Scope,
} from '@/test/fakeAnalyticsServer';

/**
 * The dashboard's category selection and openings metric (PWDRZ-208), through the real router (the
 * address, Back, history), the real hooks and the real ApiClient. Only the network is faked, and it
 * answers as the contract documents: the same figures for a selection that the API gives.
 */

// The real router: the address, Back and the history are what this file is about.
vi.unmock('react-router');
// jsdom's controller is incompatible with Node 24's native Request used by the data router.
vi.stubGlobal('AbortController', transferableAbortController().constructor);
afterAll(() => vi.unstubAllGlobals());

vi.mock('@/shared/lib/downloadFile', () => ({ downloadFile: vi.fn() }));
vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;

const category = (id: number, name: string) => ({
  id,
  name,
  slug: name.toLowerCase(),
  description: null,
  displayOrder: id,
  visible: true,
  createdAt: '2026-01-01T00:00:00Z',
});
const CATEGORIES = [category(1, 'Gaming'), category(2, 'Science')];

const kind = (scope: Scope) =>
  scope.categoryId === 2 ? 'science' : scope.uncategorized ? 'none' : 'all';
const POSTS = { all: 60, science: 21, none: 4 } as const;
const COMMENTS = { all: 100, science: 33, none: 6 } as const;
const DAYS = {
  all: [20, 30, 10],
  science: [5, 10, 6],
  none: [1, 2, 1],
} as const;
const COLLECTED_FROM = '2026-11-17T08:00:00Z';

const scoped: Partial<AnalyticsData> = {
  activity: (period, scope) => {
    const posts = DAYS[kind(scope)];
    return makeOpeningsActivity(
      [
        ['2026-11-16', posts[0], 3, null],
        ['2026-11-17', posts[1], 4, 3],
        ['2026-11-18', posts[2], 5, 0],
      ],
      period,
      COLLECTED_FROM,
      scope
    );
  },
  comparison: (period, scope) => {
    const base = makeComparison(POSTS[kind(scope)], COMMENTS[kind(scope)], period);
    return {
      ...withOpenings(base, {
        current: { coverage: 'PARTIAL', openings: 3 },
        previous: { coverage: 'NONE', openings: null },
        collectedFrom: COLLECTED_FROM,
      }),
      categoryId: scope.categoryId ?? null,
      uncategorized: Boolean(scope.uncategorized),
    };
  },
};

function renderAt(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(
    [
      { path: '/dashboard', element: <DashboardPage /> },
      { path: '/forum', element: <p>The forum</p> },
    ],
    { initialEntries: [url] }
  );
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  return { router, client };
}

const select = () => screen.findByRole('combobox', { name: 'Category' });
/** Chooses an option once the list of categories has loaded into the select. */
async function choose(label: string) {
  const control = await select();
  await waitFor(() =>
    expect(within(control).getByRole('option', { name: label })).toBeInTheDocument()
  );
  await userEvent.selectOptions(control, label);
  return control;
}
const keyFigures = () => screen.getByRole('region', { name: 'Key figures' });
const chart = () => screen.getByRole('region', { name: 'Posts and comments by day' });
const comparison = () => screen.getByRole('region', { name: 'Compared with the previous period' });
const sidebar = () => screen.getByRole('region', { name: 'Community activity' });
const activityRequests = () => requestsTo(mock, '/analytics/public/activity');
const comparisonRequests = () => requestsTo(mock, '/analytics/public/comparison');

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/forum/categories').reply(200, CATEGORIES);
  fakeAnalyticsServer(mock, scoped);
  useStore.setState({ isAuthenticated: false, isInitialized: true });
});
afterEach(() => {
  mock.restore();
  vi.restoreAllMocks();
});

describe('choosing a category', () => {
  it('offers all categories, every category and the posts without one, in that order, named for assistive technology', async () => {
    renderAt('/dashboard');

    const control = await select();
    await waitFor(() => expect(within(control).getAllByRole('option')).toHaveLength(4));
    expect(
      within(control)
        .getAllByRole('option')
        .map((option) => option.textContent)
    ).toEqual(['All categories', 'Gaming', 'Science', 'Uncategorized']);
    expect(control).toHaveValue('all');
  });

  it('asks the API for the whole platform first, with no category', async () => {
    renderAt('/dashboard');
    await select();
    await screen.findByRole('group', { name: /^Posts per day/ });

    expect(activityRequests()[0].params).toEqual({ period: '7d' });
    expect(comparisonRequests()[0].params).toEqual({ period: '7d' });
  });

  it('asks both blocks for the chosen category, by its id, and shows its figures with the words that say so', async () => {
    renderAt('/dashboard');
    const control = await choose('Science');

    await waitFor(() =>
      expect(activityRequests().at(-1)!.params).toEqual({ period: '7d', categoryId: 2 })
    );
    expect(comparisonRequests().at(-1)!.params).toEqual({ period: '7d', categoryId: 2 });
    await waitFor(() => expect(keyFigures()).toHaveTextContent(/Posts\s*21/));
    expect(keyFigures()).toHaveTextContent(/Comments\s*33/);
    for (const block of [keyFigures(), chart(), comparison(), sidebar()]) {
      expect(within(block).getByText('Category: Science')).toBeVisible();
    }
    expect(control).toHaveValue('2');
  });

  it('asks for the posts without a category, and says that', async () => {
    renderAt('/dashboard');
    await choose('Uncategorized');

    await waitFor(() =>
      expect(activityRequests().at(-1)!.params).toEqual({ period: '7d', uncategorized: true })
    );
    expect(comparisonRequests().at(-1)!.params).toEqual({ period: '7d', uncategorized: true });
    await waitFor(() => expect(keyFigures()).toHaveTextContent(/Posts\s*4/));
    expect(within(chart()).getByText('Uncategorized')).toBeVisible();
  });

  it('goes back to all categories, and the figures with it', async () => {
    renderAt('/dashboard?categoryId=2');
    const control = await select();
    await waitFor(() => expect(keyFigures()).toHaveTextContent(/Posts\s*21/));

    await userEvent.selectOptions(control, 'All categories');

    await waitFor(() => expect(keyFigures()).toHaveTextContent(/Posts\s*60/));
    expect(within(chart()).getByText('All categories')).toBeVisible();
  });

  it('can be reached with Tab after the window choice, and chosen without a pointer', async () => {
    renderAt('/dashboard');
    const control = await select();
    await waitFor(() => expect(within(control).getAllByRole('option')).toHaveLength(4));
    const user = userEvent.setup();

    screen.getByRole('radio', { name: 'Last 7 days' }).focus();
    await user.tab();
    expect(control).toHaveFocus();
    await user.selectOptions(control, 'Science');

    await waitFor(() => expect(activityRequests().at(-1)!.params.categoryId).toBe(2));
    expect(control).toHaveFocus();
  });

  it('keeps the window and the metric when the category changes, and the category when the window does', async () => {
    renderAt('/dashboard?period=30d&metric=comments');
    await choose('Science');

    await waitFor(() =>
      expect(activityRequests().at(-1)!.params).toEqual({ period: '30d', categoryId: 2 })
    );
    expect(screen.getByRole('radio', { name: 'Last 30 days' })).toBeChecked();
    expect(within(chart()).getByRole('radio', { name: 'Comments' })).toBeChecked();

    await userEvent.click(screen.getByRole('radio', { name: 'Last 7 days' }));

    await waitFor(() =>
      expect(activityRequests().at(-1)!.params).toEqual({ period: '7d', categoryId: 2 })
    );
  });
});

describe('the address', () => {
  it('holds the selection with the names of the API and the forum, so a reload and a shared link show the same', async () => {
    const { router } = renderAt('/dashboard?period=30d');
    await choose('Science');
    await userEvent.click(within(chart()).getByRole('radio', { name: 'Openings' }));

    await waitFor(() =>
      expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toEqual({
        period: '30d',
        categoryId: '2',
        metric: 'openings',
      })
    );
  });

  it('opens on what the address says: window, metric and category, and asks the API for exactly that', async () => {
    renderAt('/dashboard?period=30d&metric=openings&categoryId=2');

    expect(await select()).toHaveValue('2');
    expect(screen.getByRole('radio', { name: 'Last 30 days' })).toBeChecked();
    expect(within(chart()).getByRole('radio', { name: 'Openings' })).toBeChecked();
    await waitFor(() =>
      expect(activityRequests()[0].params).toEqual({ period: '30d', categoryId: 2 })
    );
    expect(comparisonRequests()[0].params).toEqual({ period: '30d', categoryId: 2 });
    expect(
      await screen.findByRole('img', {
        name: /^Openings per day, Last 30 days, Category: Science, UTC/,
      })
    ).toBeVisible();
  });

  it('replaces the entry when a setting changes, so Back does not step through every choice', async () => {
    const { router } = renderAt('/dashboard');
    await choose('Science');

    await waitFor(() => expect(router.state.location.search).toContain('categoryId=2'));

    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('shows all categories and says why for an address that asks for something that makes no sense', async () => {
    renderAt('/dashboard?categoryId=3&uncategorized=true');

    expect(
      await screen.findByText('That category selection is not valid. Showing all categories.')
    ).toBeVisible();
    expect(await select()).toHaveValue('all');
    await screen.findByRole('group', { name: /^Posts per day/ });
    expect(activityRequests().every((call) => call.params.categoryId === undefined)).toBe(true);
    expect(activityRequests().every((call) => call.params.uncategorized === undefined)).toBe(true);
  });

  it.each(['abc', '0', '-1', '1.5'])('does not ask the API for the category %j', async (value) => {
    renderAt(`/dashboard?categoryId=${value}`);

    await screen.findByText('That category selection is not valid. Showing all categories.');
    await screen.findByRole('group', { name: /^Posts per day/ });
    expect(activityRequests().some((call) => call.params.categoryId !== undefined)).toBe(false);
  });

  it('shows all categories and says why for a category the list does not have, and never asks the API for it', async () => {
    renderAt('/dashboard?categoryId=99');

    expect(
      await screen.findByText('That category is not available. Showing all categories.')
    ).toBeVisible();
    expect(await select()).toHaveValue('all');
    await screen.findByRole('group', { name: /^Posts per day/ });
    await waitFor(() => expect(activityRequests().at(-1)!.params).toEqual({ period: '7d' }));
  });

  it('waits for the list of categories before it asks for the category of the address, and shows loading meanwhile', async () => {
    mock.onGet('/forum/categories').reply(() => new Promise(() => {}));
    renderAt('/dashboard?categoryId=2');

    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(activityRequests()).toHaveLength(0);
    expect(comparisonRequests()).toHaveLength(0);
    expect(await screen.findByRole('status', { name: 'Loading comparison' })).toBeVisible();
    expect(await select()).toHaveValue('2');
  });

  it('asks for the category of the address as soon as the list has it, and only then', async () => {
    let release!: () => void;
    mock.onGet('/forum/categories').reply(
      () =>
        new Promise((resolve) => {
          release = () => resolve([200, CATEGORIES]);
        })
    );
    renderAt('/dashboard?categoryId=2');
    await waitFor(() => expect(release).toBeDefined());
    expect(activityRequests()).toHaveLength(0);

    release();

    await waitFor(() =>
      expect(activityRequests()[0].params).toEqual({ period: '7d', categoryId: 2 })
    );
    expect(comparisonRequests()[0].params).toEqual({ period: '7d', categoryId: 2 });
    expect(requestsTo(mock, '/analytics/public/activity')).toHaveLength(1);
  });

  it('asks for nothing with a category in it when the list says the category is not there', async () => {
    renderAt('/dashboard?categoryId=99');

    await screen.findByText('That category is not available. Showing all categories.');
    await screen.findByRole('group', { name: /^Posts per day/ });
    expect(activityRequests().every((call) => call.params.categoryId === undefined)).toBe(true);
    expect(comparisonRequests().every((call) => call.params.categoryId === undefined)).toBe(true);
  });

  it('keeps the selection of a shared link when the categories cannot be loaded, and says so', async () => {
    mock.onGet('/forum/categories').reply(500, { detail: 'PSQLException secret-host' });
    renderAt('/dashboard?categoryId=2');

    expect(await screen.findByText('The categories could not be loaded.')).toBeVisible();
    expect(screen.queryByText(/PSQLException|secret-host/)).toBeNull();
    expect(await select()).toHaveValue('2');
    expect(activityRequests()[0].params).toEqual({ period: '7d', categoryId: 2 });
    expect(within(chart()).getByText('Category 2')).toBeVisible();
  });
});

describe('opening a list from the figures, and coming back', () => {
  it('opens the posts of that day and of the selected category, in the forum, with the same filters it reads', async () => {
    const { router } = renderAt('/dashboard?categoryId=2');
    await select();
    const graph = await screen.findByRole('group', { name: /^Posts per day/ });

    const link = await within(graph).findByRole('link', {
      name: /Open 10 posts in Science on Nov 17, 2026, UTC/,
    });

    const url = new URL(link.getAttribute('href')!, 'https://orbita.example');
    expect(url.pathname).toBe('/forum');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      createdFrom: '2026-11-17T00:00:00Z',
      createdTo: '2026-11-18T00:00:00Z',
      categoryId: '2',
      categoryName: 'Science',
    });
    await userEvent.click(link);
    await waitFor(() => expect(router.state.location.pathname).toBe('/forum'));
  });

  it('keeps the selection, the window and the metric when the user comes back', async () => {
    const { router } = renderAt('/dashboard?period=7d&categoryId=2');
    const graph = await screen.findByRole('group', { name: /^Posts per day/ });
    await userEvent.click(
      await within(graph).findByRole('link', { name: /Open 10 posts in Science/ })
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/forum'));

    await router.navigate(-1);

    expect(await select()).toHaveValue('2');
    await waitFor(() => expect(keyFigures()).toHaveTextContent(/Posts\s*21/));
    expect(router.state.location.search).toBe('?period=7d&categoryId=2');
  });

  it('carries the category of the posts without one too', async () => {
    renderAt('/dashboard?uncategorized=true');
    const graph = await screen.findByRole('group', { name: /^Posts per day/ });

    const link = await within(graph).findByRole('link', {
      name: /Open 2 posts without a category on Nov 17/,
    });

    expect(
      new URL(link.getAttribute('href')!, 'https://orbita.example').searchParams.get(
        'uncategorized'
      )
    ).toBe('true');
  });

  it('has no list behind a count of openings: they are not posts, and nobody is named', async () => {
    renderAt('/dashboard?metric=openings');
    await screen.findByRole('img', { name: /^Openings per day/ });
    await userEvent.click(within(chart()).getByRole('button', { name: 'Data table' }));

    expect(within(chart()).queryAllByRole('link')).toHaveLength(0);
    expect(within(within(chart()).getByRole('table')).queryByRole('link')).toBeNull();
  });
});

describe('what is global stays global, and says so', () => {
  it('asks the category and the top-posts blocks for the whole platform whatever is chosen, and tells the reader', async () => {
    renderAt('/dashboard?categoryId=2');
    await select();
    const distribution = screen.getByRole('region', { name: 'Posts by category' });
    const top = screen.getByRole('region', { name: 'Most active posts' });

    await waitFor(() =>
      expect(
        within(distribution).getByText(
          'Not filtered by category: this block covers all categories.'
        )
      ).toBeVisible()
    );
    expect(
      within(top).getByText('Not filtered by category: this block covers all categories.')
    ).toBeVisible();
    for (const url of ['/analytics/public/categories', '/analytics/trending-posts']) {
      expect(requestsTo(mock, url).every((call) => call.params.categoryId === undefined)).toBe(
        true
      );
      expect(requestsTo(mock, url).every((call) => call.params.uncategorized === undefined)).toBe(
        true
      );
    }
  });

  it('says nothing about it when all categories are shown: nothing could look filtered', async () => {
    renderAt('/dashboard');
    await select();
    await screen.findByRole('group', { name: /^Posts per day/ });

    expect(screen.queryByText(/Not filtered by category/)).toBeNull();
  });
});

describe('the openings, and since when they are counted', () => {
  it('draws the days before the collection as not measured, a measured quiet day as 0, and says since when', async () => {
    renderAt('/dashboard?metric=openings');
    const graph = await screen.findByRole('img', { name: /^Openings per day/ });

    expect(graph).toHaveAccessibleName(
      /Nov 16, 2026: not measured, Nov 17, 2026: 3 openings, Nov 18, 2026: 0 openings/
    );
    expect(
      within(chart()).getByText(
        'Openings are counted from Nov 17, 2026 UTC. Earlier days are not zero.'
      )
    ).toBeVisible();
    await userEvent.click(within(chart()).getByRole('button', { name: 'Data table' }));
    const rows = within(within(chart()).getByRole('table')).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getByRole('cell').textContent)).toEqual([
      'Not measured',
      '3',
      '0',
    ]);
  });

  it('keeps posts and comments free of that note: they need no collection', async () => {
    renderAt('/dashboard');
    await screen.findByRole('group', { name: /^Posts per day/ });

    expect(within(chart()).queryByText(/Openings are counted from/)).toBeNull();
  });

  it('writes the openings of the window and says they are of the measured days', async () => {
    renderAt('/dashboard?metric=openings');
    await screen.findByRole('img', { name: /^Openings per day/ });

    expect(within(chart()).getByText('3 openings on the days measured')).toBeVisible();
  });

  it('explains in the chart what the figures count, and that hiding or moving a post changes them', async () => {
    renderAt('/dashboard?categoryId=2');
    await screen.findByRole('group', { name: /^Posts per day/ });

    expect(
      within(chart()).getByText(
        /count the records that are public now, by the current category of each post/i
      )
    ).toBeVisible();
  });
});

describe('the openings in the key figures and the comparison', () => {
  const asComparison = (
    current: { coverage: 'FULL' | 'PARTIAL' | 'NONE'; openings: number | null },
    previous: { coverage: 'FULL' | 'PARTIAL' | 'NONE'; openings: number | null },
    extra: { change?: number; changePercent?: number | null } = {}
  ): Partial<AnalyticsData> => ({
    ...scoped,
    comparison: (period, scope) => ({
      ...withOpenings(makeComparison(60, 100, period), {
        current,
        previous,
        collectedFrom: COLLECTED_FROM,
        ...extra,
      }),
      categoryId: scope.categoryId ?? null,
      uncategorized: Boolean(scope.uncategorized),
    }),
  });
  const openingsRow = () =>
    within(within(comparison()).getByRole('table')).getByRole('row', { name: /^Openings/ });

  it('compares two fully covered windows: values, an increase and a percentage', async () => {
    mock.reset();
    mock.onGet('/forum/categories').reply(200, CATEGORIES);
    fakeAnalyticsServer(
      mock,
      asComparison(
        { coverage: 'FULL', openings: 70 },
        { coverage: 'FULL', openings: 35 },
        { change: 35, changePercent: 100 }
      )
    );
    renderAt('/dashboard');

    const row = await waitFor(() => openingsRow());
    const cells = within(row).getAllByRole('cell');
    expect(cells.map((cell) => cell.textContent)).toEqual([
      '70',
      '35',
      expect.stringContaining('+35'),
      '+100.0%',
    ]);
    expect(keyFigures()).toHaveTextContent(/Openings\s*70/);
    expect(within(keyFigures()).getByText('vs previous period: 35')).toBeVisible();
    expect(within(keyFigures()).queryByText(/Not comparable/)).toBeNull();
    expect(within(comparison()).queryByText(/Openings are counted from/)).toBeNull();
    // The rows are in one order: posts, comments, openings.
    expect(
      within(within(comparison()).getByRole('table'))
        .getAllByRole('rowheader')
        .map((header) => header.textContent)
    ).toEqual(['Posts', 'Comments', 'Openings']);
  });

  it('shows a real zero baseline as a change with no percentage, and never invents growth', async () => {
    mock.reset();
    mock.onGet('/forum/categories').reply(200, CATEGORIES);
    fakeAnalyticsServer(
      mock,
      asComparison(
        { coverage: 'FULL', openings: 9 },
        { coverage: 'FULL', openings: 0 },
        { change: 9, changePercent: null }
      )
    );
    renderAt('/dashboard');

    const cells = within(await waitFor(() => openingsRow())).getAllByRole('cell');
    expect(cells[1]).toHaveTextContent('0');
    expect(cells[2]).toHaveTextContent('+9');
    expect(cells[3]).toHaveTextContent('n/a');
    expect(cells[3]).not.toHaveTextContent('%');
  });

  it('shows the openings of a window that is only partly covered, says since when, and compares nothing', async () => {
    mock.reset();
    mock.onGet('/forum/categories').reply(200, CATEGORIES);
    fakeAnalyticsServer(
      mock,
      asComparison(
        { coverage: 'PARTIAL', openings: 12 },
        { coverage: 'NONE', openings: null },
        { change: 12, changePercent: 100 }
      )
    );
    renderAt('/dashboard');

    const cells = within(await waitFor(() => openingsRow())).getAllByRole('cell');
    expect(cells[0]).toHaveTextContent('12');
    expect(cells[0]).toHaveTextContent('counted from Nov 17, 2026 UTC');
    expect(cells[1]).toHaveTextContent('Not collected');
    expect(cells[2]).toHaveTextContent('Not comparable');
    expect(cells[3]).toHaveTextContent('Not comparable');
    expect(cells[3]).not.toHaveTextContent('%');
    expect(keyFigures()).toHaveTextContent(/Openings\s*12/);
    expect(within(keyFigures()).queryByText(/\+12/)).toBeNull();
    expect(within(keyFigures()).getByText('Not comparable with the previous period')).toBeVisible();
    expect(within(keyFigures()).getByText('Counted from Nov 17, 2026 UTC')).toBeVisible();
    expect(
      within(comparison()).getByText(/Openings are counted from Nov 17, 2026 UTC/)
    ).toBeVisible();
  });

  it('shows "Not collected", never 0, for a window with no collection at all', async () => {
    mock.reset();
    mock.onGet('/forum/categories').reply(200, CATEGORIES);
    fakeAnalyticsServer(
      mock,
      asComparison({ coverage: 'NONE', openings: null }, { coverage: 'NONE', openings: null })
    );
    renderAt('/dashboard');

    const cells = within(await waitFor(() => openingsRow())).getAllByRole('cell');
    expect(cells.map((cell) => cell.textContent)).toEqual([
      'Not collected',
      'Not collected',
      'Not comparable',
      'Not comparable',
    ]);
    expect(within(keyFigures()).getByText('Not collected')).toBeVisible();
    expect(keyFigures()).not.toHaveTextContent(/Openings\s*0/);
  });

  it('has the same values for a narrow screen, as groups with a name for each figure', async () => {
    mock.reset();
    mock.onGet('/forum/categories').reply(200, CATEGORIES);
    fakeAnalyticsServer(
      mock,
      asComparison(
        { coverage: 'FULL', openings: 70 },
        { coverage: 'FULL', openings: 35 },
        { change: 35, changePercent: 100 }
      )
    );
    renderAt('/dashboard');

    const mobile = within(
      await within(comparison()).findByRole('group', { name: 'Comparison values' })
    );
    expect(mobile.getByRole('heading', { name: 'Openings' })).toBeVisible();
    expect(mobile.getAllByText('Previous')).toHaveLength(3);
    expect(mobile.getByText('70')).toBeVisible();
  });

  it('shows the filtered openings of the selected category in the same places', async () => {
    renderAt('/dashboard?categoryId=2');
    await screen.findByRole('group', { name: /^Posts per day/ });

    await waitFor(() => expect(within(comparison()).getByText('Category: Science')).toBeVisible());
    expect(within(sidebar()).getByText('Category: Science')).toBeVisible();
    expect(within(sidebar()).getByText('Openings')).toBeVisible();
  });

  it('says in the summary, as the card does, since when a partly covered count is counted', async () => {
    renderAt('/dashboard');
    await screen.findByRole('group', { name: /^Posts per day/ });

    const entry = await waitFor(() => within(sidebar()).getByText(/^Current 3 \(counted from/));

    expect(entry).toHaveTextContent('Current 3 (counted from Nov 17, 2026 UTC) · Not comparable');
  });
});

describe('the downloaded file follows the selection (PWDRZ-192)', () => {
  it('names the selection and carries the openings of the days shown, on every row', async () => {
    renderAt('/dashboard?categoryId=2');
    const button = await screen.findByRole('button', {
      name: 'Download CSV of the daily activity',
    });
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'));

    await userEvent.click(button);

    const [blob] = vi.mocked(downloadFile).mock.calls.at(-1)!;
    const [header, ...rows] = parseCsv(await blobText(blob));
    expect(header.slice(0, 2)).toEqual(['Period', 'Category selection']);
    expect(rows.every((row) => row[1] === 'Category: Science')).toBe(true);
    expect(rows.map((row) => row.slice(6, 9))).toEqual([
      ['5', '3', 'Not measured'],
      ['10', '4', '3'],
      ['6', '5', '0'],
    ]);
  });

  it('says Uncategorized for the posts without a category', async () => {
    renderAt('/dashboard?uncategorized=true');
    const button = await screen.findByRole('button', {
      name: 'Download CSV of the daily activity',
    });
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'));

    await userEvent.click(button);

    const [blob] = vi.mocked(downloadFile).mock.calls.at(-1)!;
    expect(parseCsv(await blobText(blob))[1][1]).toBe('Uncategorized');
  });
});

describe('when something fails', () => {
  it('does not show a figure it does not have: the chart and the key figures say so, and the selection stays', async () => {
    mock.reset();
    mock.onGet('/forum/categories').reply(200, CATEGORIES);
    mock.onGet('/analytics/public/activity').reply(500, { detail: 'PSQLException' });
    mock.onGet('/analytics/public/comparison').reply(500, { detail: 'PSQLException' });
    mock.onGet('/analytics/public/categories').reply(200, DEFAULT_ANALYTICS.categories('7d'));
    mock.onGet('/analytics/trending-posts').reply(200, []);
    renderAt('/dashboard?categoryId=2&metric=openings');

    expect(await within(chart()).findByRole('alert')).toBeInTheDocument();
    expect((await screen.findAllByText('Comparison could not be loaded')).length).toBeGreaterThan(
      0
    );
    expect(keyFigures()).not.toHaveTextContent(/Openings\s*\d/);
    expect(document.body).not.toHaveTextContent('PSQLException');
    expect(await select()).toHaveValue('2');
  });

  it('does not show the figures of another selection while a new one is loading', async () => {
    renderAt('/dashboard');
    await waitFor(() => expect(keyFigures()).toHaveTextContent(/Posts\s*60/));
    mock
      .onGet('/analytics/public/comparison', { params: { period: '7d', categoryId: 2 } })
      .reply(() => new Promise(() => {}));
    mock.resetHandlers();
    mock.onGet('/forum/categories').reply(200, CATEGORIES);
    mock.onGet('/analytics/public/comparison').reply(() => new Promise(() => {}));
    mock.onGet('/analytics/public/activity').reply(() => new Promise(() => {}));

    await choose('Science');

    await waitFor(() => expect(keyFigures()).not.toHaveTextContent(/Posts\s*60/));
    expect(keyFigures()).not.toHaveTextContent(/Posts\s*21/);
  });
});
