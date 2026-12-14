import { useGetMyActivityTrend } from '@/shared/api/generated/orbita.api';
import {
  ANALYTICS_REQUEST,
  ANALYTICS_STALE_MS,
  type AnalyticsPeriod,
} from '@/shared/api/analytics/analytics.const';
import { useStore } from '@/store';

/**
 * The signed-in user's own posts and comments per UTC day (PWDRZ-209). Private to the owner:
 * nothing is requested for a guest, and the cache is cleared when the session ends.
 */
export function useMyActivityTrend(period: AnalyticsPeriod) {
  const isAuthenticated = useStore((state) => state.isAuthenticated);

  return useGetMyActivityTrend(
    { period },
    {
      query: { enabled: isAuthenticated, staleTime: ANALYTICS_STALE_MS, retry: false },
      request: ANALYTICS_REQUEST,
    }
  );
}
