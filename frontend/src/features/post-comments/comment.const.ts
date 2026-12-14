/** Matches the backend `@Size(max = 10_000)` on comment content. */
export const COMMENT_MAX_LENGTH = 10_000;

/** Deepest allowed nesting (the root comment is depth 0); matches the database constraint. */
export const MAX_COMMENT_DEPTH = 5;

/** What the search for a linked comment says in each of its states. */
export const COMMENT_TARGET_TEXT = {
  none: '',
  searching: 'Looking for your comment…',
  found: '',
  missing: 'We could not find that comment. It may have been deleted.',
  failed: '',
} as const;
export const COMMENT_TARGET_FAILED_TEXT = 'We could not load the comment you opened.';

/** Editing an own comment (PWDRZ-193). Server texts are shown only for a rejected text (a 400). */
export const COMMENT_EDIT_ERROR = 'We could not save your change. Please try again.';
export const COMMENT_EDIT_FORBIDDEN = 'This comment can no longer be edited.';
export { COMMENT_EDIT_GONE } from '@/shared/api/forum/commentQuery.const';
/** Said for a 401 on a save: the text stays, and the user is told why instead of nothing. */
export const COMMENT_EDIT_SIGNED_OUT = 'Your session has ended. Sign in again to save your change.';
/** How many characters of the comment name its editor. */
export const EDITOR_NAME_PREVIEW = 40;
