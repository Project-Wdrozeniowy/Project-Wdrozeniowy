import { fireEvent, render, screen } from '@testing-library/react';
import ProfileHeaderCard from '@/shared/ui/ProfileHeaderCard';
import type { UserProfileDto } from '@/shared/api/generated/models/userProfileDto.dto';

const PROFILE: UserProfileDto = {
  id: 1,
  username: 'alice',
  displayName: 'Alice A.',
  avatarUrl: 'https://example.com/one.png',
  bio: 'Full-stack developer.',
  role: 'MODERATOR',
  status: 'ACTIVE',
  postCount: 12,
  commentCount: 5,
  createdAt: '2026-10-01T10:00:00.000Z',
};

describe('ProfileHeaderCard', () => {
  it('shows the public fields: name, @username, role, joined month, counts and bio', () => {
    render(<ProfileHeaderCard profile={PROFILE} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Alice A.' })).toBeInTheDocument();
    expect(screen.getByText('@alice')).toBeInTheDocument();
    expect(screen.getByText('Moderator')).toBeInTheDocument();
    expect(screen.getByText('Joined October 2026')).toBeInTheDocument();
    expect(screen.getByText('12 Posts')).toBeInTheDocument();
    expect(screen.getByText('5 Comments')).toBeInTheDocument();
    expect(screen.getByText('Full-stack developer.')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Avatar of Alice A.' })).toHaveAttribute(
      'src',
      'https://example.com/one.png'
    );
  });

  it('uses the username as the name when there is no display name, and the initial as the avatar', () => {
    render(<ProfileHeaderCard profile={{ ...PROFILE, displayName: ' ', avatarUrl: null }} />);

    expect(screen.getByRole('heading', { level: 1, name: 'alice' })).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText('A', { selector: 'span[aria-hidden="true"]' })).toBeInTheDocument();
  });

  it('never shows a private field, even when the object it is given carries one', () => {
    render(
      <ProfileHeaderCard
        profile={{ ...PROFILE, email: 'alice@example.com', status: 'ACTIVE' } as UserProfileDto}
      />
    );

    expect(screen.queryByText(/alice@example\.com/)).toBeNull();
    expect(screen.queryByText(/ACTIVE|BANNED|status/i)).toBeNull();
  });

  it('shows what the screen adds below the bio, and nothing else', () => {
    render(
      <ProfileHeaderCard profile={PROFILE}>
        <a href="/profile">Open your profile</a>
      </ProfileHeaderCard>
    );

    expect(screen.getByRole('link', { name: 'Open your profile' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /edit/i })).toBeNull();
  });

  it('shows the new image after a broken link is replaced by a working one, and not for the same one', () => {
    const { rerender } = render(<ProfileHeaderCard profile={PROFILE} />);
    fireEvent.error(screen.getByRole('img'));
    expect(screen.queryByRole('img')).toBeNull();

    rerender(<ProfileHeaderCard profile={{ ...PROFILE, postCount: 3 }} />);
    expect(screen.queryByRole('img')).toBeNull();

    rerender(
      <ProfileHeaderCard profile={{ ...PROFILE, avatarUrl: 'https://example.com/two.png' }} />
    );
    expect(screen.getByRole('img')).toHaveAttribute('src', 'https://example.com/two.png');
  });

  it.each(['ftp://example.com/a.png', 'javascript:alert(1)', 'data:image/png;base64,AAAA'])(
    'does not load an image from %s',
    (avatarUrl) => {
      render(<ProfileHeaderCard profile={{ ...PROFILE, avatarUrl }} />);

      expect(screen.queryByRole('img')).toBeNull();
    }
  );

  it('leaves the date out for a value that is not a date, and the bio out when there is none', () => {
    render(<ProfileHeaderCard profile={{ ...PROFILE, createdAt: 'not-a-date', bio: null }} />);

    expect(screen.queryByText(/Joined/)).toBeNull();
    expect(screen.queryByText('Full-stack developer.')).toBeNull();
  });
});
