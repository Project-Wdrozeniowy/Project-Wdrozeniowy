import { useGetDataProcessingOverview } from '@/shared/api/generated/orbita.api';

/**
 * The public description of what this instance processes (`GET /privacy/data-processing`). It holds
 * no account values and follows the running configuration, so it is read again on every visit.
 */
export function useDataProcessingOverview() {
  return useGetDataProcessingOverview({
    query: { staleTime: 0, retry: false },
    // The page shows its own message; the global toast would print server text.
    request: { skipErrorToast: true },
  });
}
