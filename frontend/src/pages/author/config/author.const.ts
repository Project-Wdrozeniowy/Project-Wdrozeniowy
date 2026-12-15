/** The public page of an author (PWDRZ-189). Server texts are never shown. */
export const AUTHOR_LOADING_LABEL = 'Loading this profile';
export const AUTHOR_LOAD_ERROR_TEXT = 'We could not load this profile. Please try again.';

/**
 * One message for a user that does not exist and for an account that is banned or deactivated, so
 * the page never says which it is.
 */
export const AUTHOR_UNAVAILABLE_TITLE = 'This profile is not available';
export const AUTHOR_UNAVAILABLE_TEXT = 'The user does not exist, or the profile cannot be shown.';
export const AUTHOR_UNAVAILABLE_LINK = { to: '/forum', label: 'Back to the forum' } as const;

/** Said on the page of the signed-in user's own username. */
export const OWN_VIEW_NOTE = 'This is how others see your profile.';
export const OWN_PROFILE_LINK = { to: '/profile', label: 'Open your profile' } as const;

export const authorPostsLabel = (name: string) => `Posts by ${name}`;
export const authorPostsEmptyText = (name: string) => `${name} has not published a post yet.`;
export const authorPostsErrorText = (name: string) =>
  `We could not load the posts of ${name}. Please try again.`;
export const authorPostsRefreshErrorText = (name: string) =>
  `We could not refresh the posts of ${name}. What you see may be out of date.`;
export const AUTHOR_POSTS_LOADING_LABEL = 'Loading the posts of this author';

/**
 * The owner's published activity summary on the public page (PWDRZ-212). Fixed words only: the
 * server's text is never shown. The API answers a private, a missing and an inactive profile with
 * the same 404, so one neutral message covers all three and never says which one it is.
 */
export const SUMMARY_TITLE = 'Activity summary';
export const SUMMARY_BADGE = 'Public';
export const SUMMARY_PERIOD_LEGEND = 'Period';
export const SUMMARY_PERIOD_CHOICES = [
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
] as const;
export const SUMMARY_FIGURE_LABELS = { posts: 'Posts', comments: 'Comments' } as const;
export const SUMMARY_NOTE = 'Public posts and visible comments made in this period.';
/** Counts follow what is public now (the contract's retrospective, current-visibility semantics). */
export const SUMMARY_VISIBILITY_NOTE =
  'Counts include only posts and comments that are public now, so they can change later.';
export const SUMMARY_EMPTY_TEXT = 'No public posts or comments in this period.';
export const SUMMARY_UNAVAILABLE_TEXT = 'Activity summary is not available for this profile.';
export const SUMMARY_LOADING_LABEL = 'Loading the activity summary';
export const SUMMARY_ERROR_TITLE = 'We could not load the activity summary';
export const SUMMARY_ERROR_TEXT = 'The request failed. Try loading the summary again.';
export const SUMMARY_REFRESH_ERROR_TEXT =
  'We could not refresh the summary. What you see may be out of date.';
/** Said to the owner on their own page, where the neutral message alone would leave them stuck. */
export const SUMMARY_OWN_LINK = {
  to: '/settings/privacy',
  label: 'Choose who can see your summary in Settings',
} as const;
