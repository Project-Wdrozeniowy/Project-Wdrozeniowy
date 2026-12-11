import { useGetPublicProfileAnalytics } from '@/shared/api/generated/orbita.api';
import { ANALYTICS_REQUEST } from '@/shared/api/analytics/analytics.const';
import type { AnalyticsPeriod } from '@/shared/api/analytics/analytics.const';

/**
 * What a visitor gets for one profile's published summary. It is read only while publication is
 * on (`enabled`): the server answers a private profile with the same `404` as a missing one, and
 * nothing is kept once the owner opts out (see `useAnalyticsVisibility`). Never cached as fresh:
 * the answer must follow the owner's choice at once.
 */
export function usePublicProfileSummary(
  username: string,
  period: AnalyticsPeriod,
  enabled: boolean
) {
  return useGetPublicProfileAnalytics(
    username,
    { period },
    { query: { enabled, staleTime: 0, gcTime: 0, retry: false }, request: ANALYTICS_REQUEST }
  );
}
