import { useListCategories } from '@/shared/api/generated/orbita.api';
import { ANALYTICS_REQUEST, ANALYTICS_STALE_MS } from '@/shared/api/analytics/analytics.const';

/**
 * The categories the dashboard's selector offers (`GET /forum/categories`, public). A failure is
 * the selector's own message, so there is no retry and no toast.
 */
export function useDashboardCategories() {
  return useListCategories({
    query: { staleTime: ANALYTICS_STALE_MS, retry: false },
    request: ANALYTICS_REQUEST,
  });
}
