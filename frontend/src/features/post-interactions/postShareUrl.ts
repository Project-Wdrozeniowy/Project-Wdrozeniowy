import { postHref } from '@/shared/lib/searchUrl';

/**
 * The address to hand to someone else: this deployment's origin and the post's own path. It is
 * built from the slug, never from the current address, so no query, fragment or filter travels
 * with it.
 */
export function postShareUrl(slug: string): string {
  return new URL(postHref(slug), window.location.origin).href;
}
