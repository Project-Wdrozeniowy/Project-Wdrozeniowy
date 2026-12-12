import { useInfiniteQuery } from '@tanstack/react-query';
import { OWN_COMMENTS_PAGE_SIZE } from '@/shared/api/forum/ownComments.const';
import { getListMyCommentsQueryKey, listMyComments } from '@/shared/api/generated/orbita.api';

/**
 * The signed-in user's own visible comments, newest first, a page at a time (`GET
 * /users/me/comments`). The list is private: its key carries the account, so it is never read back
 * for another one, and the session code also clears the cache on sign-out. Nothing is asked until
 * the account is known.
 */
export function useOwnComments(userId: number | null) {
  return useInfiniteQuery({
    queryKey: [...getListMyCommentsQueryKey(), userId],
    queryFn: ({ pageParam, signal }) =>
      listMyComments(
        { page: pageParam, size: OWN_COMMENTS_PAGE_SIZE },
        // The profile shows its own message; the global toast would print server text.
        { skipErrorToast: true },
        signal
      ),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.last ? undefined : last.page + 1),
    enabled: userId !== null,
    // A destination can stop being available at any time: read it again when the tab is opened.
    staleTime: 0,
    retry: false,
  });
}
