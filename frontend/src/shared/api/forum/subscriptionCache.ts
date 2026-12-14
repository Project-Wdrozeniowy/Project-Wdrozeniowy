import type { InfiniteData } from '@tanstack/react-query';
import type { PagedResponse } from '@/shared/api/client/pagination.dto';
import type { PostSummaryDto as PostSummary } from '@/shared/api/generated/models/postSummaryDto.dto';

/**
 * A list of subscriptions, loaded page by page, without one post. Every page's total goes down by
 * the one post that was removed, so the count of the list stays true. The same object comes back
 * when the post is not in the list.
 */
export function removeSubscribed(
  data: InfiniteData<PagedResponse<PostSummary>>,
  slug: string
): InfiniteData<PagedResponse<PostSummary>>;
export function removeSubscribed(
  data: InfiniteData<PagedResponse<PostSummary>> | undefined,
  slug: string
): InfiniteData<PagedResponse<PostSummary>> | undefined;
export function removeSubscribed(
  data: InfiniteData<PagedResponse<PostSummary>> | undefined,
  slug: string
) {
  if (!data) return data;
  const removed = data.pages.reduce(
    (count, page) => count + page.content.filter((post) => post.slug === slug).length,
    0
  );
  if (removed === 0) return data;
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      content: page.content.filter((post) => post.slug !== slug),
      totalElements: Math.max(0, page.totalElements - removed),
    })),
  };
}
