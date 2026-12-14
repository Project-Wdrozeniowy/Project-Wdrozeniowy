import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import SettingsView from '@/pages/settings/ui/SettingsView';
import type { OpenSettingsSectionId } from '@/pages/settings/config/settingsView.const';
import { toast } from '@/shared/lib/toast';
import { apiClient } from '@/shared/api/client/api';
import { currentUserQueryKey } from '@/shared/api/profile/currentUser';
import { useStore } from '@/store';
import { sessionEvents } from '@/shared/auth/sessionEvents';
import type { MyProfileDto as MyProfile } from '@/shared/api/generated/models/myProfileDto.dto';

/**
 * SettingsView -> both forms -> hooks -> userService -> the real ApiClient (axios + interceptors).
 * Only the network is faked, so the request bodies, the error handling of the shared client and
 * the end of the session are covered end to end.
 */

const mockReplace = vi.fn();

vi.mock('react-router', async () =>
  (await import('@/test/routerMock')).routerMock({
    useNavigate:
      () => (url: string, options?: { replace?: boolean; preventScrollReset?: boolean }) =>
        options?.replace ? mockReplace(url, options) : vi.fn()(url),
  })
);

vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const PROFILE: MyProfile = {
  id: 1,
  username: 'alice',
  email: 'alice@example.com',
  displayName: 'Alice',
  avatarUrl: null,
  bio: 'Hello there',
  role: 'USER',
  status: 'ACTIVE',
  postCount: 2,
  commentCount: 5,
  createdAt: '2026-10-01T10:00:00.000Z',
};

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;

function renderView(
  section: OpenSettingsSectionId = 'account',
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
) {
  return render(
    <QueryClientProvider client={client}>
      <SettingsView section={section} />
    </QueryClientProvider>
  );
}

const field = (name: string) => screen.getByLabelText(name) as HTMLInputElement;

async function fillPasswords(current = 'old-password', next = 'new-password-1', repeat = next) {
  const user = userEvent.setup();
  await user.type(field('Current password'), current);
  await user.type(field('New password'), next);
  await user.type(field('Repeat new password'), repeat);
  return user;
}

beforeEach(() => {
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  useStore.setState({ isAuthenticated: true, isInitialized: true, sessionStatus: 'authenticated' });
});

afterEach(() => {
  mock.restore();
});

describe('loading', () => {
  it('shows an accessible loading state, then the account forms', async () => {
    mock.onGet('/users/me').reply(200, PROFILE);
    renderView();
    expect(screen.getByRole('status', { name: 'Loading your settings' })).toBeInTheDocument();

    expect(await screen.findByRole('form', { name: 'Account settings' })).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Change password' })).toBeInTheDocument();
  });

  it('shows a fixed message and a retry when the profile cannot be loaded', async () => {
    mock.onGet('/users/me').replyOnce(500, { detail: 'stack trace at db:5432' });
    renderView();

    const alert = await screen.findByRole('alert');
    expect(alert).not.toHaveTextContent('db:5432');
    mock.onGet('/users/me').reply(200, PROFILE);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('form', { name: 'Account settings' })).toBeInTheDocument();
  });
});

describe('account settings', () => {
  it('saves only the changed profile field through PATCH /users/me and offers a link, not an upload', async () => {
    mock.onGet('/users/me').reply(200, PROFILE);
    mock
      .onPatch('/users/me')
      .reply(200, { ...PROFILE, avatarUrl: 'https://img.example.com/a.png' });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderView('profile', client);
    await screen.findByRole('form', { name: 'Profile information' });

    const avatar = field('Avatar link');
    expect(avatar).toHaveAttribute('type', 'url');
    expect(document.querySelector('input[type="file"]')).toBeNull();

    const user = userEvent.setup();
    await user.type(avatar, 'https://img.example.com/a.png');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(mock.history.patch).toHaveLength(1));
    expect(JSON.parse(mock.history.patch[0].data)).toEqual({
      avatarUrl: 'https://img.example.com/a.png',
    });
    expect(toast.success).toHaveBeenCalledWith('Profile saved.');
    // The one copy of the profile, which the header and the sidebar read, has the saved value.
    expect(client.getQueryData<MyProfile>(currentUserQueryKey)?.avatarUrl).toBe(
      'https://img.example.com/a.png'
    );
  });

  it('refuses a link that is not http(s) before any request', async () => {
    mock.onGet('/users/me').reply(200, PROFILE);
    renderView('profile');
    await screen.findByRole('form', { name: 'Profile information' });

    const user = userEvent.setup();
    await user.type(field('Avatar link'), 'ftp://files.example.com/a.png');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText(/full link starting with http/)).toBeInTheDocument();
    expect(mock.history.patch).toHaveLength(0);
  });
});

describe('password change', () => {
  it('does not sign out a newer identity when an older password change finishes its callbacks', async () => {
    const bob = {
      ...PROFILE,
      id: 2,
      username: 'bob',
      email: 'bob@example.com',
      displayName: 'Bob',
    };
    // What the session code does when another account takes over: new generation, old cache gone.
    const completed = vi.fn(() => {
      sessionEvents.advance();
      client.clear();
      client.setQueryData(currentUserQueryKey, bob);
      useStore.getState().setAuthenticated();
    });
    const client: QueryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
      mutationCache: new MutationCache({ onSuccess: completed }),
    });
    mock
      .onGet('/users/me')
      .reply(() => [
        200,
        client.getQueryData<MyProfile>(currentUserQueryKey)?.id === bob.id ? bob : PROFILE,
      ]);
    mock.onPost('/users/me/password').reply(204);
    renderView('account', client);
    await screen.findByRole('form', { name: 'Change password' });
    const user = await fillPasswords();
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    await user.click(await screen.findByRole('button', { name: 'Change password and sign out' }));
    await waitFor(() => expect(completed).toHaveBeenCalledOnce());
    await act(async () => {
      await Promise.resolve();
    });
    expect(client.getQueryData(currentUserQueryKey)).toEqual(bob);
    expect(useStore.getState().isAuthenticated).toBe(true);
    expect(mockReplace).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    client.clear();
  });
  it('asks for confirmation first and sends nothing until it is given', async () => {
    mock.onGet('/users/me').reply(200, PROFILE);
    renderView();
    await screen.findByRole('form', { name: 'Change password' });

    const user = await fillPasswords();
    await user.click(screen.getByRole('button', { name: 'Change password' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('signs you out on all devices');
    expect(mock.history.post).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(mock.history.post).toHaveLength(0);
    expect(useStore.getState().isAuthenticated).toBe(true);
  });

  it('cancels with Escape', async () => {
    mock.onGet('/users/me').reply(200, PROFILE);
    renderView();
    await screen.findByRole('form', { name: 'Change password' });
    const user = await fillPasswords();
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    await screen.findByRole('alertdialog');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('changes the password through POST /users/me/password and ends the session', async () => {
    mock.onGet('/users/me').reply(200, PROFILE);
    mock.onPost('/users/me/password').reply(204);
    renderView();
    await screen.findByRole('form', { name: 'Change password' });

    const user = await fillPasswords('old-password', 'new-password-1');
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    await user.click(await screen.findByRole('button', { name: 'Change password and sign out' }));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/login', { replace: true }));
    expect(mock.history.post).toHaveLength(1);
    expect(JSON.parse(mock.history.post[0].data)).toEqual({
      currentPassword: 'old-password',
      newPassword: 'new-password-1',
    });
    expect(toast.success).toHaveBeenCalledWith('Password changed. Please sign in again.');
    expect(useStore.getState().isAuthenticated).toBe(false);
  });

  it('does not let Cancel call off a change that is already sent', async () => {
    mock.onGet('/users/me').reply(200, PROFILE);
    mock.onPost('/users/me/password').reply(() => new Promise(() => {}));
    renderView();
    await screen.findByRole('form', { name: 'Change password' });

    const user = await fillPasswords();
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    await user.click(await screen.findByRole('button', { name: 'Change password and sign out' }));
    await screen.findByRole('button', { name: 'Changing…' });

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.keyboard('{Escape}');
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(mock.history.post.filter((r) => r.url === '/users/me/password')).toHaveLength(1);
  });

  it('keeps the session and marks the field when the current password is wrong', async () => {
    mock.onGet('/users/me').reply(200, PROFILE);
    mock
      .onPost('/users/me/password')
      .reply(400, { status: 400, detail: 'Current password is incorrect' });
    renderView();
    await screen.findByRole('form', { name: 'Change password' });

    const user = await fillPasswords('wrong-password');
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    await user.click(await screen.findByRole('button', { name: 'Change password and sign out' }));

    expect(await screen.findByText('Your current password is incorrect')).toBeInTheDocument();
    expect(field('Current password')).toHaveAttribute('aria-invalid', 'true');
    expect(field('Current password')).toHaveFocus();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(useStore.getState().isAuthenticated).toBe(true);
  });

  it('shows a fixed message on a server failure and keeps the session', async () => {
    mock.onGet('/users/me').reply(200, PROFILE);
    mock.onPost('/users/me/password').reply(500, { detail: 'SQL exploded at 10.0.0.5' });
    renderView();
    await screen.findByRole('form', { name: 'Change password' });

    const user = await fillPasswords();
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    await user.click(await screen.findByRole('button', { name: 'Change password and sign out' }));

    const alert = await screen.findByText('We could not change your password. Please try again.');
    expect(alert).toBeInTheDocument();
    expect(screen.queryByText(/SQL/)).not.toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    expect(useStore.getState().isAuthenticated).toBe(true);
  });

  it('validates before asking for confirmation', async () => {
    mock.onGet('/users/me').reply(200, PROFILE);
    renderView();
    await screen.findByRole('form', { name: 'Change password' });

    const user = await fillPasswords('old-password', 'short', 'short');
    await user.click(screen.getByRole('button', { name: 'Change password' }));

    expect(
      await screen.findByText(/at least 8 characters/, { selector: '[role="alert"]' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(mock.history.post).toHaveLength(0);
  });

  it('refuses a repeated password that does not match', async () => {
    mock.onGet('/users/me').reply(200, PROFILE);
    renderView();
    await screen.findByRole('form', { name: 'Change password' });

    const user = await fillPasswords('old-password', 'new-password-1', 'new-password-2');
    await user.click(screen.getByRole('button', { name: 'Change password' }));

    expect(await screen.findByText('Passwords do not match')).toBeInTheDocument();
    expect(mock.history.post).toHaveLength(0);
  });
});

describe('the two sections', () => {
  it('keeps the profile fields on the profile section and the email on the account section', async () => {
    mock.onGet('/users/me').reply(200, PROFILE);
    const profile = renderView('profile');
    await screen.findByRole('form', { name: 'Profile information' });
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Change password' })).not.toBeInTheDocument();
    expect(field('Display name').value).toBe('Alice');
    expect(screen.getByLabelText('Bio')).toBeInTheDocument();
    profile.unmount();

    renderView('account');
    await screen.findByRole('form', { name: 'Account settings' });
    expect(field('Email').value).toBe('alice@example.com');
    expect(screen.queryByLabelText('Display name')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Bio')).not.toBeInTheDocument();
  });

  it('saves a new email from the account section and sends nothing else', async () => {
    mock.onGet('/users/me').reply(200, PROFILE);
    mock.onPatch('/users/me').reply(200, { ...PROFILE, email: 'new@example.com' });
    renderView('account');
    await screen.findByRole('form', { name: 'Account settings' });

    const user = userEvent.setup();
    await user.clear(field('Email'));
    await user.type(field('Email'), 'new@example.com');
    await user.click(
      within(screen.getByRole('form', { name: 'Account settings' })).getByRole('button', {
        name: 'Save changes',
      })
    );

    await waitFor(() => expect(mock.history.patch).toHaveLength(1));
    expect(JSON.parse(mock.history.patch[0].data)).toEqual({ email: 'new@example.com' });
  });

  it('is not blocked by a stored avatar link the profile section would reject', async () => {
    mock.onGet('/users/me').reply(200, { ...PROFILE, avatarUrl: 'ftp://old.example.com/a.png' });
    mock.onPatch('/users/me').reply(200, { ...PROFILE, email: 'new@example.com' });
    renderView('account');
    await screen.findByRole('form', { name: 'Account settings' });

    const user = userEvent.setup();
    await user.clear(field('Email'));
    await user.type(field('Email'), 'new@example.com');
    await user.click(
      within(screen.getByRole('form', { name: 'Account settings' })).getByRole('button', {
        name: 'Save changes',
      })
    );

    await waitFor(() => expect(mock.history.patch).toHaveLength(1));
    expect(JSON.parse(mock.history.patch[0].data)).toEqual({ email: 'new@example.com' });
  });

  it('shows the danger zone without any way to delete the account yet', async () => {
    mock.onGet('/users/me').reply(200, PROFILE);
    renderView('account');

    const zone = await screen.findByRole('region', { name: 'Danger zone' });
    expect(zone).toHaveTextContent('not available yet');
    const button = within(zone).getByRole('button', { name: 'Delete account' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(button);
    expect(mock.history.delete).toHaveLength(0);
    expect(mock.history.post).toHaveLength(0);
  });
});

describe('the privacy section', () => {
  it('shows the analytics visibility form with the saved server state, next to no profile form', async () => {
    mock.onGet('/users/me').reply(200, PROFILE);
    mock.onGet('/users/me/analytics-visibility').reply(200, { enabled: true });
    mock.onGet('/analytics/public/profiles/alice/summary').reply(200, {
      period: '7d',
      windowStart: '2026-12-05T00:00:00Z',
      windowEnd: '2026-12-11T10:00:00Z',
      generatedAt: '2026-12-11T10:00:00Z',
      postCount: 1,
      commentCount: 2,
    });
    renderView('privacy');

    expect(
      await screen.findByRole('form', { name: 'Public analytics summary' })
    ).toBeInTheDocument();
    expect(await screen.findByText('Currently public')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'My data and privacy' })).toHaveAttribute(
      'href',
      '/privacy'
    );
    expect(screen.getByRole('link', { name: 'View your public profile' })).toHaveAttribute(
      'href',
      '/users/alice'
    );
    expect(screen.queryByRole('form', { name: 'Profile information' })).not.toBeInTheDocument();
    // The public summary is addressed by the signed-in account's username.
    expect(mock.history.get.some((r) => r.url === '/analytics/public/profiles/alice/summary')).toBe(
      true
    );
  });

  it("does not show one account's choice to the account that takes over", async () => {
    mock
      .onGet('/users/me')
      .replyOnce(200, PROFILE)
      .onGet('/users/me')
      .reply(200, {
        ...PROFILE,
        id: 2,
        username: 'bob',
      });
    mock
      .onGet('/users/me/analytics-visibility')
      .replyOnce(200, { enabled: true })
      .onGet('/users/me/analytics-visibility')
      .reply(200, { enabled: false });
    mock.onGet(/\/analytics\/public\/profiles\/.*/).reply(200, {
      period: '7d',
      windowStart: 'x',
      windowEnd: 'x',
      generatedAt: 'x',
      postCount: 1,
      commentCount: 1,
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderView('privacy', client);
    expect(await screen.findByText('Currently public')).toBeInTheDocument();

    // What the session code does when another account takes over: new generation, caches cleared.
    await act(async () => {
      sessionEvents.advance();
      client.clear();
    });
    expect(await screen.findByText('Currently private')).toBeInTheDocument();
    expect(
      screen.getByRole('switch', { name: /make my analytics summary public/i })
    ).not.toBeChecked();
  });
});
