import { CreatePostButton } from '@/features/create-post/CreatePostButton';
import {
  EMPTY_TEXT,
  LIST_LABEL,
  POSTS_ERROR_TEXT,
  REFRESH_ERROR_TEXT,
  UPDATING_TEXT,
} from '@/pages/publications/config/publications.const';
import { barShare, coverageNotice, sortValue } from '@/pages/publications/lib/publicationsView';
import type { useOwnPostMetrics } from '@/shared/api/analytics/useOwnPostMetrics';
import type { GetMyPostsSort } from '@/shared/api/generated/models/getMyPostsSort.dto';
import { cn } from '@/shared/lib/cn';
import { getLoadPhase } from '@/shared/lib/loadPhase';
import PanelError from '@/shared/ui/PanelError';
import PublicationRow from './PublicationRow';
import PublicationsSkeleton from './PublicationsSkeleton';

interface PublicationsContentProps {
  query: ReturnType<typeof useOwnPostMetrics>;
  sort: GetMyPostsSort;
  /** The page in the address is past the last one; the first is on its way. */
  pageIsGone: boolean;
  onRetry: () => unknown;
}

export default function PublicationsContent({
  query,
  sort,
  pageIsGone,
  onRetry,
}: PublicationsContentProps) {
  const phase = getLoadPhase(query);
  const data = query.data;

  if (phase === 'failed' || phase === 'retrying') {
    return (
      <PanelError message={POSTS_ERROR_TEXT} onRetry={onRetry} retrying={phase === 'retrying'} />
    );
  }
  if (!data || pageIsGone) return <PublicationsSkeleton />;
  if (data.posts.totalElements === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-8">
        <p className="font-semibold text-fg">{EMPTY_TEXT}</p>
        <CreatePostButton />
      </div>
    );
  }

  const posts = data.posts.content;
  const notice = coverageNotice(data.openingsCoverage, data.openingsCollectedFrom);
  const largest = Math.max(0, ...posts.map((post) => sortValue(post, sort) ?? 0));

  return (
    <div className="flex flex-col gap-3">
      {notice && <p className="rounded-lg bg-raised px-3 py-2 text-sm text-fg-muted">{notice}</p>}
      {query.isRefetchError && (
        <PanelError message={REFRESH_ERROR_TEXT} onRetry={onRetry} retrying={query.isFetching} />
      )}
      {/* Always in the page, so that assistive technology hears the words appear. */}
      <p
        role="status"
        className={cn('text-sm text-fg-subtle', !query.isPlaceholderData && 'sr-only')}
      >
        {query.isPlaceholderData ? UPDATING_TEXT : ''}
      </p>
      <ul
        aria-label={LIST_LABEL}
        aria-busy={query.isPlaceholderData || undefined}
        className={cn(
          'list-none m-0 p-0 divide-y divide-line',
          query.isPlaceholderData && 'opacity-70'
        )}
      >
        {posts.map((post) => (
          <PublicationRow
            key={post.postId}
            post={post}
            sort={sort}
            share={barShare(sortValue(post, sort), largest)}
            period={data.period}
            windowStart={data.windowStart}
            coverage={data.openingsCoverage}
          />
        ))}
      </ul>
    </div>
  );
}
