import { useIsMutating, useQueryClient } from '@tanstack/react-query';
import {
  UNSUBSCRIBE_LABEL,
  unsubscribeLabel,
  unsubscribedToast,
} from '@/features/post-subscription/subscription.const';
import { subscriptionMutationKey } from '@/shared/api/forum/subscription.const';
import { useSetSubscription } from '@/shared/api/forum/useSetSubscription';
import { cn } from '@/shared/lib/cn';
import { toast } from '@/shared/lib/toast';

interface UnsubscribeButtonProps {
  slug: string;
  /** The post's title: the accessible name says which discussion the button is for. */
  title: string;
  /** The server accepted it and the row is leaving the list: the list decides where focus goes. */
  onRemoved?: () => void;
}

/** "Unsubscribe" in the row of a subscribed post. One request for a double click. */
export default function UnsubscribeButton({ slug, title, onRemoved }: UnsubscribeButtonProps) {
  const queryClient = useQueryClient();
  const { mutateAsync } = useSetSubscription(slug);
  const busy = useIsMutating({ mutationKey: subscriptionMutationKey(slug) }) > 0;

  async function handleClick() {
    if (queryClient.isMutating({ mutationKey: subscriptionMutationKey(slug) }) > 0) return;
    try {
      await mutateAsync(false);
    } catch {
      // The hook has already said so, in fixed words: the row stays.
      return;
    }
    // A callback given to `mutate` is dropped when the row has left the screen by then (the list
    // removes it as soon as the server accepts). This one is not.
    toast.success(unsubscribedToast(title));
    onRemoved?.();
  }

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      aria-disabled={busy || undefined}
      aria-label={unsubscribeLabel(title)}
      className={cn(
        'flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-semibold text-fg transition-colors',
        'hover:bg-raised aria-disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-blue-500',
        busy && 'opacity-60 cursor-wait'
      )}
    >
      {UNSUBSCRIBE_LABEL}
    </button>
  );
}
