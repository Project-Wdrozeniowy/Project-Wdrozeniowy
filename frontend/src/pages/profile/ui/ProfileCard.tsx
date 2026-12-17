import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { DATA_PAGE_PATH, DATA_PAGE_TITLE } from '@/shared/constants/dataPage.const';
import ProfileCompareLink from './ProfileCompareLink';
import ProfileHeaderCard from '@/shared/ui/ProfileHeaderCard';
import type { MyProfileDto as MyProfile } from '@/shared/api/generated/models/myProfileDto.dto';

interface ProfileCardProps {
  profile: MyProfile;
  /** The vote totals, which load on their own, so the card never waits for them. */
  votes?: ReactNode;
}

/** The signed-in user's own card: the shared header, then the totals and the way to the editor. */
export default function ProfileCard({ profile, votes }: ProfileCardProps) {
  return (
    <ProfileHeaderCard profile={profile}>
      {votes}

      {/* Owner-only: this card is the own profile; the public author page has no such action. */}
      <ProfileCompareLink />
      <Link
        to="/settings/profile"
        className="self-start text-accent hover:text-accent-hover text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-500"
      >
        Edit profile
      </Link>
      <Link
        to={DATA_PAGE_PATH}
        className="self-start text-accent hover:text-accent-hover text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-500"
      >
        {DATA_PAGE_TITLE}
      </Link>
    </ProfileHeaderCard>
  );
}
