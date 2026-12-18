import { useIsMutating, useQueryClient } from '@tanstack/react-query';
import { MUTE_LABEL, muteName } from '@/features/post-subscription/subscription.const';
import { subscriptionMutationKey } from '@/shared/api/forum/subscription.const';
import { useSetSubscription } from '@/shared/api/forum/useSetSubscription';
import { cn } from '@/shared/lib/cn';
import { BellOffIcon } from '@/shared/ui/icons';

interface MuteButtonProps {
  slug: string;
  /** The discussion's title: the accessible name says which discussion the button is for. */
  title: string;
  /** The server accepted the mute and the row is leaving the list: the list decides what comes next. */
  onMuted?: () => void;
}

/**
 * "Mute" in the row of a watched discussion. It mutes (`DELETE .../subscription`), which keeps the
 * discussion muted until the user turns notifications on again, also after a later comment or vote.
 * One request for a double click; the failure is said in fixed words by the hook.
 */
export default function MuteButton({ slug, title, onMuted }: MuteButtonProps) {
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
    onMuted?.();
  }

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      aria-disabled={busy || undefined}
      aria-label={muteName(title)}
      className={cn(
        'flex items-center gap-2 px-3 py-2 rounded-lg border border-line-strong text-sm font-semibold text-fg transition-colors shrink-0',
        'hover:bg-raised aria-disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        busy && 'opacity-60 cursor-wait'
      )}
    >
      <BellOffIcon />
      {MUTE_LABEL}
    </button>
  );
}
