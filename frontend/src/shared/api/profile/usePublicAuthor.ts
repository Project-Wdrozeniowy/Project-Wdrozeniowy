import { usePublicProfile } from '@/shared/api/generated/orbita.api';

/**
 * The public profile of one user (`GET /users/{username}`): readable without a session, and
 * without any private field (the contract has no email). Read again whenever a page opens, so a
 * reload never shows older data than the server has. A missing user is a 404 that will not go away
 * by asking again, so there is no retry; the page words every failure itself, so the global toast
 * must not print server text. Nothing is asked for an empty username.
 */
export function usePublicAuthor(username: string) {
  return usePublicProfile(username, {
    query: { enabled: username !== '', retry: false, staleTime: 0 },
    request: { skipErrorToast: true },
  });
}
