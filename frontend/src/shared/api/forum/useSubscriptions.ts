import { useInfiniteQuery } from '@tanstack/react-query';
import { SUBSCRIPTIONS_PAGE_SIZE } from '@/shared/api/forum/subscriptions.const';
import { getMySubscriptionsQueryKey, mySubscriptions } from '@/shared/api/generated/orbita.api';

/**
 * The posts the signed-in user follows and may still read, a page at a time. The list is private:
 * its key carries the account, and nothing is asked until the account is known.
 */
export function useSubscriptions(userId: number | null) {
  return useInfiniteQuery({
    queryKey: [...getMySubscriptionsQueryKey(), userId],
    queryFn: ({ pageParam, signal }) =>
      mySubscriptions(
        { page: pageParam, size: SUBSCRIPTIONS_PAGE_SIZE },
        { skipErrorToast: true },
        signal
      ),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.last ? undefined : last.page + 1),
    enabled: userId !== null,
    staleTime: 0,
    retry: false,
  });
}
