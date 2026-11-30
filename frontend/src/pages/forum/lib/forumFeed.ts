import { clearPublicationFilters, parsePublicationFilters } from '@/features/publication-drilldown';
import { ALL_TOPICS, CATEGORIES, isTopic } from '@/shared/constants/categories.const';
import {
  DEFAULT_FEED_SORT,
  FEED_SORT_PARAM,
  type OpenFeedSortId,
} from '@/shared/constants/feedSort.const';

/**
 * URL pages are 1-based (`?page=2`), the API's are 0-based.
 * Anything that is not a positive integer of at most 6 digits means the first page
 * (a huge number would only make the API reject the request).
 */
export function parsePageParam(value: string | null): number {
  if (value === null || !/^\d{1,6}$/.test(value)) return 0;
  const page = Number.parseInt(value, 10);
  return page >= 1 ? page - 1 : 0;
}

/**
 * The feed filters by the topic label from the URL (`?topic=AI+%2F+Tech`, which the sidebar links to).
 * The API filters by category slug. The slug of a known topic is the `key` of the known categories.
 * Only these topics can be filtered by: a category created through the API is not a known topic, so
 * the feed cannot be filtered by it. Reading `GET /forum/categories` would change that; it is not
 * done yet.
 */
export function topicToCategorySlug(topic: string): string | undefined {
  return CATEGORIES.find((category) => category.label === topic)?.key;
}

/**
 * The tag of the URL (`?tag=spring-boot`). Blank means no tag filter. Whatever else is there is
 * passed on as it is: an unknown tag is answered by the API with an empty page, which the feed shows
 * as "no posts with this tag". It is never cut or ignored, as that would change which tag is shown.
 */
export function parseTagParam(value: string | null): string | undefined {
  const tag = value?.trim();
  return tag ? tag : undefined;
}

/** `pathname` with the parameters, or without a `?` when there are none. */
export function searchHref(pathname: string, params: URLSearchParams): string {
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/**
 * The address of a sort tab: the same feed in another order. The order New is the default, so it
 * is not written; every other filter stays, and the page goes (another order has other pages).
 */
export function sortTabHref(
  pathname: string,
  params: URLSearchParams,
  sort: OpenFeedSortId
): string {
  const next = new URLSearchParams(params.toString());
  next.delete('page');
  if (sort === DEFAULT_FEED_SORT) {
    next.delete(FEED_SORT_PARAM);
  } else {
    next.set(FEED_SORT_PARAM, sort);
  }
  return searchHref(pathname, next);
}

/**
 * The parameters after choosing a topic. It replaces the topic and the analytics category (they
 * are one choice), drops the page (another topic has other pages) and keeps the rest: the order,
 * the tag and the analytics dates.
 */
export function withTopic(params: URLSearchParams, label: string): URLSearchParams {
  const next = new URLSearchParams(params.toString());
  for (const key of ['categoryId', 'categoryName', 'uncategorized', 'topic', 'page']) {
    next.delete(key);
  }
  if (label !== ALL_TOPICS) next.set('topic', label);
  return next;
}

/** The parameters without any filter (topic, tag, analytics dates and category); the order stays. */
export function withoutFilters(params: URLSearchParams): URLSearchParams {
  // The analytics filters go together with the topic (they are one choice) and the page.
  const next = clearPublicationFilters(params, 'all');
  next.delete('tag');
  return next;
}

/**
 * How many filters the address applies: the topic, the tag, the analytics dates, the analytics
 * category (a link that cannot be read counts as one, the page says so). The order and the page are
 * not filters.
 */
export function countActiveFilters(params: URLSearchParams): number {
  let count = 0;
  const topic = params.get('topic');
  if (isTopic(topic)) count += 1;
  if (parseTagParam(params.get('tag'))) count += 1;
  const publication = parsePublicationFilters(params);
  if (!publication.valid) return count + 1;
  const { filters } = publication;
  if (filters.createdFrom || filters.createdTo) count += 1;
  if (filters.categoryId !== undefined || filters.uncategorized) count += 1;
  return count;
}
