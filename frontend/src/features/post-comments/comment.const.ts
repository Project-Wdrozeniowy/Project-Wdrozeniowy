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
