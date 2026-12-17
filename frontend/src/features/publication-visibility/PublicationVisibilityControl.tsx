import { useEffect, useId, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiErrorStatus } from '@/shared/api/client/apiError';
import { useSetPublicationStatus } from '@/shared/api/forum/usePublicationStatus';
import { getGetPostQueryKey } from '@/shared/api/generated/orbita.api';
import { useCurrentUser } from '@/shared/api/profile/currentUser';
import { sessionEvents } from '@/shared/auth/sessionEvents';
import { toast } from '@/shared/lib/toast';
import VisibilityConfirm from './VisibilityConfirm';
import {
  RESTORE_DONE,
  RESTORE_TRIGGER,
  WITHDRAW_DONE,
  WITHDRAW_TRIGGER,
} from './publicationVisibility.const';
import { TARGET_STATUS, visibilityAction, visibilityError } from './publicationVisibility';
import type { VisibilityAction } from './publicationVisibility';

interface PublicationVisibilityControlProps {
  slug: string;
  /** The status the post has now, from the server: the control follows it, never a guess. */
  status: string;
}

/**
 * The owner's control to withdraw a published post or restore a withdrawn one, with the question
 * first. It offers only what the backend allows (see `visibilityAction`) and only to a signed-in
 * user; whose post it is, is the screen's to decide (the post page checks the author, the own list
 * of publications is the author's by definition), and the server refuses anyone else.
 */
export default function PublicationVisibilityControl({
  slug,
  status,
}: PublicationVisibilityControlProps) {
  const user = useCurrentUser();
  const action = visibilityAction(status);
  if (!user || !action) return null;
  return <Control key={slug} slug={slug} action={action} />;
}

interface ControlProps {
  slug: string;
  action: VisibilityAction;
}

function Control({ slug, action }: ControlProps) {
  const panelId = useId();
  const client = useQueryClient();
  const mutation = useSetPublicationStatus();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const running = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // Keyboard and screen reader users must land on the problem.
  useEffect(() => {
    if (error) alertRef.current?.focus();
  }, [error]);

  function cancel() {
    // The change is already on its way: the question stays until the server has answered, so its
    // outcome (above all a failure) is said where the user is looking.
    if (running.current) return;
    setOpen(false);
    setError(null);
    trigger.current?.focus();
  }

  async function confirm() {
    if (running.current) return;
    running.current = true;
    const generation = sessionEvents.current();
    setError(null);
    try {
      await mutation.mutateAsync({ slug, data: { status: TARGET_STATUS[action] } });
      // Another account now: what happened to the last one's post is not this one's to be told.
      if (generation !== sessionEvents.current()) return;
      // Said even if the user has left the page meanwhile: the post really was changed.
      toast.success(action === 'withdraw' ? WITHDRAW_DONE : RESTORE_DONE);
      setOpen(false);
      // The panel goes away with the button that had focus: the trigger takes it, whose words now
      // offer the opposite change.
      trigger.current?.focus();
    } catch (failure: unknown) {
      if (generation !== sessionEvents.current()) return;
      const message = visibilityError(failure, action);
      // A refusal or a post that is gone means the page shows something out of date: read it again.
      if ([403, 404].includes(apiErrorStatus(failure) ?? 0)) {
        void client.invalidateQueries({ queryKey: getGetPostQueryKey(slug) });
      }
      // Left the page while it ran: nobody sees the panel, so the failure is said aloud instead.
      if (!mounted.current) {
        toast.error(message);
        return;
      }
      setError(message);
    } finally {
      running.current = false;
    }
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => (open ? cancel() : setOpen(true))}
        className="rounded px-3 py-2 text-sm font-semibold text-fg-muted hover:bg-raised hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
      >
        {action === 'withdraw' ? WITHDRAW_TRIGGER : RESTORE_TRIGGER}
      </button>
      {open && (
        <VisibilityConfirm
          alertRef={alertRef}
          id={panelId}
          action={action}
          busy={mutation.isPending}
          error={error}
          onConfirm={() => void confirm()}
          onCancel={cancel}
        />
      )}
    </>
  );
}
