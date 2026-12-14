import {
  COMMENT_EDIT_ERROR,
  COMMENT_EDIT_FORBIDDEN,
  COMMENT_EDIT_GONE,
  COMMENT_EDIT_SIGNED_OUT,
  EDITOR_NAME_PREVIEW,
  MAX_COMMENT_DEPTH,
} from '@/features/post-comments/comment.const';
import { apiErrorMessage, apiErrorStatus } from '@/shared/api/client/apiError';
import type { Comment } from '@/shared/api/forum/comment.dto';
import type { UserProfileDto as UserProfile } from '@/shared/api/generated/models/userProfileDto.dto';

const STAFF_ROLES: ReadonlyArray<UserProfile['role']> = ['ADMIN', 'MODERATOR'];

/** Deleted comments are returned as placeholders without content or author. */
export function isCommentDeleted(comment: Comment): boolean {
  return comment.status === 'DELETED';
}

/** The author, moderators and admins may delete a comment. */
export function canDeleteComment(comment: Comment, user: UserProfile | null): boolean {
  if (!user || isCommentDeleted(comment)) return false;
  return comment.author?.id === user.id || STAFF_ROLES.includes(user.role);
}

/**
 * Only the author may edit, and only a visible comment on a post that is open. The server would
 * also let staff edit another's comment and refuses everyone but staff on a locked post; the page
 * offers neither: a moderator edits nothing here, and a locked post has no Edit.
 */
export function canEditComment(
  comment: Comment,
  user: UserProfile | null,
  postLocked: boolean
): boolean {
  if (!user || postLocked) return false;
  return comment.status === 'VISIBLE' && comment.author?.id === user.id;
}

/**
 * What to tell the user about a failed edit. A 401 is told too: the API client may send the user to
 * sign in, but when it does not (an expiry that is not confirmed) a silent form would be worse. A 400 shows what the server says about the text, which is
 * useful and safe; a failure of the server or the network gets a fixed message, never its text.
 */
export function editErrorMessage(error: unknown): string {
  const status = apiErrorStatus(error);
  if (status === 401) return COMMENT_EDIT_SIGNED_OUT;
  if (status === 403) return COMMENT_EDIT_FORBIDDEN;
  if (status === 404) return COMMENT_EDIT_GONE;
  if (status === 400) return apiErrorMessage(error, COMMENT_EDIT_ERROR);
  return COMMENT_EDIT_ERROR;
}

/**
 * The name of the editor of a comment: its first words, so two open editors are told apart by a
 * screen reader. A long comment is shortened.
 */
export function editorLabel(content: string | null): string {
  const text = (content ?? '').replace(/\s+/g, ' ').trim();
  const preview =
    text.length > EDITOR_NAME_PREVIEW ? `${text.slice(0, EDITOR_NAME_PREVIEW).trimEnd()}…` : text;
  return `Edit your comment: “${preview}”`;
}

export function canReplyToComment(comment: Comment, user: UserProfile | null): boolean {
  return user !== null && !isCommentDeleted(comment) && comment.depth < MAX_COMMENT_DEPTH;
}

/** Whether the comment is among these or their replies. */
export function containsComment(comments: ReadonlyArray<Comment>, id: number): boolean {
  return comments.some((comment) => comment.id === id || containsComment(comment.replies, id));
}
