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
