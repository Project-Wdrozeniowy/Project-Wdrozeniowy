import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import MuteButton from '@/features/post-subscription/MuteButton';
import { apiClient } from '@/shared/api/client/api';
import { sessionEvents } from '@/shared/auth/sessionEvents';
import { signInUser } from '@/test/session';
import { SUBSCRIPTION_ERROR_MESSAGE } from '@/shared/api/forum/subscription.const';
import { toast } from '@/shared/lib/toast';

vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;
let client: QueryClient;

function renderButton(onMuted = vi.fn()) {
  render(
    <QueryClientProvider client={client}>
      <MuteButton slug="hello" title="Hello world" onMuted={onMuted} />
    </QueryClientProvider>
  );
  return onMuted;
}

beforeEach(() => {
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // Muting is for a signed-in user: an answer for nobody is dropped.
  signInUser(client, { id: 1, username: 'alice' });
});
afterEach(() => {
  client.clear();
  mock.restore();
});

describe('the Mute button of a watched discussion in a list (PWDRZ-230)', () => {
  it('says which discussion it is for, starting with its visible word', () => {
    renderButton();

    expect(
      screen.getByRole('button', { name: 'Mute notifications for Hello world' })
    ).toBeEnabled();
    expect(screen.getByRole('button')).toHaveTextContent(/^Mute$/);
  });

  it('mutes with one DELETE and tells the list, which says so in its own banner (no toast)', async () => {
    mock.onDelete('/forum/posts/hello/subscription').reply(204);
    const onMuted = renderButton();

    await userEvent.setup().click(screen.getByRole('button', { name: /^Mute notifications for/ }));

    await waitFor(() => expect(onMuted).toHaveBeenCalledTimes(1));
    expect(mock.history.delete).toHaveLength(1);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('does not say it muted when the answer was for a session that has ended', async () => {
    mock.onDelete('/forum/posts/hello/subscription').reply(() => {
      sessionEvents.advance();
      return [204];
    });
    const onMuted = renderButton();

    await userEvent.setup().click(screen.getByRole('button', { name: /^Mute notifications for/ }));
    await waitFor(() => expect(mock.history.delete).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(onMuted).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('sends one request for a double click', async () => {
    let release!: () => void;
    mock.onDelete('/forum/posts/hello/subscription').reply(
      () =>
        new Promise((resolve) => {
          release = () => resolve([204]);
        })
    );
    const onMuted = renderButton();

    await userEvent
      .setup()
      .dblClick(screen.getByRole('button', { name: /^Mute notifications for/ }));
    await waitFor(() => expect(mock.history.delete).toHaveLength(1));
    release();

    await waitFor(() => expect(onMuted).toHaveBeenCalledTimes(1));
    expect(mock.history.delete).toHaveLength(1);
  });

  it('keeps the row and says so in fixed words when the change failed', async () => {
    mock.onDelete('/forum/posts/hello/subscription').reply(500, { detail: 'PSQLException' });
    const onMuted = renderButton();

    await userEvent.setup().click(screen.getByRole('button', { name: /^Mute notifications for/ }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(SUBSCRIPTION_ERROR_MESSAGE));
    expect(onMuted).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('still reports the mute when the row has left the screen meanwhile', async () => {
    let release!: () => void;
    mock.onDelete('/forum/posts/hello/subscription').reply(
      () =>
        new Promise((resolve) => {
          release = () => resolve([204]);
        })
    );
    const onMuted = vi.fn();
    const view = render(
      <QueryClientProvider client={client}>
        <MuteButton slug="hello" title="Hello world" onMuted={onMuted} />
      </QueryClientProvider>
    );

    await userEvent.setup().click(screen.getByRole('button', { name: /^Mute notifications for/ }));
    await waitFor(() => expect(mock.history.delete).toHaveLength(1));
    // The list removed the row (another screen, a refresh) before the server answered.
    view.unmount();
    release();

    await waitFor(() => expect(onMuted).toHaveBeenCalledTimes(1));
  });
});
