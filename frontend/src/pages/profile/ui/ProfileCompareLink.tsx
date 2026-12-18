import { Link } from 'react-router';
import { PROFILE_COMPARE } from '@/pages/profile/config/profileView.const';
import { ChartBarIcon } from '@/shared/ui/icons';

/**
 * The way from the top of the own profile to the comparison of how the posts did. It needs no data
 * of the profile, so it is offered in the card and also while the profile failed to load.
 */
export default function ProfileCompareLink() {
  return (
    <Link
      to={PROFILE_COMPARE.to}
      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 sm:w-auto sm:self-start"
    >
      <ChartBarIcon />
      {PROFILE_COMPARE.label}
    </Link>
  );
}
