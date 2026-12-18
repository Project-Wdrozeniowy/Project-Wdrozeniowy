import { Link } from 'react-router';
import {
  ALL_SUBSCRIPTIONS_LINK,
  PROFILE_SUBSCRIPTIONS_LABEL,
} from '@/pages/profile/config/profileSubscriptions.const';
import { PROFILE_SUBSCRIPTIONS_SIZE } from '@/shared/api/forum/subscription.const';
import { useMySubscriptions } from '@/shared/api/forum/useMySubscriptions';
import { SubscriptionList } from '@/widgets/post-feed';

interface ProfileSubscriptionsProps {
  /** `null` while the profile itself is still loading. */
  userId: number | null;
}

/**
 * The discussions the user watches: the 10 most recent, with a link to the page that lists all of
 * them. Nothing is asked until the tab is open and the account is known.
 */
export default function ProfileSubscriptions({ userId }: ProfileSubscriptionsProps) {
  const query = useMySubscriptions(userId, PROFILE_SUBSCRIPTIONS_SIZE);

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-fg font-semibold text-xl">{PROFILE_SUBSCRIPTIONS_LABEL}</h2>
      <SubscriptionList
        query={query}
        label={PROFILE_SUBSCRIPTIONS_LABEL}
        limit={PROFILE_SUBSCRIPTIONS_SIZE}
        footer={
          <Link
            to={ALL_SUBSCRIPTIONS_LINK.to}
            className="self-start text-accent hover:text-accent-hover text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            {ALL_SUBSCRIPTIONS_LINK.label}
          </Link>
        }
      />
    </div>
  );
}
