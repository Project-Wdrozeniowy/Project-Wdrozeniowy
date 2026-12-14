import { useInfiniteQuery } from '@tanstack/react-query';
import { getMySubscriptionsQueryKey, mySubscriptions } from '@/shared/api/generated/orbita.api';

/**
 * The signed-in user's subscriptions, the most recent first, a page at a time (`GET
 * /users/me/subscriptions`). The list is private: its key carries the account and the page size,
 * so it is never read back for another account, and the session code also clears the cache on
 * sign-out. Nothing is asked until the account is known.
 */
export function useMySubscriptions(userId: number | null, size: number) {
  return useInfiniteQuery({
    queryKey: [...getMySubscriptionsQueryKey(), userId, size],
    queryFn: ({ pageParam, signal }) =>
      mySubscriptions(
        { page: pageParam, size },
        // The screens show their own message; the global toast would print server text.
        { skipErrorToast: true },
        signal
      ),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.last ? undefined : last.page + 1),
    enabled: userId !== null,
    // A post can stop being available at any time: read the list again when it is opened.
    staleTime: 0,
    retry: false,
  });
}
