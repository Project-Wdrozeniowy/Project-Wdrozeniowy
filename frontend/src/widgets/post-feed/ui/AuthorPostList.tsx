import type { ReactNode } from 'react';
import { useAuthorPosts } from '@/shared/api/forum/useAuthorPosts';
import { getLoadPhase } from '@/shared/lib/loadPhase';
import PanelError from '@/shared/ui/PanelError';
import { toPostCardData } from '@/widgets/post-feed/lib/postCard';
import { uniquePosts } from '@/widgets/post-feed/lib/uniquePosts';
import PostCard from './PostCard';

interface AuthorPostListProps {
  /** Empty while the author is still being looked up: nothing is asked for then (the skeleton stays). */
  username: string;
  /** Names the region. */
  label: string;
  /** Said when the author has no post. */
  emptyText: string;
  /** Said when the posts cannot be loaded. Never the server's text. */
  errorText: string;
  /** Said when a refresh fails while posts are on screen. */
  refreshErrorText: string;
  /** What stands in for the posts while the first page loads (the screen decides its look). */
  skeleton: ReactNode;
}

/**
 * The published posts of one author, newest first, loaded a page at a time (`GET
 * /forum/posts?author=`), for the own profile and for the public page of an author. The screen
 * words every state; this component owns the loading, paging and failure behaviour.
 */
export default function AuthorPostList({
  username,
  label,
  emptyText,
  errorText,
  refreshErrorText,
  skeleton,
}: AuthorPostListProps) {
  const query = useAuthorPosts(username);
  const posts = uniquePosts(query.data?.pages.flatMap((page) => page.content) ?? []);

  const phase = getLoadPhase(query);

  let body;
  if (phase === 'failed' || phase === 'retrying') {
    // A retry keeps the error on screen, so the keyboard user keeps their place.
    body = (
      <PanelError
        message={errorText}
        onRetry={() => query.refetch()}
        retrying={phase === 'retrying'}
      />
    );
  } else if (query.isPending) {
    body = skeleton;
  } else if (posts.length === 0) {
    body = <p className="text-fg-subtle text-sm">{emptyText}</p>;
  } else {
    body = (
      <>
        <ul className="flex flex-col gap-3 list-none m-0 p-0">
          {posts.map((post) => (
            <li key={post.id}>
              <PostCard post={toPostCardData(post)} />
            </li>
          ))}
        </ul>
        {query.isRefetchError && (
          <p role="alert" className="text-warning text-sm">
            {refreshErrorText}
          </p>
        )}
        {query.isFetchNextPageError && (
          <p role="alert" className="text-warning text-sm">
            {errorText}
          </p>
        )}
        {query.hasNextPage && (
          <button
            type="button"
            onClick={() => {
              if (!query.isFetchingNextPage) void query.fetchNextPage();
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
    <section aria-label={label} className="flex flex-col gap-3">
      {body}
    </section>
  );
}
