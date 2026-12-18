import { useIsMutating, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import {
  CHANGE_ERROR,
  EFFECT_GUEST,
  EFFECT_MUTED,
  EFFECT_NOT_WATCHING,
  EFFECT_UNAVAILABLE,
  EFFECT_WATCHING,
  GUEST_PROMPT_LINK,
  GUEST_PROMPT_TITLE,
  LOADING_LABEL,
  LOAD_ERROR,
  MUTED_LABEL,
  MUTED_NAME,
  RETRY_LABEL,
  SESSION_EXPIRED,
  SIGN_IN_AGAIN_LABEL,
  STATUS_AUTOMATIC,
  STATUS_OFF,
  STATUS_ON,
  WATCHING_LABEL,
  WATCHING_NAME,
  WATCH_LABEL,
  WATCH_NAME,
} from '@/features/post-subscription/subscription.const';
import { apiErrorStatus } from '@/shared/api/client/apiError';
import type { DiscussionState } from '@/shared/api/forum/discussionState';
import { subscriptionMutationKey } from '@/shared/api/forum/subscription.const';
import { useDiscussionState } from '@/shared/api/forum/useDiscussionState';
import { isStaleAnswer, useSetSubscription } from '@/shared/api/forum/useSetSubscription';
import { useCurrentUser } from '@/shared/api/profile/currentUser';
import { cn } from '@/shared/lib/cn';
import {
  AlertCircleIcon,
  BellFilledIcon,
  BellIcon,
  BellOffIcon,
  CheckIcon,
  SpinnerIcon,
} from '@/shared/ui/icons';
import SkeletonStatus from '@/shared/ui/SkeletonStatus';
import { useStore } from '@/store';

interface WatchButtonProps {
  slug: string;
}

/** A line under the buttons of the post, as wide as the row (the discussion's own explanation). */
const LINE = 'order-last basis-full';
const BUTTON =
  'flex items-center gap-2 px-3 py-2 rounded-lg border border-line-strong text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-disabled:cursor-wait';

const LOOK = {
  NOT_WATCHING: {
    Icon: BellIcon,
    label: WATCH_LABEL,
    name: WATCH_NAME,
    effect: EFFECT_NOT_WATCHING,
  },
  WATCHING: {
    Icon: BellFilledIcon,
    label: WATCHING_LABEL,
    name: WATCHING_NAME,
    effect: EFFECT_WATCHING,
  },
  MUTED: { Icon: BellOffIcon, label: MUTED_LABEL, name: MUTED_NAME, effect: EFFECT_MUTED },
} as const satisfies Record<DiscussionState, object>;

/**
 * The notification control of a discussion, as the thread shows it (Figma "Discussion watching"): one
 * button, one Tab stop, that says Watch discussion, Watching or Muted, with a line under it that says
 * what that means. The state is the server's (`GET .../subscription`): the first comment, reply or
 * upvote starts watching, a mute stays until the user turns notifications on again. An instance
 * belongs to one discussion and one account, so nothing of the last one's status outlives it.
 */
export default function WatchButton({ slug }: WatchButtonProps) {
  const isAuthenticated = useStore((state) => state.isAuthenticated);
  const isInitialized = useStore((state) => state.isInitialized);
  const viewer = useCurrentUser();

  // Until the session is restored a signed-in user would look like a guest.
  if (!isInitialized) return <Placeholder />;
  if (!isAuthenticated) return <GuestWatch key={slug} />;
  // Signed in, but the account is not known yet: nothing is asked and nothing can be pressed, so
  // the control mounts once, for the account it belongs to, and never twice for the same one.
  if (!viewer) return <Placeholder />;
  return <MemberWatch key={`${slug}:${viewer.id}`} slug={slug} />;
}

function Placeholder() {
  return (
    <SkeletonStatus label={LOADING_LABEL} className="h-10 w-44">
      <div className="h-10 w-44 rounded-lg bg-raised animate-pulse" />
    </SkeletonStatus>
  );
}

/** A guest sees the control and is asked to sign in: nothing is requested for them. */
function GuestWatch() {
  const effectId = useId();
  const promptId = useId();
  const titleId = useId();
  const [asked, setAsked] = useState(false);

  return (
    <>
      <button
        type="button"
        aria-label={WATCH_NAME}
        aria-describedby={effectId}
        aria-expanded={asked}
        aria-controls={asked ? promptId : undefined}
        onClick={() => setAsked((value) => !value)}
        className={cn(BUTTON, 'text-fg hover:bg-raised')}
      >
        <BellIcon />
        {WATCH_LABEL}
      </button>
      <p id={effectId} className={cn(LINE, 'text-xs text-fg-subtle')}>
        {EFFECT_GUEST}
      </p>
      {asked && (
        <div
          id={promptId}
          role="group"
          aria-labelledby={titleId}
          className={cn(
            LINE,
            'flex items-center justify-between gap-3 flex-wrap rounded-lg bg-raised px-4 py-3'
          )}
        >
          <p id={titleId} className="text-fg text-sm font-semibold">
            {GUEST_PROMPT_TITLE}
          </p>
          <Link
            to="/login"
            className="rounded bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {GUEST_PROMPT_LINK}
          </Link>
        </div>
      )}
    </>
  );
}

interface MemberWatchProps {
  slug: string;
}

function MemberWatch({ slug }: MemberWatchProps) {
  const effectId = useId();
  const queryClient = useQueryClient();
  const query = useDiscussionState(slug);
  const mutation = useSetSubscription(slug, { toastOnError: false });
  const busy = useIsMutating({ mutationKey: subscriptionMutationKey(slug) }) > 0;
  const [banner, setBanner] = useState('');
  const [failure, setFailure] = useState<'change' | 'session' | null>(null);

  // The state moved from "not watching" to "watching" without the user asking (a comment, a reply
  // or an upvote did it, on the server): say so once. Once the user has pressed the button the
  // state cannot go back to "not watching", so a move from it, before the first press, is the
  // server's doing. A mute lifted elsewhere is not "starting to watch".
  const state = query.data?.state;
  const [pressed, setPressed] = useState(false);
  const [seen, setSeen] = useState<DiscussionState | undefined>();
  if (state !== seen) {
    setSeen(state);
    if (!pressed && seen === 'NOT_WATCHING' && state === 'WATCHING') setBanner(STATUS_AUTOMATIC);
  }

  async function press() {
    if (!state) return;
    // Asked of the cache at the press, not of the last render: a double press delivers its second
    // press before the screen has caught up with the first.
    if (queryClient.isMutating({ mutationKey: subscriptionMutationKey(slug) }) > 0) return;
    const watch = state !== 'WATCHING';
    setFailure(null);
    setBanner('');
    setPressed(true);
    try {
      await mutation.mutateAsync(watch);
      setBanner(watch ? STATUS_ON : STATUS_OFF);
    } catch (error: unknown) {
      // Nothing changed, so a later move by the server is still the server's.
      setPressed(false);
      // The answer was for a session that has ended: nothing was applied, and nothing is said.
      if (isStaleAnswer(error)) return;
      setFailure(apiErrorStatus(error) === 401 ? 'session' : 'change');
    }
  }

  if (query.isError && apiErrorStatus(query.error) === 404) {
    return <p className={cn(LINE, 'text-xs text-fg-subtle')}>{EFFECT_UNAVAILABLE}</p>;
  }
  if (!query.data) {
    if (query.isError) {
      return (
        <Alert onRetry={() => void query.refetch()} retrying={query.isFetching}>
          {LOAD_ERROR}
        </Alert>
      );
    }
    return <Placeholder />;
  }

  const look = LOOK[query.data.state];
  return (
    <>
      <button
        type="button"
        aria-label={look.name}
        aria-describedby={effectId}
        aria-disabled={busy || undefined}
        aria-busy={busy || undefined}
        onClick={() => void press()}
        className={cn(
          BUTTON,
          query.data.state === 'WATCHING'
            ? // A darker blue than the accent: the accent on its own tint is 4.49:1 (below 4.5:1) in the light theme.
              'bg-accent/10 text-blue-700 dark:text-blue-300'
            : 'text-fg hover:bg-raised aria-disabled:hover:bg-transparent'
        )}
      >
        <look.Icon />
        {look.label}
        {busy && <SpinnerIcon />}
      </button>
      <p id={effectId} className={cn(LINE, 'text-xs text-fg-subtle')}>
        {look.effect}
      </p>
      {/* A live region that exists from the first render, so a change of its text is read. */}
      <div role="status" className={cn(LINE, 'empty:hidden')}>
        {banner && (
          <p className="flex items-center gap-2 rounded-lg bg-accent/10 px-4 py-2 text-sm text-fg">
            <CheckIcon />
            {banner}
          </p>
        )}
      </div>
      {failure === 'change' && (
        <Alert onRetry={() => void press()} retrying={busy}>
          {CHANGE_ERROR}
        </Alert>
      )}
      {failure === 'session' && (
        <Alert link={{ to: '/login', label: SIGN_IN_AGAIN_LABEL }}>{SESSION_EXPIRED}</Alert>
      )}
    </>
  );
}

interface AlertProps {
  children: string;
  onRetry?: () => void;
  retrying?: boolean;
  link?: { to: string; label: string };
}

/** A failure in fixed words, with the way on: Retry, or to sign in again. The state is untouched. */
function Alert({ children, onRetry, retrying, link }: AlertProps) {
  return (
    <div
      role="alert"
      className={cn(
        LINE,
        'flex items-center gap-2 flex-wrap rounded-lg border px-4 py-2 text-sm',
        'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300'
      )}
    >
      <AlertCircleIcon />
      <p>{children}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          aria-disabled={retrying || undefined}
          className="font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {RETRY_LABEL}
        </button>
      )}
      {link && (
        <Link
          to={link.to}
          className="font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {link.label}
        </Link>
      )}
    </div>
  );
}
