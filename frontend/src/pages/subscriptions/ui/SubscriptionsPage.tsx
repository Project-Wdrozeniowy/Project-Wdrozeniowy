import { Link } from 'react-router';
import {
  BACK_TO_PROFILE_LINK,
  SUBSCRIPTIONS_LIST_LABEL,
  SUBSCRIPTIONS_PAGE_SUBTITLE,
  SUBSCRIPTIONS_PAGE_TITLE,
} from '@/pages/subscriptions/config/subscriptions.const';
import { SUBSCRIPTIONS_PAGE_SIZE } from '@/shared/api/forum/subscription.const';
import { useMySubscriptions } from '@/shared/api/forum/useMySubscriptions';
import { useMyProfile } from '@/shared/api/profile/currentUser';
import { getLoadPhase } from '@/shared/lib/loadPhase';
import ProfileLoadError from '@/shared/ui/ProfileLoadError';
import { SubscriptionList } from '@/widgets/post-feed';

/**
 * All the discussions the user follows, the most recent first, a page at a time (`GET
 * /users/me/subscriptions`). The profile's Subscriptions section shows the first ten and links
 * here. The list is the signed-in user's own; nothing is asked until the account is known.
 */
export default function SubscriptionsPage() {
  const profile = useMyProfile();
  const query = useMySubscriptions(profile.data?.id ?? null, SUBSCRIPTIONS_PAGE_SIZE);
  const profilePhase = getLoadPhase(profile);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-fg font-bold text-2xl">{SUBSCRIPTIONS_PAGE_TITLE}</h1>
        <p className="text-fg-subtle text-sm mt-1">{SUBSCRIPTIONS_PAGE_SUBTITLE}</p>
        <Link
          to={BACK_TO_PROFILE_LINK.to}
          className="inline-block mt-2 text-accent hover:text-accent-hover text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-500"
        >
          {BACK_TO_PROFILE_LINK.label}
        </Link>
      </div>
      {profilePhase === 'failed' || profilePhase === 'retrying' ? (
        // Without the account the list cannot be asked for: say so, instead of a skeleton that
        // never ends.
        <ProfileLoadError
          onRetry={() => profile.refetch()}
          retrying={profilePhase === 'retrying'}
        />
      ) : (
        <SubscriptionList query={query} label={SUBSCRIPTIONS_LIST_LABEL} />
      )}
    </div>
  );
}
