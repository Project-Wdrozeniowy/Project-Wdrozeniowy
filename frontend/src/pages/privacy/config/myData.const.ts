export const DATA_PAGE_INTRO =
  'What Orbita keeps, why, who can see it and what you can change. This describes the closed demo; it is not a privacy policy. A full export of your data and account deletion are not available yet.';
export const DATA_GUEST_TEXT = 'to see your own details and choices here.';
export const DATA_GUEST_LINK = { label: 'Sign in', to: '/login' } as const;
export const DATA_SESSION_LOADING_LABEL = 'Loading your details';
export const STALE_TEXT = 'We could not refresh this. What you see may be out of date.';

export const ACCOUNT_TITLE = 'Your account details';
export const ACCOUNT_LOADING_LABEL = 'Loading your account details';
export const ACCOUNT_ERROR_TEXT = 'We could not load your account details. Please try again.';
export const ACCOUNT_LABELS = {
  username: 'Username',
  displayName: 'Display name',
  bio: 'Bio',
  avatarUrl: 'Avatar link',
  email: 'Email (only you see it)',
  role: 'Role',
  status: 'Account status',
  createdAt: 'Member since',
} as const;
export const VALUE_NOT_SET = 'Not set';
export const PUBLIC_PROFILE_LINK_LABEL = 'View your public profile';
export const ACCOUNT_LINKS = [
  { label: 'Edit profile', to: '/settings/profile' },
  { label: 'Edit email and password', to: '/settings/account' },
] as const;

export const ACTIVITY_TITLE = 'Your activity';
export const ACTIVITY_LOADING_LABEL = 'Loading your activity';
export const ACTIVITY_ERROR_TEXT = 'We could not load your activity. Please try again.';
export const ACTIVITY_LABELS = {
  totalPosts: 'Posts',
  totalComments: 'Comments',
  totalUpvotesReceived: 'Upvotes received',
  totalDownvotesReceived: 'Downvotes received',
  totalVotesCast: 'Votes cast',
} as const;
export const ACTIVITY_LAST_LABEL = 'Last activity';
/** No date with totals that are not zero would be contradicted by "none". */
export const ACTIVITY_LAST_NONE = 'No activity yet';
export const ACTIVITY_LAST_UNKNOWN = 'Unknown';
export const ACTIVITY_LINKS = [
  { label: 'Your posts', to: '/profile' },
  { label: 'Your comments', to: '/profile?tab=comments' },
  { label: 'Activity by day', to: '/profile?tab=activity' },
  { label: 'Response to your posts', to: '/profile/publications' },
] as const;

export const SUBSCRIPTIONS_TITLE = 'Discussions you’re watching';
/** How a discussion gets here and what a mute does (PWDRZ-230); the list itself is on its own page. */
export const SUBSCRIPTIONS_NOTE =
  'You start watching a discussion when you comment, reply or upvote in it. A muted discussion is not listed here; earlier notifications stay in your notification history.';
export const SUBSCRIPTIONS_LOADING_LABEL = 'Loading the discussions you’re watching';
export const SUBSCRIPTIONS_ERROR_TEXT =
  'We could not load the discussions you’re watching. Please try again.';
export const SUBSCRIPTIONS_EMPTY_TEXT = 'You are not watching any discussions yet.';
export const SUBSCRIPTIONS_LINK = {
  label: 'Manage watched discussions',
  to: '/subscriptions',
} as const;

export const CHOICES_TITLE = 'Your choices';
export const CHOICES_LOADING_LABEL = 'Loading your choices';
export const VISIBILITY_LABEL = 'Public analytics summary';
export const VISIBILITY_VALUES = { public: 'Public', private: 'Private' } as const;
export const VISIBILITY_ERROR_TEXT = 'We could not load your visibility choice. Please try again.';
export const VISIBILITY_LINK = { label: 'Change visibility', to: '/settings/privacy' } as const;
export const STORAGE_CHOICE_LABELS = {
  theme: 'Remember theme in this browser',
  recentSearches: 'Keep recent searches in this browser',
} as const;
export const STORAGE_CHOICE_VALUES = { allowed: 'Allowed', refused: 'Not allowed' } as const;
export const STORAGE_CHANGE_LABEL = 'Change storage choices';
export const STORAGE_CHANGE_ID = 'my-data-storage-settings';

export const PROCESSING_TITLE = 'How your data is processed';
export const PROCESSING_HINT = 'Open a topic to read it.';
export const PROCESSING_ERROR_TEXT =
  'We could not load the description of the processing. Please try again.';
export const PROCESSING_LOADING_LABEL = 'Loading the processing description';
/** A newer server than this page: asking again changes nothing, a reload brings the new page. */
export const PROCESSING_VERSION_TEXT =
  'This page is out of date. Reload the page to read the current description.';
/** The response contract this page can read (`schemaVersion`). */
export const PROCESSING_SCHEMA_VERSION = 1;
/** Titles by the category's stable id; an id that is not here is shown as it is. */
export const CATEGORY_TITLES: Readonly<Record<string, string>> = {
  account: 'Your account',
  content: 'Posts and comments',
  interactions: 'Votes, subscriptions and notifications',
  'post-openings': 'Post openings',
  'analytics-visibility': 'Public analytics summary',
  'browser-storage': 'Browser storage',
  'http-operations': 'Technical request data',
  'tag-suggestions': 'Tag suggestions',
};
export const CATEGORY_TERMS = {
  fields: 'What is used',
  audiences: 'Who can see it',
  retentionStages: 'How long it is kept',
  ownerControls: 'What you can do',
  unavailable: 'Not collected or not available',
} as const;
export const STORAGE_NEEDED_TITLE = 'Always kept, needed for the site to work';
export const STORAGE_OPTIONAL_TITLE = 'Kept only if you allow it';
export const OPENING_POSTS_CATEGORY = 'post-openings';
export const BROWSER_STORAGE_CATEGORY = 'browser-storage';

export function openingRetentionText(threshold: string, scheduledCleanup: boolean): string {
  const cleanup = scheduledCleanup
    ? 'Scheduled cleanup is on.'
    : 'Scheduled cleanup is off, so they are not cleared automatically.';
  return `On this server, identifying details of an opening can be cleared once it is older than ${threshold}. ${cleanup}`;
}
