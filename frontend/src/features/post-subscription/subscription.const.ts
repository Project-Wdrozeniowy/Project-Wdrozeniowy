/**
 * Words of the discussion notification control (PWDRZ-230, the Figma page "Discussion watching").
 * Watch / Watching / Muted are for discussions; Follow / Following are for authors only. The state
 * is in the name, and the line under the button says what it means and what pressing does.
 */
export const WATCH_LABEL = 'Watch discussion';
export const WATCHING_LABEL = 'Watching';
export const MUTED_LABEL = 'Muted';
export const WATCH_NAME = 'Watch discussion';
export const WATCHING_NAME = 'Watching, press to mute';
export const MUTED_NAME = 'Muted, press to turn notifications on';

export const EFFECT_NOT_WATCHING =
  'Get notified about new comments and replies. Commenting, replying or upvoting also turns this on.';
export const EFFECT_WATCHING = 'You are notified about new comments and replies. Press to mute.';
export const EFFECT_MUTED =
  'No notifications from this discussion. Comments and votes will not turn them on again.';
export const EFFECT_GUEST = 'Sign in to get notified about new comments and replies.';
export const EFFECT_UNAVAILABLE = 'Notifications are not available for this discussion.';

/** Said politely after a change, in a banner (the live region exists from the first render). */
export const STATUS_ON = 'Notifications are on for this discussion.';
export const STATUS_OFF = 'Notifications are off for this discussion.';
export const STATUS_AUTOMATIC = 'You are now watching this discussion. Press Watching to mute.';

export const CHANGE_ERROR = 'Could not change notifications. Nothing changed.';
export const LOAD_ERROR = 'Could not load notification settings.';
export const SESSION_EXPIRED = 'Your session has expired. Sign in again to change notifications.';
export const RETRY_LABEL = 'Retry';
export const SIGN_IN_AGAIN_LABEL = 'Sign in again';
export const LOADING_LABEL = 'Loading notification settings';

export const GUEST_PROMPT_TITLE = 'Sign in to watch discussions';
export const GUEST_PROMPT_LINK = 'Sign in';

/** The Mute button of a row in the list of watched discussions: its name says which discussion. */
export const MUTE_LABEL = 'Mute';
export const muteName = (title: string) => `${MUTE_LABEL} notifications for ${title}`;
