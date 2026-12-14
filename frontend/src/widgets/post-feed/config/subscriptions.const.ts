/** Words of the list of the posts the user is subscribed to. Server texts are never shown. */
export const SUBSCRIPTIONS_LOADING_LABEL = 'Loading your subscriptions';
export const SUBSCRIPTIONS_ERROR_TEXT = 'We could not load your subscriptions. Please try again.';
export const SUBSCRIPTIONS_REFRESH_ERROR_TEXT =
  'We could not refresh your subscriptions. What you see may be out of date.';
export const SUBSCRIPTIONS_EMPTY_TEXT = 'You are not subscribed to any discussion yet.';
export const SUBSCRIPTIONS_EMPTY_LINK = { to: '/forum', label: 'Browse discussions' } as const;

/** "1 subscription", "12 subscriptions". */
export function subscriptionsCountLabel(count: number): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? 'subscription' : 'subscriptions'}`;
}
