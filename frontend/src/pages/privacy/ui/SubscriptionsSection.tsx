import { Link } from 'react-router';
import {
  SUBSCRIPTIONS_EMPTY_TEXT,
  SUBSCRIPTIONS_ERROR_TEXT,
  SUBSCRIPTIONS_LINK,
  SUBSCRIPTIONS_LOADING_LABEL,
  SUBSCRIPTIONS_NOTE,
  SUBSCRIPTIONS_TITLE,
} from '@/pages/privacy/config/myData.const';
import { PROFILE_SUBSCRIPTIONS_SIZE } from '@/shared/api/forum/subscription.const';
import { useMySubscriptions } from '@/shared/api/forum/useMySubscriptions';
import { postHref } from '@/shared/lib/searchUrl';
import QueryState from '@/shared/ui/QueryState';
import DataSection from './DataSection';
import RowsSkeleton from './RowsSkeleton';
import SectionLinks from './SectionLinks';
import StaleNotice from './StaleNotice';

interface SubscriptionsSectionProps {
  userId: number;
}

/** The most recent watched discussions; all of them, and muting, are on their own page. */
export default function SubscriptionsSection({ userId }: SubscriptionsSectionProps) {
  const query = useMySubscriptions(userId, PROFILE_SUBSCRIPTIONS_SIZE);
  const posts = query.data?.pages[0]?.content ?? [];

  return (
    <DataSection title={SUBSCRIPTIONS_TITLE}>
      <p className="text-fg-muted text-sm">{SUBSCRIPTIONS_NOTE}</p>
      <StaleNotice
        stale={query.isRefetchError}
        retrying={query.isFetching}
        onRetry={() => query.refetch()}
      />
      <QueryState
        query={query}
        errorText={SUBSCRIPTIONS_ERROR_TEXT}
        skeleton={<RowsSkeleton label={SUBSCRIPTIONS_LOADING_LABEL} />}
        empty={posts.length === 0 && !query.isRefetchError}
        emptyText={SUBSCRIPTIONS_EMPTY_TEXT}
      >
        <ul className="flex flex-col divide-y divide-line list-none m-0 p-0 text-sm">
          {posts.map((post) => (
            <li key={post.id} className="py-2 break-words">
              <Link
                to={postHref(post.slug)}
                className="font-semibold text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-blue-500"
              >
                {post.title}
              </Link>
            </li>
          ))}
        </ul>
      </QueryState>
      <SectionLinks links={[SUBSCRIPTIONS_LINK]} />
    </DataSection>
  );
}
