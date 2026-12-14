import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { InfiniteData } from '@tanstack/react-query';
import { apiErrorStatus } from '@/shared/api/client/apiError';
import type { PagedResponse } from '@/shared/api/client/pagination.dto';
import {
  SUBSCRIPTION_ERROR_MESSAGE,
  SUBSCRIPTION_GONE_MESSAGE,
  subscriptionMutationKey,
} from '@/shared/api/forum/subscription.const';
import { removeSubscribed } from '@/shared/api/forum/subscriptionCache';
import type { PostDto as Post } from '@/shared/api/generated/models/postDto.dto';
import type { PostSummaryDto as PostSummary } from '@/shared/api/generated/models/postSummaryDto.dto';
import {
  getGetPostQueryKey,
  getMySubscriptionsQueryKey,
  subscribe,
  unsubscribe,
} from '@/shared/api/generated/orbita.api';
import { toast } from '@/shared/lib/toast';

/**
 * What to tell the user, or `null` to say nothing. A 401 is not a subscription problem: the API
 * client has already ended the session and is sending the user to sign in.
 */
function failureMessage(status: number | undefined): string | null {
  if (status === 401) return null;
  if (status === 404) return SUBSCRIPTION_GONE_MESSAGE;
  return SUBSCRIPTION_ERROR_MESSAGE;
}

/**
 * Follows or stops following one post. The change is server-confirmed: the post page and the lists
 * show it only after the server accepted it. Both calls are idempotent, so a repeat changes nothing.
 * While a request runs the post has a pending change (`useIsMutating` with
 * `subscriptionMutationKey`) and the controls should not react, so two requests never race.
 *
 * Call `mutate(true)` to subscribe and `mutate(false)` to unsubscribe.
 */
export function useSetSubscription(slug: string) {
  const queryClient = useQueryClient();
  const listsKey = getMySubscriptionsQueryKey();

  return useMutation({
    mutationKey: subscriptionMutationKey(slug),
    // Offline, the request still goes out and fails, so the user gets the message. Paused until the
    // network came back, the change would be sent later with no sign of it.
    networkMode: 'always',
    mutationFn: async (subscribed: boolean): Promise<boolean> => {
      // The page shows its own message on failure; the global toast would print server text.
      const config = { skipErrorToast: true };
      if (subscribed) await subscribe(slug, config);
      else await unsubscribe(slug, config);
      return subscribed;
    },
    onSuccess: (subscribed) => {
      queryClient.setQueryData<Post>(getGetPostQueryKey(slug), (post) =>
        post ? { ...post, subscribed } : post
      );
      if (!subscribed) {
        // The row goes at once, with the count of the list, instead of waiting for a reload.
        queryClient.setQueriesData<InfiniteData<PagedResponse<PostSummary>>>(
          { queryKey: listsKey },
          (data) => removeSubscribed(data, slug)
        );
      }
      // A list on screen is read again; the others are marked old and read when they are opened.
      void queryClient.invalidateQueries({ queryKey: listsKey, refetchType: 'active' });
    },
    onError: (error) => {
      const status = apiErrorStatus(error);
      const message = failureMessage(status);
      if (message) toast.error(message);
      // The post is gone or hidden: show the real state.
      if (status === 404) {
        void queryClient.invalidateQueries({ queryKey: getGetPostQueryKey(slug) });
        void queryClient.invalidateQueries({ queryKey: listsKey, refetchType: 'active' });
      }
    },
  });
}
