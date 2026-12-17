/**
 * What an author is told before withdrawing or restoring a post (PWDRZ-215). The words follow the
 * verified backend behaviour (`PostService.update`, the PWDRZ-194 acceptance test): a withdrawn post
 * is a DRAFT, readable by its author (and admins) only, and public figures count only what is
 * public now. Fixed words only: the server's text is never shown.
 */
export const WITHDRAW_TRIGGER = 'Withdraw post';
export const RESTORE_TRIGGER = 'Restore publication';

export const WITHDRAW_TITLE = 'Withdraw this post?';
export const RESTORE_TITLE = 'Publish this post again?';

export const WITHDRAW_CONSEQUENCES = [
  'Only you can see this post. Everyone else who opens its link gets “not found”.',
  'It leaves the feed, search, tags and recommendations.',
  'Public statistics stop counting it and its comments, and so does the summary on your public profile, if you publish one.',
  'Its comments, votes and openings are kept, and your own analytics still show them. Comments and votes are closed while it is withdrawn.',
  'You can restore it at any time.',
] as const;

export const RESTORE_CONSEQUENCES = [
  'Anyone can read it again at the same link, with its comments and votes.',
  'It returns to the feed, search, tags and recommendations.',
  'Public statistics and your public profile summary count it again, by its original date.',
] as const;

export const WITHDRAW_CONFIRM = 'Withdraw';
export const RESTORE_CONFIRM = 'Publish again';
export const WITHDRAW_KEEP = 'Keep published';
export const RESTORE_KEEP = 'Keep withdrawn';
export const WITHDRAW_BUSY = 'Withdrawing…';
export const RESTORE_BUSY = 'Publishing…';
export const RETRY_LABEL = 'Try again';

export const WITHDRAW_DONE = 'Post withdrawn. Only you can see it now.';
export const RESTORE_DONE = 'Post published again. Everyone can read it.';

export const REFUSED_TEXT =
  'You can no longer change this post. It may be locked by a moderator. Nothing was changed.';
export const GONE_TEXT = 'This post no longer exists. Nothing was changed.';
export const WITHDRAW_FAILED =
  'We could not withdraw this post. Nothing was changed. Please try again.';
export const RESTORE_FAILED =
  'We could not restore this post. Nothing was changed. Please try again.';

/** Said to the owner on a withdrawn post, where the badge alone would not say what it means. */
export const WITHDRAWN_NOTICE_TITLE = 'This post is withdrawn';
export const WITHDRAWN_NOTICE_TEXT =
  'Only you can see it. It is not in the feed, search, tags or public statistics, and comments and votes are closed until you restore it.';
