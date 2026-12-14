import { useIsMutating, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import {
  SUBSCRIBED_HINT,
  SUBSCRIBED_LABEL,
  SUBSCRIBED_STATUS,
  SUBSCRIBE_HINT,
  SUBSCRIBE_LABEL,
  UNSUBSCRIBED_STATUS,
} from '@/features/post-subscription/subscription.const';
import { subscriptionMutationKey } from '@/shared/api/forum/subscription.const';
import { useSetSubscription } from '@/shared/api/forum/useSetSubscription';
import { cn } from '@/shared/lib/cn';
import { BellIcon } from '@/shared/ui/icons';
import { useStore } from '@/store';

interface SubscribeButtonProps {
  slug: string;
  /** Whether the user follows the post now, as the server last said. */
  subscribed: boolean;
}

/**
 * Follows or stops following the discussion of a post page. A guest is sent to sign in. The
 * state is in the name ("Subscribe", "Subscribed"), and a short status says what the server
 * accepted. While a request runs the button looks busy but keeps the keyboard focus.
 */
export default function SubscribeButton({ slug, subscribed }: SubscribeButtonProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isAuthenticated = useStore((state) => state.isAuthenticated);
  const isInitialized = useStore((state) => state.isInitialized);
  const { mutateAsync } = useSetSubscription(slug);
  const [status, setStatus] = useState('');
  // Any pending change of this post, also one started on another screen a moment ago.
  const busy = useIsMutating({ mutationKey: subscriptionMutationKey(slug) }) > 0;

  async function handleClick() {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    // Asked of the cache at the click, not of the last render: a double click delivers its second
    // click before the screen has caught up with the first one.
    if (queryClient.isMutating({ mutationKey: subscriptionMutationKey(slug) }) > 0) return;
    setStatus('');
    try {
      const now = await mutateAsync(!subscribed);
      setStatus(now ? SUBSCRIBED_STATUS : UNSUBSCRIBED_STATUS);
    } catch {
      // The hook has already said so, in fixed words: nothing changed.
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        // Until the session is restored a signed-in user would look like a guest.
        disabled={!isInitialized}
        aria-disabled={busy || undefined}
        title={subscribed ? SUBSCRIBED_HINT : SUBSCRIBE_HINT}
        className={cn(
          'flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors',
          'hover:bg-raised aria-disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-blue-500',
          'disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent',
          subscribed ? 'text-accent' : 'text-fg',
          busy && 'opacity-60 cursor-wait'
        )}
      >
        <BellIcon />
        {subscribed ? SUBSCRIBED_LABEL : SUBSCRIBE_LABEL}
      </button>
      <span role="status" className="sr-only">
        {status}
      </span>
    </>
  );
}
