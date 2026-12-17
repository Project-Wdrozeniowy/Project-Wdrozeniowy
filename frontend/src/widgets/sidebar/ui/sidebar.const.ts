/** What the signed-in user can open from the sidebar card. Every one is a page the app has. */
export const NAV_LINKS = [
  { href: '/profile', label: 'Profile' },
  { href: '/notifications', label: 'Notifications' },
  { href: '/settings', label: 'Settings' },
] as const;

/** The sidebar reads the last seven days of public activity. */
export const SIDEBAR_PERIOD = '7d' as const;
export const SIDEBAR_PERIOD_LABEL = 'Last 7 days';
export const COMMUNITY_ACTIVITY_TITLE = 'Community activity';
export const TRENDING_TOPICS_TITLE = 'Trending Topics';
export const NO_TOPICS_TEXT = 'No public posts in the last 7 days yet.';
/** The most topics listed. */
export const TRENDING_TOPICS_LIMIT = 5;

/**
 * The guest's invitation (PWDRZ-236). It names only what a member can do today, each of which
 * sends a guest to sign in: publish a post, comment, vote and subscribe to a discussion. Saving
 * posts is not available (the member's Save says "Not available yet") and the feed is not
 * personalized (the sign-up page says so), so neither is promised. Add an action here only when it
 * works for a member.
 */
export const GUEST_CARD_TITLE = 'Join the community';
export const GUEST_CARD_TEXT =
  'Sign in to publish posts, comment, vote and subscribe to discussions.';
