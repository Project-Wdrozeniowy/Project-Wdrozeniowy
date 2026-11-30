import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import MobileTabBar from '@/widgets/header/ui/MobileTabBar';
import { useStore } from '@/store';

let pathname = '/';

vi.mock('react-router', async () =>
  (await import('@/test/routerMock')).routerMock({
    useLocation: () => ({ pathname, search: '', hash: '', state: null, key: 'test' }),
  })
);

beforeEach(() => {
  pathname = '/';
  useStore.setState({ isAuthenticated: false });
});

describe('MobileTabBar', () => {
  it('links the main pages for a guest, in a labelled navigation', () => {
    render(<MobileTabBar />);

    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(nav).toBeInTheDocument();
    // The forum is the main page: one link for it, with the home icon, and no separate Home.
    expect(screen.queryByRole('link', { name: 'Home' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Forum' })).toHaveAttribute('href', '/forum');
    expect(screen.getByRole('link', { name: 'Analytics' })).toHaveAttribute('href', '/dashboard');
    expect(screen.queryByRole('link', { name: 'Profile' })).not.toBeInTheDocument();
  });

  it('adds the profile for a signed-in user', () => {
    useStore.setState({ isAuthenticated: true });

    render(<MobileTabBar />);

    expect(screen.getByRole('link', { name: 'Profile' })).toHaveAttribute('href', '/profile');
  });

  it('marks the current page, and a post still counts as the forum', () => {
    pathname = '/forum/some-post';

    render(<MobileTabBar />);

    expect(screen.getByRole('link', { name: 'Forum' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Analytics' })).not.toHaveAttribute('aria-current');
  });

  it('marks the forum for its own page, and nothing for another one', () => {
    pathname = '/forum';
    const { unmount } = render(<MobileTabBar />);
    expect(screen.getByRole('link', { name: 'Forum' })).toHaveAttribute('aria-current', 'page');
    unmount();

    pathname = '/dashboard';
    render(<MobileTabBar />);
    expect(screen.getByRole('link', { name: 'Forum' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Analytics' })).toHaveAttribute('aria-current', 'page');
  });
});
