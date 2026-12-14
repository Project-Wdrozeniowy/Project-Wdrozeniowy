import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import UnsubscribeButton from '@/features/post-subscription/UnsubscribeButton';
import { apiClient } from '@/shared/api/client/api';
import { SUBSCRIPTION_ERROR_MESSAGE } from '@/shared/api/forum/subscription.const';
import { toast } from '@/shared/lib/toast';

vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;
let client: QueryClient;

function renderButton(onRemoved = vi.fn()) {
  render(
    <QueryClientProvider client={client}>
      <UnsubscribeButton slug="hello" title="Hello world" onRemoved={onRemoved} />
    </QueryClientProvider>
  );
  return onRemoved;
}

beforeEach(() => {
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  client.clear();
  mock.restore();
});

describe('the unsubscribe button of a list row', () => {
  it('says which discussion it is for, starting with its visible word', () => {
    renderButton();

    expect(screen.getByRole('button', { name: 'Unsubscribe from Hello world' })).toBeEnabled();
    expect(screen.getByRole('button')).toHaveTextContent(/^Unsubscribe$/);
  });

  it('unsubscribes with one DELETE, announces it and tells the list the row is gone', async () => {
    mock.onDelete('/forum/posts/hello/subscription').reply(204);
    const onRemoved = renderButton();

    await userEvent.setup().click(screen.getByRole('button', { name: /^Unsubscribe from/ }));

    await waitFor(() => expect(onRemoved).toHaveBeenCalledTimes(1));
    expect(mock.history.delete).toHaveLength(1);
    expect(toast.success).toHaveBeenCalledWith('Unsubscribed from “Hello world”.');
  });

  it('sends one request for a double click', async () => {
    let release!: () => void;
    mock.onDelete('/forum/posts/hello/subscription').reply(
      () =>
        new Promise((resolve) => {
          release = () => resolve([204]);
        })
    );
    const onRemoved = renderButton();

    await userEvent.setup().dblClick(screen.getByRole('button', { name: /^Unsubscribe from/ }));
    await waitFor(() => expect(mock.history.delete).toHaveLength(1));
    release();

    await waitFor(() => expect(onRemoved).toHaveBeenCalledTimes(1));
    expect(mock.history.delete).toHaveLength(1);
  });

  it('keeps the row and says so in fixed words when the change failed', async () => {
    mock.onDelete('/forum/posts/hello/subscription').reply(500, { detail: 'PSQLException' });
    const onRemoved = renderButton();

    await userEvent.setup().click(screen.getByRole('button', { name: /^Unsubscribe from/ }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(SUBSCRIPTION_ERROR_MESSAGE));
    expect(onRemoved).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('still announces and reports the row as removed when the row has left the screen meanwhile', async () => {
    let release!: () => void;
    mock.onDelete('/forum/posts/hello/subscription').reply(
      () =>
        new Promise((resolve) => {
          release = () => resolve([204]);
        })
    );
    const onRemoved = vi.fn();
    const view = render(
      <QueryClientProvider client={client}>
        <UnsubscribeButton slug="hello" title="Hello world" onRemoved={onRemoved} />
      </QueryClientProvider>
    );

    await userEvent.setup().click(screen.getByRole('button', { name: /^Unsubscribe from/ }));
    await waitFor(() => expect(mock.history.delete).toHaveLength(1));
    // The list removed the row (another screen, a refresh) before the server answered.
    view.unmount();
    release();

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('Unsubscribed from “Hello world”.')
    );
    expect(onRemoved).toHaveBeenCalledTimes(1);
  });
});
