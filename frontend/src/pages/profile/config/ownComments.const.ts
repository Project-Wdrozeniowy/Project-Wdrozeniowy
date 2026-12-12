export const OWN_COMMENTS_TITLE = 'Comments';
export const OWN_COMMENTS_LOADING_LABEL = 'Loading your comments';
export const OWN_COMMENTS_ERROR_TEXT = 'We could not load your comments. Please try again.';
export const OWN_COMMENTS_REFRESH_ERROR_TEXT =
  'We could not refresh your comments. What you see may be out of date.';
export const OWN_COMMENTS_EMPTY_TEXT = 'You have not written a comment yet.';
export const OWN_COMMENTS_EMPTY_LINK = { label: 'Browse discussions', to: '/forum' } as const;
export const OWN_COMMENTS_DESTINATION_PREFIX = 'On';

/** Why a comment cannot be opened, by the API's `unavailableReason`. Nothing of the post is shown. */
export const OWN_COMMENT_UNAVAILABLE_TEXT = {
  POST_UNAVAILABLE: 'The post is no longer available.',
  THREAD_UNAVAILABLE: 'This thread was hidden by a moderator.',
} as const;
export const OWN_COMMENT_UNAVAILABLE_FALLBACK = 'This discussion is not available.';

export function ownCommentsCountLabel(total: number): string {
  return `${total.toLocaleString('en-US')} ${total === 1 ? 'comment' : 'comments'}`;
}
