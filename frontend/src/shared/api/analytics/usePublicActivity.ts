import { useGetPublicActivity } from '@/shared/api/generated/orbita.api';
import {
  ANALYTICS_REQUEST,
  ANALYTICS_STALE_MS,
  type AnalyticsPeriod,
  type AnalyticsScope,
} from '@/shared/api/analytics/analytics.const';

/**
 * Public posts, comments and openings per UTC day, of all posts or, with `scope`, of one category
 * or of the posts without one. Each selection is its own answer. `enabled` false holds the question
 * back (the selection is not settled yet): nothing is asked and the answer is pending.
 */
export function usePublicActivity(
  period: AnalyticsPeriod,
  scope: AnalyticsScope = {},
  enabled = true
) {
  return useGetPublicActivity(
    { period, ...scope },
    { query: { enabled, staleTime: ANALYTICS_STALE_MS, retry: false }, request: ANALYTICS_REQUEST }
  );
}
