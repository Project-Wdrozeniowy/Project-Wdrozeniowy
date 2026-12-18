import { ANALYTICS_REQUEST } from '@/shared/api/analytics/analytics.const';
import {
  getGetDiscussionNotificationStateQueryKey,
  useGetDiscussionNotificationState,
} from '@/shared/api/generated/orbita.api';
import { useCurrentUser } from '@/shared/api/profile/currentUser';
import { useStore } from '@/store';

/**
 * What the signed-in user's notifications for one discussion are: `NOT_WATCHING`, `WATCHING` or
 * `MUTED` (`GET /forum/posts/{slug}/subscription`). It needs a session, so nothing is asked for a
 * guest or while the session is being restored. The server's answer is never kept as fresh, and the
 * entry belongs to the viewer, so another account reads its own. A 404 (gone, or hidden) is not
 * asked again. The screen words its own failures.
 */
export function useDiscussionState(slug: string) {
  const isAuthenticated = useStore((state) => state.isAuthenticated);
  const isInitialized = useStore((state) => state.isInitialized);
  const viewer = useCurrentUser()?.username ?? null;

  return useGetDiscussionNotificationState(slug, {
    query: {
      queryKey: [...getGetDiscussionNotificationStateQueryKey(slug), { viewer }],
      enabled: slug !== '' && isAuthenticated && isInitialized,
      staleTime: 0,
      gcTime: 0,
      retry: false,
    },
    request: ANALYTICS_REQUEST,
  });
}
