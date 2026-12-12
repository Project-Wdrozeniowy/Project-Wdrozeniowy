/** The fragment that names one comment on its post page: `/forum/{slug}#comment-{id}`. */
const PREFIX = 'comment-';
const HASH_PATTERN = new RegExp(`^#${PREFIX}([1-9]\\d*)$`);

export function commentAnchorId(commentId: number): string {
  return `${PREFIX}${commentId}`;
}

export function commentHref(postSlug: string, commentId: number): string {
  return `/forum/${encodeURIComponent(postSlug)}#${commentAnchorId(commentId)}`;
}

/** The comment a URL fragment names, or `null` for any other fragment. */
export function parseCommentHash(hash: string): number | null {
  const match = HASH_PATTERN.exec(hash);
  return match ? Number(match[1]) : null;
}
