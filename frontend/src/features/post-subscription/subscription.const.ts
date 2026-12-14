/** Words of the subscribe control. The state is in the name, so no extra pressed state is spoken. */
export const SUBSCRIBE_LABEL = 'Subscribe';
export const SUBSCRIBED_LABEL = 'Subscribed';
export const UNSUBSCRIBE_LABEL = 'Unsubscribe';

/** A hint for the pointer, as the button's title. The name already says what it does. */
export const SUBSCRIBE_HINT = 'Get notified about new comments on this discussion';
export const SUBSCRIBED_HINT = 'Stop getting notified about new comments on this discussion';

/** Said to a screen reader after a change that the server accepted. */
export const SUBSCRIBED_STATUS = 'You will be notified about new comments on this discussion.';
export const UNSUBSCRIBED_STATUS =
  'You will not be notified about new comments on this discussion.';

export const unsubscribedToast = (title: string) => `Unsubscribed from “${title}”.`;
export const unsubscribeLabel = (title: string) => `${UNSUBSCRIBE_LABEL} from ${title}`;
