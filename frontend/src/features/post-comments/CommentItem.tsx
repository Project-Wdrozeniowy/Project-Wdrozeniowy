import { useState } from 'react';
import {
  canDeleteComment,
  canReplyToComment,
  isCommentDeleted,
} from '@/features/post-comments/comments';
import type { Comment } from '@/shared/api/forum/comment.dto';
import type { UserProfileDto as UserProfile } from '@/shared/api/generated/models/userProfileDto.dto';
import { CommentForm } from './CommentForm';
import { commentAnchorId } from '@/shared/lib/commentAnchor';
import { cn } from '@/shared/lib/cn';

interface CommentItemProps {
  comment: Comment;
  user: UserProfile | null;
  /** The comment a link asked to see; it is marked. */
  targetId?: number | null;
  onReply: (parentId: number, content: string) => Promise<void>;
  onDelete: (commentId: number) => Promise<void>;
  getErrorMessage: (error: unknown) => string;
}

export function CommentItem({
  comment,
  user,
  targetId = null,
  onReply,
  onDelete,
  getErrorMessage,
}: CommentItemProps) {
  const isTarget = comment.id === targetId;
  const [showReplyForm, setShowReplyForm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const deleted = isCommentDeleted(comment);
  const authorName = comment.author?.displayName ?? comment.author?.username ?? 'Unknown';

  async function handleDelete() {
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDelete(comment.id);
    } catch (err: unknown) {
      setDeleteError(getErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  async function handleReply(content: string) {
    await onReply(comment.id, content);
    setShowReplyForm(false);
  }

  return (
    <li
      id={commentAnchorId(comment.id)}
      tabIndex={isTarget ? -1 : undefined}
      aria-current={isTarget ? 'true' : undefined}
      className="flex flex-col gap-2 focus:outline-none"
    >
      <div
        className={cn(
          'flex flex-col gap-1 rounded-lg bg-surface px-4 py-3',
          isTarget && 'ring-2 ring-blue-500'
        )}
      >
        {deleted ? (
          <p className="text-sm italic text-fg-subtle">[comment deleted]</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="max-w-full break-all text-xs font-semibold text-fg-muted">
                {authorName}
              </span>
              <time dateTime={comment.createdAt} className="text-xs text-fg-subtle">
                {new Date(comment.createdAt).toLocaleDateString('en-US')}
              </time>
            </div>
            <p className="whitespace-pre-wrap break-words text-sm text-fg-soft">
              {comment.content}
            </p>
            <div className="mt-1 flex items-center gap-3">
              {canReplyToComment(comment, user) && (
                <button
                  type="button"
                  onClick={() => setShowReplyForm((open) => !open)}
                  aria-expanded={showReplyForm}
                  className="text-xs text-fg-subtle transition-colors hover:text-fg-soft"
                >
                  Reply
                </button>
              )}
              {canDeleteComment(comment, user) && (
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleting}
                  className="text-xs text-danger transition-colors hover:opacity-80 disabled:opacity-50"
                >
                  {deleting ? 'Deleting…' : 'Delete'}
                </button>
              )}
            </div>
            {deleteError && (
              <p role="alert" className="text-xs text-danger">
                {deleteError}
              </p>
            )}
          </>
        )}
      </div>

      {showReplyForm && (
        <div className="ml-6">
          <CommentForm
            onSubmit={handleReply}
            getErrorMessage={getErrorMessage}
            label={`Reply to ${authorName}`}
            placeholder="Write a reply…"
            submitLabel="Post reply"
            onCancel={() => setShowReplyForm(false)}
          />
        </div>
      )}

      {comment.replies.length > 0 && (
        <ul className="ml-6 flex flex-col gap-2 border-l-2 border-line pl-4">
          {comment.replies.map((reply) => (
            <CommentItem
              key={reply.id}
              comment={reply}
              user={user}
              targetId={targetId}
              onReply={onReply}
              onDelete={onDelete}
              getErrorMessage={getErrorMessage}
            />
          ))}
        </ul>
      )}
    </li>
  );
}
