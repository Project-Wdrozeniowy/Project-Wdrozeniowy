import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import {
  SUBSCRIPTIONS_EMPTY_TEXT,
  SUBSCRIPTIONS_ERROR_TEXT,
  SUBSCRIPTIONS_LOADING_LABEL,
  SUBSCRIPTIONS_TITLE,
} from '@/pages/privacy/config/myData.const';
import { useSubscriptions } from '@/shared/api/forum/useSubscriptions';
import { postHref } from '@/shared/lib/searchUrl';
import QueryState from '@/shared/ui/QueryState';
import DataSection from './DataSection';
import StaleNotice from './StaleNotice';
import RowsSkeleton from './RowsSkeleton';

interface SubscriptionsSectionProps {
  userId: number;
}

/** There is no page of followed posts in the app, so they are listed here. */
export default function SubscriptionsSection({ userId }: SubscriptionsSectionProps) {
  const query = useSubscriptions(userId);
  const posts = [
    ...new Map(
      (query.data?.pages ?? []).flatMap((page) => page.content).map((post) => [post.id, post])
    ).values(),
  ];

  const stale = query.isRefetchError && !query.isFetchNextPageError;
  const list = useRef<HTMLUListElement>(null);
  /** How many posts there were when "Load more" was pressed. */
  const asked = useRef<number | null>(null);

  // The last page takes "Load more" away: the focus goes to the first post it brought.
  useEffect(() => {
    if (asked.current === null || posts.length <= asked.current) return;
    if (!query.hasNextPage) list.current?.querySelectorAll('a')[asked.current]?.focus();
    asked.current = null;
  }, [posts.length, query.hasNextPage]);

  return (
    <DataSection title={SUBSCRIPTIONS_TITLE}>
      <StaleNotice stale={stale} retrying={query.isFetching} onRetry={() => query.refetch()} />
      <QueryState
        query={query}
        errorText={SUBSCRIPTIONS_ERROR_TEXT}
        skeleton={<RowsSkeleton label={SUBSCRIPTIONS_LOADING_LABEL} />}
        empty={posts.length === 0 && !stale}
        emptyText={SUBSCRIPTIONS_EMPTY_TEXT}
      >
        <ul ref={list} className="flex flex-col divide-y divide-line list-none m-0 p-0 text-sm">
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
        {query.isFetchNextPageError && (
          <p role="alert" className="text-warning text-sm">
            {SUBSCRIPTIONS_ERROR_TEXT}
          </p>
        )}
        {query.hasNextPage && (
          <button
            type="button"
            onClick={() => {
              if (query.isFetchingNextPage) return;
              asked.current = posts.length;
              void query.fetchNextPage({ cancelRefetch: false });
            }}
            aria-disabled={query.isFetchingNextPage}
            className="self-center rounded border border-line-strong px-4 py-2 text-sm font-semibold text-fg-soft hover:bg-raised aria-disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            {query.isFetchingNextPage ? 'Loading…' : 'Load more'}
          </button>
        )}
      </QueryState>
    </DataSection>
  );
}
