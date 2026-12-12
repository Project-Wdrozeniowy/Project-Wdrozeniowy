import { Link } from 'react-router';
import {
  OWN_COMMENTS_EMPTY_LINK,
  OWN_COMMENTS_EMPTY_TEXT,
  OWN_COMMENTS_ERROR_TEXT,
  OWN_COMMENTS_LOADING_LABEL,
  OWN_COMMENTS_REFRESH_ERROR_TEXT,
  OWN_COMMENTS_TITLE,
  ownCommentsCountLabel,
} from '@/pages/profile/config/ownComments.const';
import { useOwnComments } from '@/shared/api/forum/useOwnComments';
import { getLoadPhase } from '@/shared/lib/loadPhase';
import PanelError from '@/shared/ui/PanelError';
import OwnCommentCard from './OwnCommentCard';
import PostsSkeleton from './PostsSkeleton';

interface ProfileCommentsProps {
  /** `null` while the profile itself is still loading. */
  userId: number | null;
}

/** The user's own comments, newest first, loaded a page at a time. */
export default function ProfileComments({ userId }: ProfileCommentsProps) {
  const query = useOwnComments(userId);
  const pages = query.data?.pages ?? [];
  // A comment written while paging shifts the pages: show each one once.
  const comments = [
    ...new Map(pages.flatMap((page) => page.content).map((entry) => [entry.id, entry])).values(),
  ];
  const total = pages.at(-1)?.totalElements ?? 0;
  const phase = getLoadPhase(query);

  let body;
  if (phase === 'failed' || phase === 'retrying') {
    body = (
      <PanelError
        message={OWN_COMMENTS_ERROR_TEXT}
        onRetry={() => query.refetch()}
        retrying={phase === 'retrying'}
      />
    );
  } else if (userId === null || query.isPending) {
    body = <PostsSkeleton label={OWN_COMMENTS_LOADING_LABEL} />;
  } else if (comments.length === 0 && query.isRefetchError) {
    // An old empty list must not be stated as the truth.
    body = (
      <PanelError
        message={OWN_COMMENTS_REFRESH_ERROR_TEXT}
        onRetry={() => query.refetch()}
        retrying={query.isFetching}
      />
    );
  } else if (comments.length === 0) {
    body = (
      <div className="flex flex-col items-start gap-2 text-sm">
        <p className="text-fg-subtle">{OWN_COMMENTS_EMPTY_TEXT}</p>
        <Link
          to={OWN_COMMENTS_EMPTY_LINK.to}
          className="text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-blue-500"
        >
          {OWN_COMMENTS_EMPTY_LINK.label}
        </Link>
      </div>
    );
  } else {
    body = (
      <>
        <p className="text-fg-subtle text-sm">{ownCommentsCountLabel(total)}</p>
        <ul className="flex flex-col gap-3 list-none m-0 p-0">
          {comments.map((comment) => (
            <li key={comment.id}>
              <OwnCommentCard comment={comment} />
            </li>
          ))}
        </ul>
        {query.isRefetchError && !query.isFetchNextPageError && (
          <p role="alert" className="text-warning text-sm">
            {OWN_COMMENTS_REFRESH_ERROR_TEXT}
          </p>
        )}
        {query.isFetchNextPageError && (
          <p role="alert" className="text-warning text-sm">
            {OWN_COMMENTS_ERROR_TEXT}
          </p>
        )}
        {query.hasNextPage && (
          <button
            type="button"
            onClick={() => {
              // A refresh under way is kept: it may be taking back a destination.
              if (!query.isFetchingNextPage) void query.fetchNextPage({ cancelRefetch: false });
            }}
            aria-disabled={query.isFetchingNextPage}
            className="self-center rounded border border-line-strong px-4 py-2 text-sm font-semibold text-fg-soft hover:bg-raised aria-disabled:opacity-60 aria-disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            {query.isFetchingNextPage ? 'Loading…' : 'Load more'}
          </button>
        )}
      </>
    );
  }

  return (
    <section aria-label={OWN_COMMENTS_TITLE} className="flex flex-col gap-3">
      {body}
    </section>
  );
}
