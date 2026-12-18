import type { QueryClient, QueryKey } from '@tanstack/react-query';
import type { DiscussionNotificationStateDtoState } from '@/shared/api/generated/models/discussionNotificationStateDtoState.dto';

/** `NOT_WATCHING`, `WATCHING` or `MUTED`: the server's words for what the user's notifications are. */
export type DiscussionState = DiscussionNotificationStateDtoState;

/** The key of one discussion's notification state: `/forum/posts/{slug}/subscription` first. */
const STATE_KEY = /^\/forum\/posts\/[^/]+\/subscription$/;

export function isDiscussionStateKey(queryKey: QueryKey): boolean {
  return typeof queryKey[0] === 'string' && STATE_KEY.test(queryKey[0]);
}

/**
 * The server may have changed what it holds for the user without the screen asking: commenting,
 * replying and upvoting start watching a discussion (unless it is muted), the PWDRZ-229 model.
 * Whoever does one of those calls this, so the discussion on screen reads its state again.
 */
export function invalidateDiscussionState(client: QueryClient): Promise<void> {
  return client.invalidateQueries({
    predicate: ({ queryKey }) => isDiscussionStateKey(queryKey),
    refetchType: 'active',
  });
}
