/** Subscriptions shown in the profile's section; the whole list is on its own page. */
export const PROFILE_SUBSCRIPTIONS_SIZE = 10;
/** Subscriptions per page of the whole list (the API allows 1 to 50). */
export const SUBSCRIPTIONS_PAGE_SIZE = 20;

/** Identifies the changes of one post's subscription, whichever screen started them. */
export const subscriptionMutationKey = (slug: string) => ['subscription', slug] as const;

/** Said when a change failed. Server texts are never shown to the user. */
export const SUBSCRIPTION_ERROR_MESSAGE =
  'We could not update your notifications. Please try again.';
export const SUBSCRIPTION_GONE_MESSAGE =
  'This discussion is no longer available. The lists were refreshed.';
