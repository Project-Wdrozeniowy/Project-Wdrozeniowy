import type { InfiniteData } from '@tanstack/react-query';
import { useRef } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import UnsubscribeButton from '@/features/post-subscription/UnsubscribeButton';
import type { PagedResponse } from '@/shared/api/client/pagination.dto';
import type { PostSummaryDto as PostSummary } from '@/shared/api/generated/models/postSummaryDto.dto';
import { getLoadPhase } from '@/shared/lib/loadPhase';
import PanelError from '@/shared/ui/PanelError';
import {
  SUBSCRIPTIONS_EMPTY_LINK,
  SUBSCRIPTIONS_EMPTY_TEXT,
  SUBSCRIPTIONS_ERROR_TEXT,
  SUBSCRIPTIONS_LOADING_LABEL,
  SUBSCRIPTIONS_REFRESH_ERROR_TEXT,
  subscriptionsCountLabel,
} from '@/widgets/post-feed/config/subscriptions.const';
import { toPostCardData } from '@/widgets/post-feed/lib/postCard';
import PostCard from './PostCard';
import PostFeedSkeleton from './PostFeedSkeleton';

/** What the list reads from `useMySubscriptions`; the screen owns the query. */
interface SubscriptionQuery {
  data: InfiniteData<PagedResponse<PostSummary>> | undefined;
  isPending: boolean;
  isLoadingError: boolean;
  isFetching: boolean;
  errorUpdateCount: number;
  isRefetchError: boolean;
  isFetchNextPageError: boolean;
  isFetchingNextPage: boolean;
  hasNextPage: boolean;
  fetchNextPage: () => unknown;
  refetch: () => unknown;
}

interface SubscriptionListProps {
  query: SubscriptionQuery;
  /** Names the region. */
  label: string;
  /** Show only this many, and no way to load more (the screen links to the whole list). */
  limit?: number;
  /** Shown under the list when there is at least one subscription. */
  footer?: ReactNode;
}

/**
 * The posts the user follows, each as a post card with an "Unsubscribe" action, and the loading,
 * empty, failed and refresh-failed states. When a row leaves, the focus goes to the region, so a
 * keyboard user does not lose their place on the page.
 */
export default function SubscriptionList({ query, label, limit, footer }: SubscriptionListProps) {
  const regionRef = useRef<HTMLElement>(null);
  const pages = query.data?.pages ?? [];
  // The pages are offset-based: a post can come again as the first of the next page.
  const unique = [
    ...new Map(pages.flatMap((page) => page.content).map((post) => [post.id, post])).values(),
  ];
  const posts = limit === undefined ? unique : unique.slice(0, limit);
  const total = pages.at(-1)?.totalElements ?? 0;
  const phase = getLoadPhase(query);

  let body;
  if (phase === 'failed' || phase === 'retrying') {
    // Kept on screen while the retry runs, so the keyboard user keeps their place.
    body = (
      <PanelError
        message={SUBSCRIPTIONS_ERROR_TEXT}
        onRetry={() => query.refetch()}
        retrying={phase === 'retrying'}
      />
    );
  } else if (phase === 'loading') {
    body = <PostFeedSkeleton label={SUBSCRIPTIONS_LOADING_LABEL} />;
  } else if (posts.length === 0 && query.isRefetchError) {
    // An old empty list must not be stated as the truth.
    body = (
      <PanelError
        message={SUBSCRIPTIONS_REFRESH_ERROR_TEXT}
        onRetry={() => query.refetch()}
        retrying={query.isFetching}
      />
    );
  } else if (posts.length === 0) {
    body = (
      <div className="flex flex-col items-start gap-2 text-sm">
        <p className="text-fg-subtle">{SUBSCRIPTIONS_EMPTY_TEXT}</p>
        <Link
          to={SUBSCRIPTIONS_EMPTY_LINK.to}
          className="text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-blue-500"
        >
          {SUBSCRIPTIONS_EMPTY_LINK.label}
        </Link>
      </div>
    );
  } else {
    body = (
      <>
        <p className="text-fg-subtle text-sm">{subscriptionsCountLabel(total)}</p>
        <ul className="flex flex-col gap-3 list-none m-0 p-0">
          {posts.map((post) => (
            <li key={post.id}>
              <PostCard
                post={toPostCardData(post)}
                actions={
                  <UnsubscribeButton
                    slug={post.slug}
                    title={post.title}
                    onRemoved={() => regionRef.current?.focus()}
                  />
                }
              />
            </li>
          ))}
        </ul>
        {query.isRefetchError && (
          <p role="alert" className="text-warning text-sm">
            {SUBSCRIPTIONS_REFRESH_ERROR_TEXT}
          </p>
        )}
        {query.isFetchNextPageError && (
          <p role="alert" className="text-warning text-sm">
            {SUBSCRIPTIONS_ERROR_TEXT}
          </p>
        )}
        {limit === undefined && query.hasNextPage && (
          <button
            type="button"
            onClick={() => {
              // A refresh under way is kept: it may be taking back a post.
              if (!query.isFetchingNextPage) void query.fetchNextPage();
            }}
            aria-disabled={query.isFetchingNextPage}
            className="self-center rounded border border-line-strong px-4 py-2 text-sm font-semibold text-fg-soft hover:bg-raised aria-disabled:opacity-60 aria-disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            {query.isFetchingNextPage ? 'Loading…' : 'Load more'}
          </button>
        )}
        {footer}
      </>
    );
  }

  return (
    <section
      ref={regionRef}
      aria-label={label}
      tabIndex={-1}
      className="flex flex-col gap-3 outline-none"
    >
      {body}
    </section>
  );
}
