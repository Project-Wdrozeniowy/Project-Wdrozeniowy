/**
 * Everything that depends on which posts are public, by the first part of its query key: a post
 * that becomes a draft (or public again) changes the feed and every list of posts, the search, the
 * tags and categories with their counts, the recommendations, all public and own analytics, the
 * public profile of its author with its counts, the signed-in user's own counts and the lists of
 * subscriptions. A key outside these is left alone.
 */
export const PUBLICATION_DEPENDENT_KEYS = [
  '/forum/posts',
  '/forum/tags',
  '/forum/categories',
  '/search',
  '/recommendations',
  '/analytics',
  '/users/',
  // The profile's own "posts of one author" list (`authorPosts.const.ts`).
  'author-posts',
] as const;
