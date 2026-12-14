import type { InfiniteData } from '@tanstack/react-query';
import type { PagedResponse } from '@/shared/api/client/pagination.dto';
import type { Comment } from '@/shared/api/forum/comment.dto';

/** The comment with this id among the comments and, at any depth, their replies, edited. */
function edit(comments: Comment[], updated: Comment): Comment[] {
  let changed = false;
  const next = comments.map((comment) => {
    if (comment.id === updated.id) {
      // Only a visible comment takes a text: an edit never brings a deleted one back.
      if (comment.status !== 'VISIBLE') return comment;
      changed = true;
      return { ...comment, content: updated.content, updatedAt: updated.updatedAt };
    }
    const replies = edit(comment.replies, updated);
    if (replies === comment.replies) return comment;
    changed = true;
    return { ...comment, replies };
  });
  return changed ? next : comments;
}

/**
 * A loaded thread with one comment's new text and update time in place. The server's answer to an
 * edit carries no replies and its own copy of the votes, so only the two things an edit changes are
 * taken; the position of the comment, its replies, votes and author stay. The same object comes
 * back when the comment is not in the thread (or is not visible), so nothing re-renders.
 */
export function replaceEdited(
  data: InfiniteData<PagedResponse<Comment>>,
  updated: Comment
): InfiniteData<PagedResponse<Comment>>;
export function replaceEdited(
  data: InfiniteData<PagedResponse<Comment>> | undefined,
  updated: Comment
): InfiniteData<PagedResponse<Comment>> | undefined;
export function replaceEdited(
  data: InfiniteData<PagedResponse<Comment>> | undefined,
  updated: Comment
) {
  if (!data) return data;
  let changed = false;
  const pages = data.pages.map((page) => {
    const content = edit(page.content, updated);
    if (content === page.content) return page;
    changed = true;
    return { ...page, content };
  });
  return changed ? { ...data, pages } : data;
}
