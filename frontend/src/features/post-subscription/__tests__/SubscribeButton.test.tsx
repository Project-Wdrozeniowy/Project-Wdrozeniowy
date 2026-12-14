import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import SubscribeButton from '@/features/post-subscription/SubscribeButton';
import { apiClient } from '@/shared/api/client/api';
import { SUBSCRIPTION_ERROR_MESSAGE } from '@/shared/api/forum/subscription.const';
import type { PostDto } from '@/shared/api/generated/models/postDto.dto';
import { getGetPostQueryKey } from '@/shared/api/generated/orbita.api';
import { toast } from '@/shared/lib/toast';
import { useStore } from '@/store';

const navigate = vi.fn();
vi.mock('react-router', async () =>
  (await import('@/test/routerMock')).routerMock({ useNavigate: () => navigate })
);
vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;
let client: QueryClient;

function Harness({ slug = 'hello' }: { slug?: string }) {
  // The post page reads `subscribed` from the cached post, as the real screen does.
  const post = client.getQueryData<PostDto>(getGetPostQueryKey(slug));
  return <SubscribeButton slug={slug} subscribed={post?.subscribed ?? false} />;
}

function renderButton(subscribed = false) {
  client.setQueryData(getGetPostQueryKey('hello'), { id: 5, slug: 'hello', subscribed });
  const view = render(
    <QueryClientProvider client={client}>
      <Harness />
    </QueryClientProvider>
  );
  return {
    ...view,
    refresh: () =>
      view.rerender(
        <QueryClientProvider client={client}>
          <Harness />
        </QueryClientProvider>
      ),
  };
}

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

describe('the subscribe button', () => {
  it('is named by what it does and by the state, in the visible words', () => {
    const { unmount } = renderButton(false);
    expect(screen.getByRole('button', { name: 'Subscribe' })).toBeEnabled();
    unmount();

    renderButton(true);
    expect(screen.getByRole('button', { name: 'Subscribed' })).toBeEnabled();
  });

  it('subscribes with one PUT and then says so, to the screen and in words for a screen reader', async () => {
    mock.onPut('/forum/posts/hello/subscription').reply(204);
    const { refresh } = renderButton(false);

    await userEvent.setup().click(screen.getByRole('button', { name: 'Subscribe' }));
    await waitFor(() => expect(mock.history.put).toHaveLength(1));
    refresh();

    expect(await screen.findByRole('button', { name: 'Subscribed' })).toBeInTheDocument();
    expect(await screen.findByRole('status')).toHaveTextContent(
      'You will be notified about new comments on this discussion.'
    );
  });

  it('unsubscribes with one DELETE from the subscribed state', async () => {
    mock.onDelete('/forum/posts/hello/subscription').reply(204);
    const { refresh } = renderButton(true);

    await userEvent.setup().click(screen.getByRole('button', { name: 'Subscribed' }));
    await waitFor(() => expect(mock.history.delete).toHaveLength(1));
    refresh();

    expect(await screen.findByRole('button', { name: 'Subscribe' })).toBeInTheDocument();
    expect(await screen.findByRole('status')).toHaveTextContent(
      'You will not be notified about new comments on this discussion.'
    );
    expect(mock.history.put).toHaveLength(0);
  });

  it('sends a guest to sign in and asks the server for nothing', async () => {
    useStore.setState({ isAuthenticated: false, isInitialized: true });
    renderButton(false);

    await userEvent.setup().click(screen.getByRole('button', { name: 'Subscribe' }));

    expect(navigate).toHaveBeenCalledWith('/login');
    expect(mock.history.put).toHaveLength(0);
  });

  it('cannot be used until the session is known: a signed-in user would look like a guest', async () => {
    useStore.setState({ isAuthenticated: false, isInitialized: false });
    renderButton(false);

    const button = screen.getByRole('button', { name: 'Subscribe' });
    expect(button).toBeDisabled();
    await userEvent.setup().click(button);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('sends one request for a double click, and keeps the keyboard focus while it runs', async () => {
    let release!: () => void;
    mock.onPut('/forum/posts/hello/subscription').reply(
      () =>
        new Promise((resolve) => {
          release = () => resolve([204]);
        })
    );
    renderButton(false);
    const button = screen.getByRole('button', { name: 'Subscribe' });
    const user = userEvent.setup();

    await user.dblClick(button);
    await waitFor(() => expect(mock.history.put).toHaveLength(1));

    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).not.toBeDisabled();
    button.focus();
    expect(button).toHaveFocus();
    release();
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'));
    expect(mock.history.put).toHaveLength(1);
  });

  it('says in fixed words when the change failed, and stays as it was', async () => {
    mock.onPut('/forum/posts/hello/subscription').reply(500, { detail: 'PSQLException' });
    renderButton(false);

    await userEvent.setup().click(screen.getByRole('button', { name: 'Subscribe' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(SUBSCRIPTION_ERROR_MESSAGE));
    expect(screen.getByRole('button', { name: 'Subscribe' })).toBeEnabled();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});
