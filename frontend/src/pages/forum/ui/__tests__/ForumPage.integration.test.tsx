import { transferableAbortController } from 'node:util';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { vi } from 'vitest';
import ForumPage from '@/pages/forum/ui/ForumPage';
import { apiClient } from '@/shared/api/client/api';
import type { PostSummaryDto as PostSummary } from '@/shared/api/generated/models/postSummaryDto.dto';
import { useStore } from '@/store';
import { makePost } from '@/test/fakeAnalyticsServer';

/**
 * ForumPage (the main page) -> the filters and the sort tabs -> the feed query -> the real ApiClient,
 * in a real router. Only the network is faked, and it answers as the API does: the order and the
 * filters are the server's, so a choice is a request.
 */

vi.unmock('react-router');
vi.mock('@/features/create-post/CreatePostButton', () => ({
  CreatePostButton: () => <button type="button">Create Post</button>,
}));

// jsdom's controller is incompatible with Node 24's native Request used by the data router.
vi.stubGlobal('AbortController', transferableAbortController().constructor);
afterAll(() => vi.unstubAllGlobals());

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;

/** The same three posts, ranked differently by each order, as in the real data. */
const BY_ORDER: Record<string, string[]> = {
  createdAt: ['Newest', 'Commented', 'Oldest'],
  voteScore: ['Oldest', 'Newest', 'Commented'],
};

const page = (titles: string[], extra: Record<string, unknown> = {}) => ({
  content: titles.map((title, index) => makePost(index + 1, title) as unknown as PostSummary),
  page: 0,
  size: 10,
  totalElements: 25,
  totalPages: 3,
  first: true,
  last: false,
  ...extra,
});

const asked = () =>
  mock.history.get.filter((request) => request.url === '/forum/posts').map((r) => r.params);
const shownTitles = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
const filtersButton = () => screen.getByRole('button', { name: /^Filters/ });
const tabs = () => screen.getByRole('navigation', { name: 'Sort posts' });

function renderForum(initial: string) {
  const router = createMemoryRouter([{ path: '/forum', Component: ForumPage }], {
    initialEntries: [initial],
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  return router;
}

beforeEach(() => {
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  mock.onGet('/forum/posts').reply((config) => {
    const sort = config.params.sort as string;
    return [200, page(BY_ORDER[sort] ?? BY_ORDER.createdAt)];
  });
  useStore.setState({ isAuthenticated: false, isInitialized: true });
});

afterEach(() => mock.restore());

describe('the main page: the forum with its filters and order', () => {
  it('has the title, Create Post, the Filters button and Hot/New/Top, then the posts', async () => {
    renderForum('/forum');

    const title = screen.getByRole('heading', { level: 1, name: 'Forum' });
    await waitFor(() => expect(shownTitles()).toEqual(BY_ORDER.createdAt));
    expect(screen.getByRole('button', { name: 'Create Post' })).toBeInTheDocument();
    // The filters and the order are under the title and before the posts, in this order.
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(title, filtersButton())).toBe(true);
    expect(follows(filtersButton(), tabs())).toBe(true);
    expect(follows(tabs(), screen.getByRole('heading', { level: 2, name: 'Newest' }))).toBe(true);
    // No topic buttons while the list is closed.
    expect(screen.queryByRole('button', { name: 'Science' })).not.toBeInTheDocument();
  });

  it('opens on New (the newest first), marks it, and shows Hot as not available instead of a link', async () => {
    renderForum('/forum');

    await waitFor(() => expect(shownTitles()).toEqual(BY_ORDER.createdAt));
    expect(asked().map((params) => params.sort)).toEqual(['createdAt']);
    expect(within(tabs()).getByRole('link', { name: 'New' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(within(tabs()).getByRole('link', { name: 'New' })).toHaveAttribute('href', '/forum');
    expect(within(tabs()).getByRole('link', { name: 'Top' })).toHaveAttribute(
      'href',
      '/forum?sort=top'
    );
    expect(within(tabs()).queryByRole('link', { name: /Hot/ })).toBeNull();
    const hot = within(tabs()).getByText('Hot').closest('[aria-disabled]');
    expect(hot).toHaveAttribute('aria-disabled', 'true');
    expect(hot).toHaveTextContent('Not available yet');
  });

  it("Top asks the server for voteScore and shows the server's order", async () => {
    const router = renderForum('/forum');
    await waitFor(() => expect(shownTitles()).toEqual(BY_ORDER.createdAt));

    await userEvent.setup().click(within(tabs()).getByRole('link', { name: 'Top' }));

    await waitFor(() => expect(asked().map((params) => params.sort)).toContain('voteScore'));
    await waitFor(() => expect(shownTitles()).toEqual(BY_ORDER.voteScore));
    expect(router.state.location.search).toBe('?sort=top');
    expect(within(tabs()).getByRole('link', { name: 'Top' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(within(tabs()).getByRole('link', { name: 'New' })).not.toHaveAttribute('aria-current');
  });

  it('opens on the order of the address, after a reload or from a shared link', async () => {
    renderForum('/forum?sort=top');

    await waitFor(() => expect(shownTitles()).toEqual(BY_ORDER.voteScore));
    expect(asked().map((params) => params.sort)).toEqual(['voteScore']);
  });

  it.each(['hot', 'best', 'lastActivityAt'])(
    'takes ?sort=%s for New instead of asking the API for it',
    async (value) => {
      renderForum(`/forum?sort=${value}`);

      await waitFor(() => expect(shownTitles()).toEqual(BY_ORDER.createdAt));
      expect(asked().map((params) => params.sort)).toEqual(['createdAt']);
      expect(within(tabs()).getByRole('link', { name: 'New' })).toHaveAttribute(
        'aria-current',
        'page'
      );
    }
  );

  it('does not show the previous order while the next one loads', async () => {
    renderForum('/forum');
    await waitFor(() => expect(shownTitles()).toEqual(BY_ORDER.createdAt));

    // The first handler that matches answers, so the held-back answer replaces the others.
    let finish: () => void = () => {};
    mock.resetHandlers();
    mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
    mock
      .onGet('/forum/posts')
      .reply(
        () => new Promise((resolve) => (finish = () => resolve([200, page(BY_ORDER.voteScore)])))
      );
    await userEvent.setup().click(within(tabs()).getByRole('link', { name: 'Top' }));

    // The New posts are gone, and a loading state says so: they would look like the Top ones.
    await waitFor(() => expect(screen.queryAllByRole('heading', { level: 2 })).toHaveLength(0));
    expect(screen.getByRole('status')).toBeInTheDocument();

    await act(async () => finish());
    await waitFor(() => expect(shownTitles()).toEqual(BY_ORDER.voteScore));
  });

  it('replaces the history entry, so Back leaves the page and does not walk the tabs', async () => {
    const router = createMemoryRouter(
      [
        { path: '/', element: null },
        { path: '/forum', Component: ForumPage },
      ],
      { initialEntries: ['/', '/forum'], initialIndex: 1 }
    );
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <RouterProvider router={router} />
      </QueryClientProvider>
    );
    await waitFor(() => expect(shownTitles()).toEqual(BY_ORDER.createdAt));
    const user = userEvent.setup();

    await user.click(within(tabs()).getByRole('link', { name: 'Top' }));
    await waitFor(() => expect(shownTitles()).toEqual(BY_ORDER.voteScore));
    await user.click(within(tabs()).getByRole('link', { name: 'New' }));
    await waitFor(() => expect(shownTitles()).toEqual(BY_ORDER.createdAt));

    await act(async () => {
      await router.navigate(-1);
    });
    expect(router.state.location.pathname).toBe('/');
  });
});

describe('the filters list', () => {
  it('opens on the button, lists the topics, and asks the server for the topic chosen', async () => {
    const router = renderForum('/forum');
    await waitFor(() => expect(shownTitles()).toEqual(BY_ORDER.createdAt));
    const user = userEvent.setup();

    await user.click(filtersButton());
    expect(filtersButton()).toHaveAttribute('aria-expanded', 'true');
    const list = screen.getByRole('group', { name: 'Filters' });
    // The topics are a labelled list inside the group.
    expect(within(list).getByRole('list', { name: 'Topic' })).toBeInTheDocument();
    expect(
      within(list)
        .getAllByRole('button')
        .map((button) => button.textContent)
    ).toEqual([
      'All',
      'AI / Tech',
      'Gaming',
      'Politics',
      'Science',
      'Business',
      'Education',
      'News',
    ]);
    expect(within(list).getByRole('button', { name: 'All' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    await user.click(within(list).getByRole('button', { name: 'Gaming' }));

    await waitFor(() =>
      expect(asked().at(-1)).toEqual(expect.objectContaining({ categorySlug: 'gaming' }))
    );
    expect(router.state.location.search).toBe('?topic=Gaming');
    // It closes, the focus is back on the button, and the choice stays in view.
    expect(screen.queryByRole('group', { name: 'Filters' })).not.toBeInTheDocument();
    expect(filtersButton()).toHaveFocus();
    expect(filtersButton()).toHaveAccessibleName('Filters, 1 applied');
    expect(screen.getByText('Topic:', { exact: false })).toHaveTextContent('Topic: Gaming');
  });

  it('keeps the order, and drops the page, when a topic is chosen', async () => {
    const router = renderForum('/forum?sort=top&page=3');
    await waitFor(() => expect(asked()).toHaveLength(1));

    await userEvent.setup().click(filtersButton());
    await userEvent.setup().click(screen.getByRole('button', { name: 'Science' }));

    await waitFor(() => expect(router.state.location.search).toBe('?sort=top&topic=Science'));
    await waitFor(() =>
      expect(asked().at(-1)).toEqual(
        expect.objectContaining({ page: 0, sort: 'voteScore', categorySlug: 'science' })
      )
    );
  });

  it('keeps the topic, and drops the page, when the order is changed', async () => {
    const router = renderForum('/forum?topic=Gaming&tag=react&page=2');
    await waitFor(() => expect(asked()).toHaveLength(1));

    await userEvent.setup().click(within(tabs()).getByRole('link', { name: 'Top' }));

    await waitFor(() =>
      expect(router.state.location.search).toBe('?topic=Gaming&tag=react&sort=top')
    );
    await waitFor(() =>
      expect(asked().at(-1)).toEqual(
        expect.objectContaining({
          page: 0,
          sort: 'voteScore',
          categorySlug: 'gaming',
          tag: 'react',
        })
      )
    );
  });

  it('counts every applied filter on the button and clears them all but the order', async () => {
    const router = renderForum(
      '/forum?sort=top&topic=Gaming&tag=react&createdFrom=2026-10-10T00:00:00Z&page=2'
    );
    mock.onGet('/forum/categories').reply(200, []);
    await waitFor(() => expect(asked()).toHaveLength(1));
    expect(filtersButton()).toHaveAccessibleName('Filters, 3 applied');
    const user = userEvent.setup();

    await user.click(filtersButton());
    await user.click(screen.getByRole('link', { name: 'Clear all filters' }));

    await waitFor(() => expect(router.state.location.search).toBe('?sort=top'));
    expect(filtersButton()).toHaveAccessibleName('Filters');
    expect(screen.queryByRole('group', { name: 'Filters' })).not.toBeInTheDocument();
  });

  it('puts the focus back on the button after Clear all filters, so the keyboard keeps its place', async () => {
    renderForum('/forum?topic=Gaming&tag=react');
    await waitFor(() => expect(asked()).toHaveLength(1));
    const user = userEvent.setup();

    await user.click(filtersButton());
    const clear = screen.getByRole('link', { name: 'Clear all filters' });
    clear.focus();
    await user.keyboard('{Enter}');

    await waitFor(() => expect(filtersButton()).toHaveAccessibleName('Filters'));
    expect(screen.queryByRole('group', { name: 'Filters' })).not.toBeInTheDocument();
    expect(filtersButton()).toHaveFocus();
  });

  it('replaces the analytics category when a topic is chosen, keeping the dates and the tag', async () => {
    const router = renderForum(
      '/forum?categoryId=42&categoryName=Old&createdFrom=2026-10-10T00:00:00Z&tag=java&sort=top&page=2'
    );
    mock.onGet('/forum/categories').reply(200, []);
    await waitFor(() => expect(asked()).toHaveLength(1));
    const user = userEvent.setup();

    await user.click(filtersButton());
    // No topic is pressed while the analytics category is the filter.
    expect(
      within(screen.getByRole('group', { name: 'Filters' }))
        .getAllByRole('button')
        .every((button) => button.getAttribute('aria-pressed') === 'false')
    ).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Gaming' }));

    await waitFor(() =>
      expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toEqual({
        createdFrom: '2026-10-10T00:00:00Z',
        tag: 'java',
        sort: 'top',
        topic: 'Gaming',
      })
    );
  });
});

describe('the filters list by keyboard', () => {
  it('opens with Enter, reaches the topics with Tab, and Escape closes it and returns the focus', async () => {
    renderForum('/forum');
    await waitFor(() => expect(shownTitles()).toEqual(BY_ORDER.createdAt));
    const user = userEvent.setup();

    await user.tab();
    await user.tab(); // the Create Post button is first, then the Filters button
    expect(filtersButton()).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(filtersButton()).toHaveAttribute('aria-expanded', 'true');
    await user.tab();
    expect(screen.getByRole('button', { name: 'All' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'AI / Tech' })).toHaveFocus();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('group', { name: 'Filters' })).not.toBeInTheDocument();
    expect(filtersButton()).toHaveFocus();
    expect(filtersButton()).toHaveAttribute('aria-expanded', 'false');
  });

  it('chooses a topic with Enter on the keyboard', async () => {
    const router = renderForum('/forum');
    await waitFor(() => expect(shownTitles()).toEqual(BY_ORDER.createdAt));
    const user = userEvent.setup();

    filtersButton().focus();
    await user.keyboard('{Enter}');
    screen.getByRole('button', { name: 'News' }).focus();
    await user.keyboard('{Enter}');

    await waitFor(() => expect(router.state.location.search).toBe('?topic=News'));
    expect(filtersButton()).toHaveFocus();
  });

  it('closes when a tap or click lands outside it', async () => {
    renderForum('/forum');
    await waitFor(() => expect(shownTitles()).toEqual(BY_ORDER.createdAt));
    const user = userEvent.setup();

    await user.click(filtersButton());
    expect(screen.getByRole('group', { name: 'Filters' })).toBeInTheDocument();
    await user.click(screen.getByRole('heading', { level: 1, name: 'Forum' }));

    expect(screen.queryByRole('group', { name: 'Filters' })).not.toBeInTheDocument();
  });
});
