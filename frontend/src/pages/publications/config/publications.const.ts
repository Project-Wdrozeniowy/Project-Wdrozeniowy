import { GetMyPostsSort } from '@/shared/api/generated/models/getMyPostsSort.dto';
import type { OwnPostMetricsDtoStatus } from '@/shared/api/generated/models/ownPostMetricsDtoStatus.dto';
import type { AnalyticsPeriod } from '@/shared/api/analytics/analytics.const';

export const PUBLICATIONS_PAGE_SIZE = 20;

export const PUBLICATIONS_PARAM = { period: 'period', sort: 'sort', page: 'page' } as const;

/** The orders offered, as the chips of the design; each is a server order, largest or newest first. */
export const SORT_OPTIONS = [
  { id: GetMyPostsSort.openings, label: 'Openings' },
  { id: GetMyPostsSort.comments, label: 'Comments' },
  { id: GetMyPostsSort.voteScore, label: 'Score now' },
  { id: GetMyPostsSort.createdAt, label: 'Newest' },
] as const;
export const DEFAULT_SORT: GetMyPostsSort = GetMyPostsSort.openings;

/** The word under the number of a row. "Newest" is an order, not a number: it shows openings. */
export const SORT_UNITS: Record<GetMyPostsSort, string> = {
  openings: 'openings',
  comments: 'comments',
  voteScore: 'score',
  createdAt: 'openings',
};

export const STATUS_LABELS: Record<OwnPostMetricsDtoStatus, string> = {
  PUBLISHED: 'Published',
  LOCKED: 'Locked',
  DRAFT: 'Draft',
  DELETED: 'Deleted',
};

export const PERIOD_CHOICES: { id: AnalyticsPeriod; label: string }[] = [
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
];
export const PERIOD_DAYS: Record<AnalyticsPeriod, string> = { '7d': '7 days', '30d': '30 days' };

export const PAGE_TITLE = 'Compare my posts';
export const PERIOD_LEGEND = 'Time window';
export const SORT_LABEL = 'Sort posts by';
export const LIST_LABEL = 'Your posts';
export const LOADING_LABEL = 'Loading your posts';
export const UPDATING_TEXT = 'Updating…';
export const EMPTY_TEXT = 'You have no posts yet';
export const POSTS_ERROR_TEXT = 'Posts could not be loaded';
export const REFRESH_ERROR_TEXT = 'Could not refresh. Showing earlier values.';
export const NOT_COLLECTED_TEXT = 'Not collected';
export const NOT_COLLECTED_NOTICE = 'Openings were not collected in this period.';
export const INSIGHTS_LINK_TEXT = 'View insights';

export const PLATFORM_LABEL = 'Whole platform';
export const PLATFORM_INTRO = 'All of Orbita in these days:';
export const PLATFORM_LINK_TEXT = 'Platform analytics';
export const PLATFORM_ERROR_TEXT = 'Platform totals could not be loaded.';
export const PLATFORM_REFRESH_ERROR_TEXT = 'Could not refresh platform totals.';

export const PAGINATION_LABEL = 'Pages of your posts';

export const FOCUS_CLASS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500';
