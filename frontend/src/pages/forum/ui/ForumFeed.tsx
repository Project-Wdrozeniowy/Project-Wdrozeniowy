import { PostCard, PostFeedError, PostFeedSkeleton, toPostCardData } from '@/widgets/post-feed';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { ALL_TOPICS, isTopic } from '@/shared/constants/categories.const';
import { FEED_SORT_PARAM } from '@/shared/constants/feedSort.const';
import { feedSortToApi, parseFeedSort } from '@/shared/lib/feedSort';
import { useForumPosts } from '@/shared/api/forum/useForumPosts';
import { parsePublicationFilters } from '@/features/publication-drilldown';
import { getLoadPhase } from '@/shared/lib/loadPhase';
import {
  parsePageParam,
  parseTagParam,
  searchHref,
  topicToCategorySlug,
} from '@/pages/forum/lib/forumFeed';
import ActiveTagFilter from './ActiveTagFilter';
import ActiveTopicFilter from './ActiveTopicFilter';
import EmptyFeed from './EmptyFeed';
import PostPagination from './PostPagination';
import ActivePublicationFilters from './ActivePublicationFilters';

/**
 * Forum post list backed by `GET /forum/posts`.
 * The topic (`?topic=`), the tag (`?tag=`, a tag slug), the order (`?sort=`) and the page (`?page=`,
 * 1-based) live in the URL, so they are linkable, survive a reload and work with the Back button.
 * They are chosen in the filters list and the sort tabs above the feed (`ForumPage`).
 */
export default function ForumFeed() {
  const navigate = useNavigate();
  const pathname = useLocation().pathname;
  const [searchParams] = useSearchParams();

  const topicParam = searchParams.get('topic');
  const activeTopic = isTopic(topicParam) ? topicParam : ALL_TOPICS;
  const tag = parseTagParam(searchParams.get('tag'));
  const page = parsePageParam(searchParams.get('page'));
  // The order is the one picked in the tabs (`?sort=`), new by default.
  const sort = feedSortToApi(parseFeedSort(searchParams.get(FEED_SORT_PARAM)));
  const categorySlug = activeTopic === ALL_TOPICS ? undefined : topicToCategorySlug(activeTopic);

  const publication = parsePublicationFilters(searchParams);
  const filters = publication.valid ? publication.filters : {};
  const hasPublicationFilter = Object.keys(filters).length > 0;
  // An analytics category link replaces the topic.
  const categoryFiltered = filters.categoryId !== undefined || filters.uncategorized === true;
  const query = useForumPosts({ page, categorySlug, tag, sort, ...filters }, publication.valid);
  const { data, isRefetchError, isFetching, isPlaceholderData, refetch } = query;
  const phase = getLoadPhase(query);
  const failed = phase === 'failed' || phase === 'retrying';
  const loadingFirst = phase === 'loading' || !data;

  /** Another page is a history entry of its own: Back returns to the page before. */
  function pushLocation(update: (params: URLSearchParams) => void) {
    const params = new URLSearchParams(searchParams.toString());
    update(params);
    navigate(searchHref(pathname, params));
  }

  function hrefWithout(key: 'tag' | 'topic') {
    const params = new URLSearchParams(searchParams.toString());
    params.delete(key);
    params.delete('page');
    return searchHref(pathname, params);
  }

  function handlePageChange(nextPage: number) {
    pushLocation((params) => {
      if (nextPage <= 0) {
        params.delete('page');
      } else {
        params.set('page', String(nextPage + 1));
      }
    });
  }

  // The pagination has its own fixed slot below the content, so it is the same element while the
  // content changes between the posts and the loading state. That keeps keyboard focus on it.
  const loadingAnotherPage = !failed && !loadingFirst && isPlaceholderData;
  const showPagination =
    publication.valid &&
    !failed &&
    !loadingFirst &&
    (loadingAnotherPage || (data.content.length > 0 && !isPlaceholderData));

  return (
    <>
      <ActivePublicationFilters
        params={searchParams}
        posts={isPlaceholderData ? [] : (data?.content ?? [])}
      />
      {activeTopic !== ALL_TOPICS && !categoryFiltered && (
        <ActiveTopicFilter topic={activeTopic} clearHref={hrefWithout('topic')} />
      )}
      {tag && <ActiveTagFilter tag={tag} clearHref={hrefWithout('tag')} />}
      {!publication.valid ? null : failed ? (
        // A retry keeps the error on screen, so the keyboard user keeps their place.
        <PostFeedError onRetry={() => refetch()} retrying={phase === 'retrying'} />
      ) : loadingFirst ? (
        // First load or a new topic: nothing to show yet.
        <PostFeedSkeleton />
      ) : loadingAnotherPage ? (
        // Another page of the same topic is loading. The previous page's posts are not shown,
        // they would look like this page.
        <PostFeedSkeleton label={`Loading page ${page + 1}…`} />
      ) : data.content.length === 0 ? (
        <EmptyFeed
          topic={activeTopic}
          tag={tag}
          publicationFiltered={hasPublicationFilter}
          pageOutOfRange={page > 0 && data.totalPages > 0}
          onFirstPage={() => handlePageChange(0)}
        />
      ) : (
        <>
          {/* A failed refresh must not take away what the user is reading. */}
          {isRefetchError && <PostFeedError onRetry={() => refetch()} retrying={isFetching} />}
          <div className="flex flex-col gap-3">
            {data.content.map((post) => (
              <PostCard key={post.id} post={toPostCardData(post)} />
            ))}
          </div>
        </>
      )}
      {showPagination && (
        <PostPagination
          page={page}
          totalPages={data.totalPages}
          onPageChange={handlePageChange}
          busy={loadingAnotherPage}
        />
      )}
    </>
  );
}
