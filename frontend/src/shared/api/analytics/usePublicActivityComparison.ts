import { useGetPublicActivityComparison } from '@/shared/api/generated/orbita.api';
import {
  ANALYTICS_REQUEST,
  ANALYTICS_STALE_MS,
  type AnalyticsPeriod,
  type AnalyticsScope,
} from '@/shared/api/analytics/analytics.const';

/**
 * Posts, comments and openings of the window against the window before it, of all posts or, with
 * `scope`, of one category or of the posts without one. Public: guests may read it. `enabled` false
 * holds the question back (the selection is not settled yet).
 */
export function usePublicActivityComparison(
  period: AnalyticsPeriod,
  scope: AnalyticsScope = {},
  enabled = true
) {
  return useGetPublicActivityComparison(
    { period, ...scope },
    { query: { enabled, staleTime: ANALYTICS_STALE_MS, retry: false }, request: ANALYTICS_REQUEST }
  );
}

export type PublicActivityComparisonQuery = ReturnType<typeof usePublicActivityComparison>;
