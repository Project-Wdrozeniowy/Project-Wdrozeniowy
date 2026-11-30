import { render, screen } from '@testing-library/react';
import NavLinks from '../NavLinks';
import { NAV_LINKS } from '../header.const';
import { HomeIcon } from '@/shared/ui/icons';
import { isActiveLink } from '@/shared/lib/isActiveLink';

describe('isActiveLink', () => {
  it('matches home only exactly', () => {
    expect(isActiveLink('/', '/')).toBe(true);
    expect(isActiveLink('/forum', '/')).toBe(false);
  });

  it('matches nested routes under a section', () => {
    expect(isActiveLink('/forum', '/forum')).toBe(true);
    expect(isActiveLink('/forum/my-post', '/forum')).toBe(true);
  });

  it('does not match a path that merely shares a prefix', () => {
    expect(isActiveLink('/forums', '/forum')).toBe(false);
  });
});

describe('NavLinks', () => {
  // The top bar of the app: the forum is the main page, so there is no separate Home link.
  const links = [
    { href: '/forum', label: 'Forum' },
    { href: '/dashboard', label: 'Analytics' },
  ];

  it('marks the current section with aria-current', () => {
    render(<NavLinks links={links} pathname="/forum/my-post" />);
    expect(screen.getByRole('link', { name: 'Forum' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Analytics' })).not.toHaveAttribute('aria-current');
  });

  it('has the forum and the analytics and no Home link, as in the app', () => {
    render(<NavLinks links={NAV_LINKS} pathname="/forum" />);

    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Forum',
      'Analytics',
    ]);
    expect(screen.getByRole('link', { name: 'Forum' })).toHaveAttribute('href', '/forum');
  });

  it('gives the forum the home icon', () => {
    render(<NavLinks links={NAV_LINKS} pathname="/forum" />);

    const forumIcon = screen.getByRole('link', { name: 'Forum' }).querySelector('svg');
    const { container } = render(<HomeIcon />);
    expect(forumIcon?.innerHTML).toBe(container.querySelector('svg')?.innerHTML);
  });

  it('shows an icon with each link, hidden from assistive technology, so the name stays the label', () => {
    render(<NavLinks links={NAV_LINKS} pathname="/" />);

    for (const name of ['Forum', 'Analytics']) {
      const link = screen.getByRole('link', { name });
      expect(link.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    }
  });
});
