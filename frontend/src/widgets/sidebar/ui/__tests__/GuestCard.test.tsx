import { render, screen } from '@testing-library/react';
import GuestCard from '@/widgets/sidebar/ui/GuestCard';

/**
 * PWDRZ-236: what the guest card promises is what a member can do. Saving posts is not available
 * (the member's Save is disabled with "Not available yet") and the feed is not personalized (the
 * sign-up page says so), so neither is promised here. Vote, comment, publish and subscribe to a
 * discussion each work for a member and lead a guest to the sign-in page.
 */
describe('GuestCard', () => {
  it('invites a guest to what a member can do, in these words', () => {
    render(<GuestCard />);

    expect(screen.getByText('Join the community')).toBeVisible();
    expect(
      screen.getByText('Sign in to publish posts, comment, vote and subscribe to discussions.')
    ).toBeVisible();
  });

  it('promises nothing that is not available: no saving, bookmarks, saved posts or personal feed', () => {
    const { container } = render(<GuestCard />);

    expect(container.textContent).not.toMatch(
      /\bsav(e|es|ed|ing)\b|bookmark|personali[sz]|for you|recommend/i
    );
  });

  it('keeps Sign in and Sign up as links to the pages that exist', () => {
    render(<GuestCard />);

    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/register');
  });
});
