/** The public page of an author, by username: one encoded path segment. */
export function authorHref(username: string): string {
  return `/users/${encodeURIComponent(username)}`;
}
