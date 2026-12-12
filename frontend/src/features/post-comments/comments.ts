import { MAX_COMMENT_DEPTH } from '@/features/post-comments/comment.const';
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

export function canReplyToComment(comment: Comment, user: UserProfile | null): boolean {
  return user !== null && !isCommentDeleted(comment) && comment.depth < MAX_COMMENT_DEPTH;
}

/** Whether the comment is among these or their replies. */
export function containsComment(comments: ReadonlyArray<Comment>, id: number): boolean {
  return comments.some((comment) => comment.id === id || containsComment(comment.replies, id));
}
