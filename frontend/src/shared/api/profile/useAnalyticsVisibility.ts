import { useQueryClient } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import {
  getGetAnalyticsVisibilityQueryKey,
  useGetAnalyticsVisibility,
  useUpdateAnalyticsVisibility,
} from '@/shared/api/generated/orbita.api';
import type { MyProfileDto } from '@/shared/api/generated/models/myProfileDto.dto';
import { currentUserQueryKey, useCurrentUser } from '@/shared/api/profile/currentUser';
import { sessionEvents } from '@/shared/auth/sessionEvents';
import { useStore } from '@/store';

/** The saved choice about the public analytics summary: one entry, read from the server. */
export const analyticsVisibilityQueryKey = getGetAnalyticsVisibilityQueryKey();

/** Every cached public summary of one profile, whatever period it was read for. */
const publicSummaryKey = (username: string) => [`/analytics/public/profiles/${username}/summary`];

/**
 * The own public summary leaves this browser's caches. Data a visitor already copied cannot be
 * recalled; this only stops the application from showing it again.
 */
function dropPublicSummary(client: QueryClient, username: string | undefined) {
  if (username) client.removeQueries({ queryKey: publicSummaryKey(username) });
}

/**
 * The saved visibility of the signed-in user's analytics summary, read from the server every time
 * the settings open (never older than the server has). When the server says it is private, the
 * cached public summary is removed as that is observed, whichever device made the change.
 */
export function useAnalyticsVisibility() {
  const client = useQueryClient();
  const isAuthenticated = useStore((state) => state.isAuthenticated);
  const username = useCurrentUser()?.username;

  const query = useGetAnalyticsVisibility({
    query: {
      queryKey: analyticsVisibilityQueryKey,
      enabled: isAuthenticated,
      staleTime: 0,
      refetchOnWindowFocus: false,
      retry: false,
    },
    // The form shows its own fixed messages; the global toast would print server text.
    request: { skipErrorToast: true },
  });

  const enabled = query.data?.enabled;
  useEffect(() => {
    if (enabled === false) dropPublicSummary(client, username);
  }, [client, enabled, username]);

  return query;
}

/**
 * Saves the choice (`PUT`, with the CSRF token the shared transport adds). The server's answer is
 * the only thing written to the cache, and only if the same session is still current: an answer for
 * an account that has since been replaced never reaches the next account's cache.
 */
export function useSetAnalyticsVisibility() {
  const client = useQueryClient();

  return useUpdateAnalyticsVisibility<unknown, { generation: number; username?: string }>({
    request: { skipErrorToast: true },
    mutation: {
      onMutate: () => ({
        generation: sessionEvents.current(),
        username: client.getQueryData<MyProfileDto>(currentUserQueryKey)?.username,
      }),
      onSuccess: async (saved, _variables, context) => {
        const sameSession = () =>
          useStore.getState().isAuthenticated && context?.generation === sessionEvents.current();
        if (!sameSession()) return;
        // A read that started before the save would overwrite the saved choice when it lands.
        await client.cancelQueries({ queryKey: analyticsVisibilityQueryKey });
        if (!sameSession()) return;
        client.setQueryData(analyticsVisibilityQueryKey, saved);
        if (saved.enabled) {
          if (context?.username) {
            // Not awaited: the saved answer must not wait for the preview to be read again.
            void client.invalidateQueries({ queryKey: publicSummaryKey(context.username) });
          }
        } else {
          dropPublicSummary(client, context?.username);
        }
      },
    },
  });
}
