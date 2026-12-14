// PWDRZ-67 owns full comments acceptance; the published API is implemented.
import { Link } from 'react-router';
import { useCallback } from 'react';
import { useComments } from '@/shared/api/forum/useComments';
import { apiErrorMessage, apiErrorStatus } from '@/shared/api/client/apiError';
import { useCurrentUser } from '@/shared/api/profile/currentUser';
import { useStore } from '@/store';
import { CommentForm } from './CommentForm';
import { CommentItem } from './CommentItem';
import { COMMENT_TARGET_FAILED_TEXT, COMMENT_TARGET_TEXT } from './comment.const';
import { containsComment } from './comments';
import { useCommentTarget } from './useCommentTarget';
import RetryButton from '@/shared/ui/RetryButton';
import { cn } from '@/shared/lib/cn';

const GENERIC_ERROR_MESSAGE = 'Something went wrong. Please try again.';

interface CommentSectionProps {
  slug: string;
  postId: number;
  /** The post is locked: no comment of it can be edited. */
  locked?: boolean;
  /** The comment a link asked to see. */
  targetId?: number | null;
  /** That comment is on screen. Must be stable between renders. */
  onTargetFound?: (commentId: number) => void;
}

export function CommentSection({
  slug,
  postId,
  locked = false,
  targetId = null,
  onTargetFound,
}: CommentSectionProps) {
  const user = useCurrentUser() ?? null;
  const isAuthenticated = useStore((state) => state.isAuthenticated);
  // False until the session restore after a reload has finished. Until then we do not know yet
  // whether the visitor is signed in, so the sign-in prompt must not flash.
  const isInitialized = useStore((state) => state.isInitialized);
  const { query, addComment, deleteComment, updateComment } = useComments(slug, postId);

  const { data, isLoading, isError, hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const comments = data?.pages.flatMap((page) => page.content) ?? [];
  const totalRoots = data?.pages[0]?.totalElements ?? 0;

  const { refetch } = query;
  const loadNextPage = useCallback(() => void fetchNextPage(), [fetchNextPage]);
  const { status: target, retry } = useCommentTarget({
    targetId,
    found: targetId !== null && containsComment(comments, targetId),
    loaded: data !== undefined,
    hasNextPage: Boolean(hasNextPage),
    fetching: query.isFetching,
    failed: isError,
    nextPageFailed: query.isFetchNextPageError,
    loadNextPage,
    reload: refetch,
    onFound: onTargetFound,
  });

  const getErrorMessage = useCallback((error: unknown) => {
    // The server explains client errors usefully (for example the nesting depth limit). Anything
    // else (5xx, network) could expose internals, so it gets a fixed message.
    const status = apiErrorStatus(error);
    return status !== undefined && status < 500
      ? apiErrorMessage(error, GENERIC_ERROR_MESSAGE)
      : GENERIC_ERROR_MESSAGE;
  }, []);

  async function handleAdd(content: string) {
    await addComment.mutateAsync({ content });
  }

  async function handleReply(parentId: number, content: string) {
    await addComment.mutateAsync({ content, parentId });
  }

  async function handleDelete(commentId: number) {
    await deleteComment.mutateAsync(commentId);
  }

  async function handleEdit(commentId: number, content: string) {
    await updateComment.mutateAsync({ id: commentId, content });
  }

  return (
    <section aria-labelledby="comments-heading" className="flex flex-col gap-4">
      <h2 id="comments-heading" className="text-lg font-semibold text-fg">
        {/* totalElements counts the top-level comments only, replies are not in it. */}
        Comments{data ? ` (${totalRoots} ${totalRoots === 1 ? 'thread' : 'threads'})` : ''}
      </h2>

      {isAuthenticated ? (
        <CommentForm onSubmit={handleAdd} getErrorMessage={getErrorMessage} />
      ) : (
        isInitialized && (
          <p className="text-sm text-fg-subtle">
            <Link to="/login" className="text-accent hover:text-accent-hover">
              Sign in
            </Link>{' '}
            to leave a comment.
          </p>
        )
      )}

      {isLoading && <p className="text-sm text-fg-subtle">Loading comments…</p>}
      {isError && (
        <p role="alert" className="text-sm text-danger">
          Failed to load comments.
        </p>
      )}
      {!isLoading && !isError && comments.length === 0 && (
        <p className="text-sm text-fg-subtle">No comments yet. Be the first!</p>
      )}

      {/* Mounted for the whole visit, so a screen reader hears the text change. */}
      {targetId !== null && (
        <p
          role="status"
          className={cn('text-sm text-fg-subtle', !COMMENT_TARGET_TEXT[target] && 'sr-only')}
        >
          {COMMENT_TARGET_TEXT[target]}
        </p>
      )}
      {target === 'failed' && data && (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-fg-muted">{COMMENT_TARGET_FAILED_TEXT}</p>
          <RetryButton onRetry={retry} retrying={query.isFetching} variant="outline" />
        </div>
      )}

      {comments.length > 0 && (
        <ul className="flex flex-col gap-3">
          {comments.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              user={user}
              targetId={targetId}
              onReply={handleReply}
              onDelete={handleDelete}
              onEdit={handleEdit}
              locked={locked}
              getErrorMessage={getErrorMessage}
            />
          ))}
        </ul>
      )}

      {hasNextPage && (
        <button
          type="button"
          onClick={() => fetchNextPage()}
          disabled={isFetchingNextPage}
          className="self-center text-sm text-accent transition-colors hover:text-accent-hover disabled:opacity-50"
        >
          {isFetchingNextPage ? 'Loading…' : 'Load more comments'}
        </button>
      )}
    </section>
  );
}
