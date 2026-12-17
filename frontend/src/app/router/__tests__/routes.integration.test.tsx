import { transferableAbortController } from 'node:util';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, matchRoutes, RouterProvider } from 'react-router';
import { vi } from 'vitest';
import { orvalTransport } from '@/shared/api/client/orvalTransport';
import { routes } from '@/app/router/routes';
import { useStore } from '@/store';
import type { MyProfileDto } from '@/shared/api/generated/models/myProfileDto.dto';

vi.unmock('react-router');
// Routing owns navigation/guards; live transport has separate unit and managed real-stack acceptance.
vi.mock('@/shared/api/websocket/notificationStream', () => ({
  startNotificationStream: () => () => {},
}));
vi.mock('@/shared/api/client/api', () => ({
  apiClient: { clearCsrf: vi.fn(), setUnauthorizedHandler: vi.fn() },
}));
vi.mock('@/shared/api/client/orvalTransport', () => ({
  orvalTransport: vi.fn().mockRejectedValue(new Error('Network is isolated in this routing test')),
}));
vi.mock('@tanstack/react-query-devtools', () => ({ ReactQueryDevtools: () => null }));

const user: MyProfileDto = {
  id: 1,
  username: 'route-user',
  email: 'route-user@example.test',
  displayName: 'Route User',
  avatarUrl: null,
  bio: null,
  role: 'USER',
  status: 'ACTIVE',
  postCount: 0,
  commentCount: 0,
  createdAt: '2026-01-01T00:00:00Z',
};
// jsdom's controller is incompatible with Node 24's native Request used by the data router.
vi.stubGlobal('AbortController', transferableAbortController().constructor);
afterAll(() => vi.unstubAllGlobals());

const routers: ReturnType<typeof createMemoryRouter>[] = [];
async function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  routers.push(router);
  render(<RouterProvider router={router} />);
  // Route modules must finish loading before asserting guard/navigation behavior.
  await waitFor(() => expect(router.state.initialized).toBe(true), { timeout: 5000 });
  return router;
}
beforeEach(() => {
  vi.mocked(orvalTransport).mockRejectedValue({ isAxiosError: true, response: { status: 401 } });
  useStore.setState({ isInitialized: true, isAuthenticated: false });
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  routers.splice(0).forEach((router) => router.dispose());
  vi.restoreAllMocks();
});

it.each(['/login', '/register', '/', '/forum?tag=react&page=2', '/search?q=react'])(
  'resolves the actual public route %s without a Next runtime',
  async (path) => {
    const router = await open(path);
    await waitFor(() => expect(router.state.navigation.state).toBe('idle'));
    await waitFor(() => expect(router.state.initialized).toBe(true), { timeout: 5000 });
    expect(router.state.errors).toBeNull();
    await waitFor(() => expect(document.querySelector('form, header')).not.toBeNull());
    expect(router.state.location.search).toBe(new URL(path, 'http://test').search);
  }
);
it.each([
  ['/', '/forum'],
  ['/?sort=top', '/forum?sort=top'],
  ['/?topic=Gaming&sort=top&page=2', '/forum?topic=Gaming&sort=top&page=2'],
])('opens the forum, the main page, for %s as %s, with the same query', async (path, expected) => {
  const router = await open(path);
  await waitFor(() => expect(router.state.navigation.state).toBe('idle'));
  const { pathname, search } = router.state.location;
  expect(pathname + search).toBe(expected);
  // The redirect replaces `/`, so Back does not return to a page that only redirects.
  expect(router.state.historyAction).toBe('REPLACE');
});

it('has no Home page: `/` is only the way to the forum', () => {
  const root = routes[0].children?.find((route) => route.children?.some((child) => child.index));
  const index = root?.children?.find((child) => child.index);
  // The loader does the work, before anything is drawn.
  expect(index?.loader).toBeTypeOf('function');
  expect(index?.lazy).toBeUndefined();
  // The route still has a leaf for the router to match, and it draws nothing: not a page.
  expect(index?.Component).toBeTypeOf('function');
  const Leaf = index!.Component!;
  const { container } = render(<Leaf />);
  expect(container).toBeEmptyDOMElement();
});

it.each(['/', '/?sort=top', '/?topic=Gaming&sort=top&page=2'])(
  'does not warn that the route for %s has no element: its leaf exists although it redirects',
  async (path) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const router = await open(path);
    await waitFor(() => expect(router.state.navigation.state).toBe('idle'));
    expect(router.state.location.pathname).toBe('/forum');
    const missingLeaf = warn.mock.calls.filter(([message]) =>
      /does not have an element or Component/.test(String(message))
    );
    expect(missingLeaf).toEqual([]);
  }
);

it.each(['/login', '/register'])(
  'every link on %s leads to a page that exists (no dead ends)',
  async (path) => {
    await open(path);
    await waitFor(() => expect(document.querySelector('form')).not.toBeNull());

    const hrefs = [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')!);
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) {
      expect(matchRoutes(routes, href), `${href} has no route`).not.toBeNull();
    }
  }
);

it('opens the public page of an author for a guest, and asks the API for that username', async () => {
  const router = await open('/users/some_author');
  await waitFor(() =>
    expect(vi.mocked(orvalTransport)).toHaveBeenCalledWith(
      expect.objectContaining({ url: '/users/some_author', method: 'GET' }),
      expect.anything()
    )
  );
  expect(router.state.location.pathname).toBe('/users/some_author');
  expect(router.state.errors).toBeNull();
});

it('reads the dynamic post slug from the browser route and asks the API for that post', async () => {
  await open('/forum/a-real-slug');
  await waitFor(() =>
    expect(vi.mocked(orvalTransport)).toHaveBeenCalledWith(
      expect.objectContaining({ url: '/forum/posts/a-real-slug', method: 'GET' }),
      expect.anything()
    )
  );
});
it.each([
  '/profile',
  '/profile/publications',
  '/settings',
  '/settings/account',
  '/notifications',
  '/admin',
])('redirects a guest opening %s directly', async (path) => {
  const router = await open(path);
  await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  expect(await screen.findByRole('heading', { name: 'Welcome Back' })).toBeVisible();
});
it('opens the dashboard for a guest too: its figures are public', async () => {
  const router = await open('/dashboard');
  await waitFor(() => expect(router.state.navigation.state).toBe('idle'));
  expect(router.state.location.pathname).toBe('/dashboard');
  expect(router.state.errors).toBeNull();
  expect(await screen.findByRole('heading', { name: 'Analytics Dashboard' })).toBeVisible();
  expect(screen.getAllByRole('complementary')).toHaveLength(1);
  // The user's own totals need a session, so a guest is not offered them.
  expect(screen.queryByText('Your posts')).not.toBeInTheDocument();
});
it.each([
  ['/settings/profile', false],
  ['/settings/account', false],
  ['/profile', true],
  ['/forum', true],
])(
  '%s has the sidebar: %s (the settings use the whole width, as in the design)',
  async (path, hasSidebar) => {
    useStore.setState({ isAuthenticated: true });
    vi.mocked(orvalTransport).mockImplementation(async (config) => {
      if (config.url === '/users/me') return user as never;
      throw new Error('Network is isolated in this routing test');
    });
    const router = await open(path);
    await waitFor(() => expect(router.state.initialized).toBe(true));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Account menu' })).toBeVisible());
    expect(router.state.location.pathname).toBe(path);
    if (hasSidebar) expect(screen.getByRole('complementary')).toBeInTheDocument();
    else expect(screen.queryByRole('complementary')).toBeNull();
  }
);

it.each([
  '/profile',
  '/settings/profile',
  '/settings/account',
  '/notifications',
  '/dashboard',
  '/admin',
])('renders the implemented protected route %s for its permitted user', async (path) => {
  useStore.setState({ isAuthenticated: true });
  vi.mocked(orvalTransport).mockImplementation(async (config) => {
    if (config.url === '/users/me') return { ...user, role: 'ADMIN' } as never;
    throw new Error('Network is isolated in this routing test');
  });
  const router = await open(path);
  await waitFor(() => expect(router.state.initialized).toBe(true));
  expect(router.state.errors).toBeNull();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Account menu' })).toBeVisible());
  expect(router.state.location.pathname).toBe(path);
});
it.each(['/settings', '/settings/notifications', '/settings/nonsense'])(
  'sends %s to the profile section of the settings',
  async (path) => {
    useStore.setState({ isAuthenticated: true });
    vi.mocked(orvalTransport).mockImplementation(async (config) => {
      if (config.url === '/users/me') return user as never;
      throw new Error('Network is isolated in this routing test');
    });
    const router = await open(path);
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/profile'));
    expect(router.state.errors).toBeNull();
    expect(await screen.findByRole('form', { name: 'Profile information' })).toBeVisible();
  }
);
it('opens the privacy section of the settings at its own address', async () => {
  useStore.setState({ isAuthenticated: true });
  vi.mocked(orvalTransport).mockImplementation(async (config) => {
    if (config.url === '/users/me') return user as never;
    if (config.url === '/users/me/analytics-visibility') return { enabled: false } as never;
    throw new Error('Network is isolated in this routing test');
  });
  const router = await open('/settings/privacy');
  expect(await screen.findByRole('form', { name: 'Public analytics summary' })).toBeVisible();
  expect(router.state.location.pathname).toBe('/settings/privacy');
});
describe('leaving a settings section with unsaved changes', () => {
  async function openProfileSection() {
    useStore.setState({ isAuthenticated: true });
    vi.mocked(orvalTransport).mockImplementation(async (config) => {
      if (config.url === '/users/me') return user as never;
      throw new Error('Network is isolated in this routing test');
    });
    const router = await open('/settings/profile');
    await screen.findByRole('form', { name: 'Profile information' });
    return router;
  }

  it('asks first, and keeps the edits when the user stays', async () => {
    const router = await openProfileSection();
    const person = userEvent.setup();
    await person.type(screen.getByLabelText('Bio'), 'Unsaved words');

    await person.click(screen.getByRole('link', { name: 'Account' }));

    expect(await screen.findByRole('alertdialog', { name: 'Leave without saving?' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/profile');
    await person.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/settings/profile');
    expect(screen.getByLabelText('Bio')).toHaveValue('Unsaved words');
  });

  it('leaves and drops the edits when the user chooses to', async () => {
    const router = await openProfileSection();
    const person = userEvent.setup();
    await person.type(screen.getByLabelText('Bio'), 'Unsaved words');

    await person.click(screen.getByRole('link', { name: 'Account' }));
    await person.click(await screen.findByRole('button', { name: 'Leave and discard changes' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/account'));
    expect(await screen.findByRole('form', { name: 'Account settings' })).toBeVisible();
  });

  it('does not ask when nothing was changed', async () => {
    const router = await openProfileSection();

    await userEvent.setup().click(screen.getByRole('link', { name: 'Account' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/account'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
describe('leaving the privacy section with an unsaved choice', () => {
  async function openPrivacySection() {
    useStore.setState({ isAuthenticated: true });
    vi.mocked(orvalTransport).mockImplementation(async (config) => {
      if (config.url === '/users/me') return user as never;
      if (config.url === '/users/me/analytics-visibility') return { enabled: false } as never;
      throw new Error('Network is isolated in this routing test');
    });
    const router = await open('/settings/privacy');
    await screen.findByRole('form', { name: 'Public analytics summary' });
    return router;
  }
  const choice = () => screen.getByRole('switch', { name: /make my analytics summary public/i });

  it('asks first, and keeps the choice when the user stays', async () => {
    const router = await openPrivacySection();
    const person = userEvent.setup();
    await person.click(await screen.findByRole('switch'));

    await person.click(screen.getByRole('link', { name: 'Account' }));

    expect(await screen.findByRole('alertdialog', { name: 'Leave without saving?' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/privacy');
    await person.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(choice()).toBeChecked();
  });

  it('leaves and drops the choice when the user chooses to', async () => {
    const router = await openPrivacySection();
    const person = userEvent.setup();
    await person.click(await screen.findByRole('switch'));

    await person.click(screen.getByRole('link', { name: 'Account' }));
    await person.click(await screen.findByRole('button', { name: 'Leave and discard changes' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/account'));
  });

  it('does not ask when nothing was changed', async () => {
    const router = await openPrivacySection();

    await userEvent.setup().click(screen.getByRole('link', { name: 'Account' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/account'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
it('rejects the admin page for an ordinary authenticated user', async () => {
  useStore.setState({ isAuthenticated: true });
  vi.mocked(orvalTransport).mockImplementation(async (config) => {
    if (config.url === '/users/me') return user as never;
    throw new Error('Network is isolated in this routing test');
  });
  const router = await open('/admin');
  // The guard sends the user to `/`, which leads to the forum, the main page.
  await waitFor(() => expect(router.state.location.pathname).toBe('/forum'));
  expect(screen.queryByText('Admin Dashboard')).not.toBeInTheDocument();
});
it('renders a client not-found view with a way home', async () => {
  await open('/not-a-route');
  expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Return home' })).toHaveAttribute('href', '/');
});

describe('the data and privacy page (PWDRZ-218)', () => {
  it('opens for a guest and asks to sign in only for the own values', async () => {
    const router = await open('/privacy');

    expect(await screen.findByRole('heading', { name: 'My data and privacy' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/privacy');
    expect(router.state.errors).toBeNull();
    expect(screen.queryByRole('complementary')).toBeNull();
  });

  it('is linked from the footer of the main pages', async () => {
    await open('/forum');

    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'How Orbita uses your data' })).toHaveAttribute(
        'href',
        '/privacy'
      )
    );
  });
});
