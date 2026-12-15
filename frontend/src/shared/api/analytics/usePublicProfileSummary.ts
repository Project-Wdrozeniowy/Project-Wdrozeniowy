import {
  getGetPublicProfileAnalyticsQueryKey,
  useGetPublicProfileAnalytics,
} from '@/shared/api/generated/orbita.api';
import { ANALYTICS_REQUEST } from '@/shared/api/analytics/analytics.const';
import type { AnalyticsPeriod } from '@/shared/api/analytics/analytics.const';
import { useCurrentUser } from '@/shared/api/profile/currentUser';

/**
 * What a visitor gets for one profile's published summary. The server answers a private profile
 * with the same `404` as a missing one, so a visitor can only ask. Never cached as fresh: the answer
 * must follow the owner's choice at once, and nothing is kept once nobody shows it.
 *
 * The entry belongs to the profile, the period AND the viewer: when the session changes (sign-in,
 * sign-out, another account) the new viewer reads its own answer, never the last one's. While
 * another period of the same profile for the same viewer loads, the figures on screen stay (so the
 * period control does not disappear under the keyboard); the figures of another profile never do.
 * The key starts with the generated one, so removing or invalidating a profile's summaries by that
 * prefix reaches every period and viewer.
 */
export function usePublicProfileSummary(username: string, period: AnalyticsPeriod, enabled = true) {
  const viewer = useCurrentUser()?.username ?? null;
  const generated = getGetPublicProfileAnalyticsQueryKey(username, { period });
  const queryKey = [...generated, { viewer }];

  return useGetPublicProfileAnalytics(
    username,
    { period },
    {
      query: {
        queryKey,
        enabled,
        staleTime: 0,
        gcTime: 0,
        retry: false,
        placeholderData: (previous, previousQuery) => {
          const before = previousQuery?.queryKey as readonly unknown[] | undefined;
          const sameProfile = before?.[0] === generated[0];
          const sameViewer =
            (before?.[2] as { viewer: string | null } | undefined)?.viewer === viewer;
          return sameProfile && sameViewer ? previous : undefined;
        },
      },
      request: ANALYTICS_REQUEST,
    }
  );
}
