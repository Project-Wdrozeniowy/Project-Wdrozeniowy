import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { InfiniteData } from '@tanstack/react-query';
import axios from 'axios';
import { apiErrorStatus } from '@/shared/api/client/apiError';
import type { PagedResponse } from '@/shared/api/client/pagination.dto';
import {
  SUBSCRIPTION_ERROR_MESSAGE,
  SUBSCRIPTION_GONE_MESSAGE,
  subscriptionMutationKey,
} from '@/shared/api/forum/subscription.const';
import { removeSubscribed } from '@/shared/api/forum/subscriptionCache';
import type { DiscussionNotificationStateDto } from '@/shared/api/generated/models/discussionNotificationStateDto.dto';
import type { MyProfileDto } from '@/shared/api/generated/models/myProfileDto.dto';
import type { PostDto as Post } from '@/shared/api/generated/models/postDto.dto';
import type { PostSummaryDto as PostSummary } from '@/shared/api/generated/models/postSummaryDto.dto';
import {
  getGetDiscussionNotificationStateQueryKey,
  getGetPostQueryKey,
  getMySubscriptionsQueryKey,
  subscribe,
  unsubscribe,
} from '@/shared/api/generated/orbita.api';
import { currentUserQueryKey } from '@/shared/api/profile/currentUser';
import { sessionEvents } from '@/shared/auth/sessionEvents';
import { toast } from '@/shared/lib/toast';
import { useStore } from '@/store';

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
 * The server accepted the change, but the session it was made in has ended or been replaced since:
 * nothing was written to the caches of whoever is signed in now. It is not a success to announce and
 * not a failure to word, so callers do not say either.
 */
export class StaleAnswerError extends Error {
  constructor() {
    super('The answer belongs to a session that has ended.');
    this.name = 'StaleAnswerError';
  }
}

/**
 * An answer that must not be announced or worded: it was dropped (`StaleAnswerError`), or the request
 * itself was cancelled because the session ended while it was on its way.
 */
export function isStaleAnswer(error: unknown): boolean {
  return error instanceof StaleAnswerError || axios.isCancel(error);
}

interface SetSubscriptionOptions {
  /** Print the failure as a toast (the default). A screen that words it itself passes `false`. */
  toastOnError?: boolean;
}

/**
 * Watches or mutes the notifications of one discussion (PWDRZ-230). The change is the server's:
 * `subscribe` enables them explicitly, also after a mute, and `unsubscribe` MUTES the discussion
 * until the user enables it again (it is not a way back to "not watching"). The change is server-confirmed: the post page and the lists
 * show it only after the server accepted it. Both calls are idempotent, so a repeat changes nothing.
 * While a request runs the post has a pending change (`useIsMutating` with
 * `subscriptionMutationKey`) and the controls should not react, so two requests never race.
 *
 * Call `mutate(true)` to subscribe and `mutate(false)` to unsubscribe.
 */
export function useSetSubscription(slug: string, options: SetSubscriptionOptions = {}) {
  const { toastOnError = true } = options;
  const queryClient = useQueryClient();
  const listsKey = getMySubscriptionsQueryKey();
  const accountId = () => queryClient.getQueryData<MyProfileDto>(currentUserQueryKey)?.id;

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
    onMutate: () => ({ generation: sessionEvents.current(), accountId: accountId() }),
    onSuccess: (subscribed, _variables, context) => {
      // An answer for a session that ended or was replaced meanwhile never reaches the next one.
      if (
        context?.generation !== sessionEvents.current() ||
        !useStore.getState().isAuthenticated ||
        // An account that was not known yet at the press (the profile was still loading) is the same
        // session, which the generation above vouches for; only two known accounts can differ.
        (context.accountId !== undefined && context.accountId !== accountId())
      ) {
        throw new StaleAnswerError();
      }
      queryClient.setQueryData<Post>(getGetPostQueryKey(slug), (post) =>
        post ? { ...post, subscribed } : post
      );
      // The answer has no body: this is what the server now holds, shown at once, and read again.
      const stateKey = getGetDiscussionNotificationStateQueryKey(slug);
      queryClient.setQueriesData<DiscussionNotificationStateDto>({ queryKey: stateKey }, (state) =>
        state ? { state: subscribed ? 'WATCHING' : 'MUTED' } : state
      );
      void queryClient.invalidateQueries({ queryKey: stateKey, refetchType: 'active' });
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
      // A dropped answer is not a failure of the change: nobody is told "we could not update".
      if (isStaleAnswer(error)) return;
      const status = apiErrorStatus(error);
      const message = failureMessage(status);
      if (message && toastOnError) toast.error(message);
      // The post is gone or hidden: show the real state.
      if (status === 404) {
        void queryClient.invalidateQueries({ queryKey: getGetPostQueryKey(slug) });
        void queryClient.invalidateQueries({
          queryKey: getGetDiscussionNotificationStateQueryKey(slug),
          refetchType: 'active',
        });
        void queryClient.invalidateQueries({ queryKey: listsKey, refetchType: 'active' });
      }
    },
  });
}
