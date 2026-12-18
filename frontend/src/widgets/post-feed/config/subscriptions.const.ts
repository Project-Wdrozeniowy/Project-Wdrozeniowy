/**
 * Words of the list of the discussions the user watches (PWDRZ-230, Figma "Discussion watching").
 * Watch / Watching / Muted are for discussions; Follow is for authors. Server texts are never shown.
 */
export const SUBSCRIPTIONS_LOADING_LABEL = 'Loading the discussions you’re watching';
export const SUBSCRIPTIONS_ERROR_TEXT =
  'We could not load the discussions you’re watching. Please try again.';
export const SUBSCRIPTIONS_REFRESH_ERROR_TEXT =
  'We could not refresh the discussions you’re watching. What you see may be out of date.';
export const SUBSCRIPTIONS_EMPTY_TEXT =
  'You are not watching any discussions yet. Comment, reply or upvote to start watching.';

/** Said after a mute, with a way back. The row has already left the list. */
export const mutedBanner = (title: string) => `Muted ${title}.`;
export const UNDO_LABEL = 'Undo';

/** What a mute does, where the user decides to mute. */
export const MUTE_NOTE_TITLE = 'What happens when you mute?';
export const MUTE_NOTE_TEXT =
  'A muted discussion is not in the Watching list. Earlier notifications stay in the notification history.';
export const MUTE_NOTE_LINK = { to: '/notifications', label: 'Open notification history' } as const;

/** "1 comment", "8 comments". */
export function watchedCommentsLabel(count: number): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? 'comment' : 'comments'}`;
}
