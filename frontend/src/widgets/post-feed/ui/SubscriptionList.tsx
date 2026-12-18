import type { InfiniteData } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { PagedResponse } from '@/shared/api/client/pagination.dto';
import type { PostSummaryDto as PostSummary } from '@/shared/api/generated/models/postSummaryDto.dto';
import { getLoadPhase } from '@/shared/lib/loadPhase';
import PanelError from '@/shared/ui/PanelError';
import {
  SUBSCRIPTIONS_EMPTY_TEXT,
  SUBSCRIPTIONS_ERROR_TEXT,
  SUBSCRIPTIONS_LOADING_LABEL,
  SUBSCRIPTIONS_REFRESH_ERROR_TEXT,
} from '@/widgets/post-feed/config/subscriptions.const';
import MuteBanner from './MuteBanner';
import MuteNote from './MuteNote';
import PostFeedSkeleton from './PostFeedSkeleton';
import WatchedRow from './WatchedRow';

/** The most banners shown at once: older mutes can still be undone from their discussion. */
const MUTE_BANNERS = 3;

interface MutedDiscussion {
  slug: string;
  title: string;
}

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
 * The discussions the user watches (PWDRZ-230, Figma "Discussion watching"): a row each, with a Mute
 * button, and the loading, empty, failed and refresh-failed states. When a row is muted it leaves,
 * a banner says "Muted <title>. Undo", and the focus goes to the region, so a keyboard user does
 * not lose their place on the page. A note says what a mute does.
 */
export default function SubscriptionList({ query, label, limit, footer }: SubscriptionListProps) {
  const regionRef = useRef<HTMLElement>(null);
  // The discussions muted last (at most MUTE_BANNERS), each with the way back, newest last.
  const [muted, setMuted] = useState<MutedDiscussion[]>([]);
  const pages = query.data?.pages ?? [];
  // The pages are offset-based: a post can come again as the first of the next page.
  const unique = [
    ...new Map(pages.flatMap((page) => page.content).map((post) => [post.id, post])).values(),
  ];
  const posts = limit === undefined ? unique : unique.slice(0, limit);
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
      <p className="rounded-xl border border-line bg-raised px-4 py-3 text-fg-muted text-sm">
        {SUBSCRIPTIONS_EMPTY_TEXT}
      </p>
    );
  } else {
    body = (
      <>
        <ul className="list-none m-0 p-0 rounded-xl border border-line bg-surface overflow-hidden">
          {posts.map((post) => (
            <WatchedRow
              key={post.id}
              post={post}
              onMuted={() => {
                setMuted((list) =>
                  [
                    ...list.filter((entry) => entry.slug !== post.slug),
                    { slug: post.slug, title: post.title },
                  ].slice(-MUTE_BANNERS)
                );
                regionRef.current?.focus();
              }}
            />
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
      {/* A live region that exists from the first render, so the banner is read when it appears. */}
      <div role="status" className="empty:hidden flex flex-col gap-2">
        {muted.map((entry) => (
          <MuteBanner
            key={entry.slug}
            slug={entry.slug}
            title={entry.title}
            onUndone={() => setMuted((list) => list.filter((other) => other.slug !== entry.slug))}
          />
        ))}
      </div>
      {body}
      <MuteNote />
    </section>
  );
}
