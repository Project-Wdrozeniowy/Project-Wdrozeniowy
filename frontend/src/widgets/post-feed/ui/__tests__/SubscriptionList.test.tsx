import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import { apiClient } from '@/shared/api/client/api';
import { useMySubscriptions } from '@/shared/api/forum/useMySubscriptions';
import { toast } from '@/shared/lib/toast';
import { useStore } from '@/store';
import { makePost } from '@/test/fakeAnalyticsServer';
import SubscriptionList from '@/widgets/post-feed/ui/SubscriptionList';

vi.mock('react-router', async () =>
  (await import('@/test/routerMock')).routerMock({ useNavigate: () => vi.fn() })
);
vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;
let client: QueryClient;

function pageOf(ids: number[], page: number, total: number, last: boolean, size = 2) {
  return {
    content: ids.map((id) => makePost(id, `Post ${id}`)),
    page,
    size,
    totalElements: total,
    totalPages: Math.ceil(total / size),
    first: page === 0,
    last,
  };
}

function Host({ limit, size = 2 }: { limit?: number; size?: number }) {
  const query = useMySubscriptions(7, size);
  return (
    <SubscriptionList
      query={query}
      label="Discussions you’re watching"
      limit={limit}
      footer={<a href="/subscriptions">View all watched discussions</a>}
    />
  );
}

function renderList(props: { limit?: number; size?: number } = {}) {
  return render(
    <QueryClientProvider client={client}>
      <Host {...props} />
    </QueryClientProvider>
  );
}

const section = () => screen.findByRole('region', { name: 'Discussions you’re watching' });

beforeEach(() => {
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  useStore.setState({ isAuthenticated: true, isInitialized: true });
});
afterEach(() => {
  client.clear();
  mock.restore();
});

describe('SubscriptionList', () => {
  it('says what is loading while the first page is on its way', async () => {
    mock.onGet('/users/me/subscriptions').reply(() => new Promise(() => {}));
    renderList();

    expect(
      await screen.findByRole('status', { name: 'Loading the discussions you’re watching' })
    ).toBeVisible();
  });

  it('lists each discussion as a row: a link to it, its comments, and a Mute button named by its title', async () => {
    mock.onGet('/users/me/subscriptions').reply(200, pageOf([1, 2], 0, 2, true));
    renderList();

    const region = await section();
    const links = await within(region).findAllByRole('link', { name: /^Post \d$/ });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/forum/post-1',
      '/forum/post-2',
    ]);
    expect(within(region).getAllByRole('listitem')).toHaveLength(2);
    expect(
      within(region).getByRole('button', { name: 'Mute notifications for Post 1' })
    ).toBeVisible();
    expect(
      within(region).getByRole('button', { name: 'Mute notifications for Post 2' })
    ).toBeVisible();
    for (const button of within(region).getAllByRole('button', {
      name: /^Mute notifications for/,
    })) {
      expect(button).toHaveTextContent(/^Mute$/);
    }
    // The old words are gone: a discussion is watched and muted, not subscribed to.
    expect(region).not.toHaveTextContent(/subscri|unsubscri|follow/i);
  });

  it('shows the category of each discussion that has one (a link to its topic when it is one), and none for one without', async () => {
    mock.onGet('/users/me/subscriptions').reply(200, {
      ...pageOf([1, 2, 3], 0, 3, true),
      content: [
        makePost(1, 'Post 1', { category: { id: 2, name: 'Gaming', slug: 'gaming' } as never }),
        makePost(2, 'Post 2', { category: { id: 4, name: 'Design', slug: 'design' } as never }),
        makePost(3, 'Post 3', { category: null }),
      ],
    });
    renderList();

    const region = await section();
    const rows = await within(region).findAllByRole('listitem');
    expect(within(rows[0]).getByRole('link', { name: 'Gaming' })).toHaveAttribute(
      'href',
      '/forum?topic=Gaming'
    );
    // A category that is not a known topic is a label, not a link that leads nowhere.
    expect(within(rows[1]).getByText('Design')).toBeVisible();
    expect(within(rows[1]).queryByRole('link', { name: 'Design' })).toBeNull();
    expect(within(rows[2]).queryByText(/Gaming|Design/)).toBeNull();
  });

  it('says how many comments each discussion has, in the singular for one', async () => {
    mock.onGet('/users/me/subscriptions').reply(200, {
      ...pageOf([1, 2], 0, 2, true),
      content: [
        makePost(1, 'Post 1', { commentCount: 1 }),
        makePost(2, 'Post 2', { commentCount: 8 }),
      ],
    });
    renderList();

    const region = await section();
    expect(await within(region).findByText('1 comment')).toBeVisible();
    expect(within(region).getByText('8 comments')).toBeVisible();
  });

  it('shows each post once when a post comes again as the first of the next page', async () => {
    mock
      .onGet('/users/me/subscriptions', { params: { page: 0, size: 2 } })
      .reply(200, pageOf([1, 2], 0, 4, false));
    mock
      .onGet('/users/me/subscriptions', { params: { page: 1, size: 2 } })
      .reply(200, pageOf([2, 3], 1, 4, true));
    renderList();
    const region = await section();
    await within(region).findByText('Post 1');

    await userEvent.setup().click(within(region).getByRole('button', { name: 'Load more' }));

    await within(region).findByText('Post 3');
    expect(within(region).getAllByRole('link', { name: 'Post 2' })).toHaveLength(1);
  });

  it('loads the next page by a button, with a fixed message when that fails', async () => {
    mock
      .onGet('/users/me/subscriptions', { params: { page: 0, size: 2 } })
      .reply(200, pageOf([1, 2], 0, 3, false));
    mock
      .onGet('/users/me/subscriptions', { params: { page: 1, size: 2 } })
      .reply(500, { detail: 'PSQLException' });
    renderList();
    const region = await section();
    await within(region).findByText('Post 1');

    await userEvent.setup().click(within(region).getByRole('button', { name: 'Load more' }));

    expect(await within(region).findByRole('alert')).toHaveTextContent(
      'We could not load the discussions you’re watching. Please try again.'
    );
    expect(within(region).getByText('Post 1')).toBeVisible();
    expect(screen.queryByText(/PSQLException/)).toBeNull();
  });

  it('shows at most the limit, offers no way to load more, and shows the footer', async () => {
    mock.onGet('/users/me/subscriptions').reply(200, pageOf([1, 2, 3, 4], 0, 9, false, 4));
    renderList({ limit: 3, size: 4 });

    const region = await section();
    await within(region).findByText('Post 1');
    expect(within(region).getAllByRole('listitem')).toHaveLength(3);
    expect(within(region).queryByRole('button', { name: 'Load more' })).toBeNull();
    expect(
      within(region).getByRole('link', { name: 'View all watched discussions' })
    ).toBeVisible();
  });

  it('says there is nothing yet, and how a discussion gets here, without the footer', async () => {
    mock.onGet('/users/me/subscriptions').reply(200, pageOf([], 0, 0, true));
    renderList();

    const region = await section();
    expect(
      await within(region).findByText(
        'You are not watching any discussions yet. Comment, reply or upvote to start watching.'
      )
    ).toBeVisible();
    expect(within(region).queryByRole('link', { name: 'View all watched discussions' })).toBeNull();
  });

  it('shows a fixed message and a retry when the list cannot be loaded, and then the list', async () => {
    mock.onGet('/users/me/subscriptions').replyOnce(500, { detail: 'PSQLException secret-host' });
    renderList();

    const region = await section();
    expect(await within(region).findByRole('alert')).toHaveTextContent(
      'We could not load the discussions you’re watching. Please try again.'
    );
    expect(screen.queryByText(/PSQLException|secret-host/)).toBeNull();

    mock.onGet('/users/me/subscriptions').reply(200, pageOf([1], 0, 1, true));
    await userEvent.setup().click(within(region).getByRole('button', { name: /try again|retry/i }));
    expect(await within(region).findByText('Post 1')).toBeVisible();
    expect(within(region).queryByRole('alert')).toBeNull();
  });

  it('keeps the list and says it may be out of date when a refresh fails', async () => {
    mock.onGet('/users/me/subscriptions').replyOnce(200, pageOf([1], 0, 1, true));
    renderList();
    const region = await section();
    await within(region).findByText('Post 1');

    mock.onGet('/users/me/subscriptions').reply(500, { detail: 'x' });
    await client.invalidateQueries({ queryKey: ['/users/me/subscriptions'] });

    expect(
      await within(region).findByText(
        'We could not refresh the discussions you’re watching. What you see may be out of date.'
      )
    ).toBeVisible();
    expect(within(region).getByText('Post 1')).toBeVisible();
  });

  it('does not state an empty list as true when it could only be an old answer', async () => {
    mock.onGet('/users/me/subscriptions').replyOnce(200, pageOf([], 0, 0, true));
    renderList();
    const region = await section();
    await within(region).findByText(
      'You are not watching any discussions yet. Comment, reply or upvote to start watching.'
    );

    mock.onGet('/users/me/subscriptions').reply(500, { detail: 'x' });
    await client.invalidateQueries({ queryKey: ['/users/me/subscriptions'] });

    expect(
      await within(region).findByText(
        'We could not refresh the discussions you’re watching. What you see may be out of date.'
      )
    ).toBeVisible();
    expect(
      within(region).queryByText(
        'You are not watching any discussions yet. Comment, reply or upvote to start watching.'
      )
    ).toBeNull();
  });

  it('takes the discussion out when it is muted, says so with Undo, and moves focus to the list', async () => {
    // The server's own state: a muted discussion is not in the list it answers next.
    let ids = [1, 2];
    mock.onGet('/users/me/subscriptions').reply(() => [200, pageOf(ids, 0, ids.length, true)]);
    mock.onDelete('/forum/posts/post-1/subscription').reply(() => {
      ids = [2];
      return [204];
    });
    renderList();
    const region = await section();
    await within(region).findByText('Post 1');

    await userEvent
      .setup()
      .click(within(region).getByRole('button', { name: 'Mute notifications for Post 1' }));

    await waitFor(() => expect(within(region).queryByRole('link', { name: 'Post 1' })).toBeNull());
    expect(within(region).getByText('Post 2')).toBeVisible();
    const banner = within(region).getByRole('status');
    expect(banner).toHaveTextContent('Muted Post 1.');
    expect(within(banner).getByRole('button', { name: 'Undo' })).toBeVisible();
    expect(region).toHaveFocus();
  });

  it('puts the discussion back with Undo: it is watched again, and the list shows it', async () => {
    let ids = [1, 2];
    mock.onGet('/users/me/subscriptions').reply(() => [200, pageOf(ids, 0, ids.length, true)]);
    mock.onDelete('/forum/posts/post-1/subscription').reply(() => ((ids = [2]), [204]));
    mock.onPut('/forum/posts/post-1/subscription').reply(() => ((ids = [1, 2]), [204]));
    renderList();
    const region = await section();
    const user = userEvent.setup();
    await within(region).findByText('Post 1');
    await user.click(within(region).getByRole('button', { name: 'Mute notifications for Post 1' }));
    await within(region).findByRole('button', { name: 'Undo' });

    await user.click(within(region).getByRole('button', { name: 'Undo' }));

    expect(await within(region).findByRole('link', { name: 'Post 1' })).toBeVisible();
    expect(mock.history.put).toHaveLength(1);
    expect(within(region).queryByText('Muted Post 1.')).toBeNull();
  });

  it('sends one request however often Undo is pressed', async () => {
    let ids = [1, 2];
    let release: (value: [number, unknown]) => void = () => {};
    mock.onGet('/users/me/subscriptions').reply(() => [200, pageOf(ids, 0, ids.length, true)]);
    mock.onDelete('/forum/posts/post-1/subscription').reply(() => ((ids = [2]), [204]));
    mock
      .onPut('/forum/posts/post-1/subscription')
      .reply(() => new Promise((resolve) => (release = resolve)));
    renderList();
    const region = await section();
    const user = userEvent.setup();
    await within(region).findByText('Post 1');
    await user.click(within(region).getByRole('button', { name: 'Mute notifications for Post 1' }));
    const undo = await within(region).findByRole('button', { name: 'Undo' });

    await user.click(undo);
    await user.click(undo);
    await user.dblClick(undo);
    expect(mock.history.put).toHaveLength(1);

    ids = [1, 2];
    release([204, undefined]);
    await within(region).findByRole('link', { name: 'Post 1' });
    expect(mock.history.put).toHaveLength(1);
  });

  it('keeps a way back for each discussion muted in a row, not only the last', async () => {
    let ids = [1, 2, 3];
    mock.onGet('/users/me/subscriptions').reply(() => [200, pageOf(ids, 0, ids.length, true)]);
    mock.onDelete(/\/forum\/posts\/post-\d\/subscription$/).reply((config) => {
      const id = Number(config.url!.match(/post-(\d)/)![1]);
      ids = ids.filter((value) => value !== id);
      return [204];
    });
    mock.onPut('/forum/posts/post-1/subscription').reply(() => ((ids = [1, ...ids]), [204]));
    renderList();
    const region = await section();
    const user = userEvent.setup();
    await within(region).findByText('Post 1');

    await user.click(within(region).getByRole('button', { name: 'Mute notifications for Post 1' }));
    await within(region).findByText('Muted Post 1.');
    await user.click(within(region).getByRole('button', { name: 'Mute notifications for Post 2' }));
    await within(region).findByText('Muted Post 2.');

    // Both are offered back, and Undo of the first brings the first back and leaves the second.
    expect(within(region).getAllByRole('button', { name: 'Undo' })).toHaveLength(2);
    await user.click(
      within(within(region).getByText('Muted Post 1.').closest('p')!).getByRole('button', {
        name: 'Undo',
      })
    );
    expect(await within(region).findByRole('link', { name: 'Post 1' })).toBeVisible();
    expect(within(region).queryByText('Muted Post 1.')).toBeNull();
    expect(within(region).getByText('Muted Post 2.')).toBeVisible();
  });

  it('shows one banner for a discussion muted twice, not two', async () => {
    let ids = [1, 2];
    mock.onGet('/users/me/subscriptions').reply(() => [200, pageOf(ids, 0, ids.length, true)]);
    mock.onDelete('/forum/posts/post-1/subscription').reply(() => ((ids = [2]), [204]));
    renderList();
    const region = await section();
    const user = userEvent.setup();
    await within(region).findByText('Post 1');
    await user.click(within(region).getByRole('button', { name: 'Mute notifications for Post 1' }));
    await within(region).findByText('Muted Post 1.');

    // It is watched again somewhere else (its own thread) and is in the list again; muted again.
    ids = [1, 2];
    await client.invalidateQueries({ queryKey: ['/users/me/subscriptions'] });
    await user.click(
      await within(region).findByRole('button', { name: 'Mute notifications for Post 1' })
    );

    await waitFor(() => expect(mock.history.delete).toHaveLength(2));
    await waitFor(() => expect(within(region).queryByRole('link', { name: 'Post 1' })).toBeNull());
    expect(within(region).getAllByText('Muted Post 1.')).toHaveLength(1);
  });

  it('offers the way back for the last three mutes only, so the banners never pile up', async () => {
    let ids = [1, 2, 3, 4, 5];
    mock.onGet('/users/me/subscriptions').reply(() => [200, pageOf(ids, 0, ids.length, true, 5)]);
    mock.onDelete(/\/forum\/posts\/post-\d\/subscription$/).reply((config) => {
      const id = Number(config.url!.match(/post-(\d)/)![1]);
      ids = ids.filter((value) => value !== id);
      return [204];
    });
    renderList({ size: 5 });
    const region = await section();
    const user = userEvent.setup();
    await within(region).findByText('Post 1');

    for (const id of [1, 2, 3, 4]) {
      await user.click(
        within(region).getByRole('button', { name: `Mute notifications for Post ${id}` })
      );
      await within(region).findByText(`Muted Post ${id}.`);
    }

    expect(within(region).getAllByRole('button', { name: 'Undo' })).toHaveLength(3);
    expect(within(region).queryByText('Muted Post 1.')).toBeNull();
    expect(within(region).getByText('Muted Post 4.')).toBeVisible();
  });

  it('keeps the banner and says so when Undo fails', async () => {
    let ids = [1, 2];
    mock.onGet('/users/me/subscriptions').reply(() => [200, pageOf(ids, 0, ids.length, true)]);
    mock.onDelete('/forum/posts/post-1/subscription').reply(() => ((ids = [2]), [204]));
    mock.onPut('/forum/posts/post-1/subscription').reply(500, { detail: 'PSQLException' });
    renderList();
    const region = await section();
    const user = userEvent.setup();
    await within(region).findByText('Post 1');
    await user.click(within(region).getByRole('button', { name: 'Mute notifications for Post 1' }));
    await user.click(await within(region).findByRole('button', { name: 'Undo' }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'We could not update your notifications. Please try again.'
      )
    );
    expect(within(region).getByText('Muted Post 1.')).toBeVisible();
    expect(document.body).not.toHaveTextContent('PSQLException');
  });

  it('says what a mute does, and leads to the notification history', async () => {
    mock.onGet('/users/me/subscriptions').reply(200, pageOf([1], 0, 1, true));
    renderList();

    const region = await section();
    await within(region).findByText('Post 1');
    expect(within(region).getByText('What happens when you mute?')).toBeVisible();
    expect(
      within(region).getByText(
        'A muted discussion is not in the Watching list. Earlier notifications stay in the notification history.'
      )
    ).toBeVisible();
    expect(within(region).getByRole('link', { name: 'Open notification history' })).toHaveAttribute(
      'href',
      '/notifications'
    );
  });

  it('says it also when there is nothing to list yet', async () => {
    mock.onGet('/users/me/subscriptions').reply(200, pageOf([], 0, 0, true));
    renderList();

    const region = await section();
    await within(region).findByText(/not watching any discussions yet/i);
    expect(within(region).getByRole('link', { name: 'Open notification history' })).toBeVisible();
  });
});
