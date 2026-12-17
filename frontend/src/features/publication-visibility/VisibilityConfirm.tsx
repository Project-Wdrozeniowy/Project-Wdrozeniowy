import { useEffect, useId, useRef } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import {
  RESTORE_BUSY,
  RESTORE_CONFIRM,
  RESTORE_CONSEQUENCES,
  RESTORE_KEEP,
  RESTORE_TITLE,
  RETRY_LABEL,
  WITHDRAW_BUSY,
  WITHDRAW_CONFIRM,
  WITHDRAW_CONSEQUENCES,
  WITHDRAW_KEEP,
  WITHDRAW_TITLE,
} from './publicationVisibility.const';
import type { VisibilityAction } from './publicationVisibility';

const WORDS = {
  withdraw: {
    title: WITHDRAW_TITLE,
    consequences: WITHDRAW_CONSEQUENCES,
    confirm: WITHDRAW_CONFIRM,
    busy: WITHDRAW_BUSY,
    keep: WITHDRAW_KEEP,
  },
  restore: {
    title: RESTORE_TITLE,
    consequences: RESTORE_CONSEQUENCES,
    confirm: RESTORE_CONFIRM,
    busy: RESTORE_BUSY,
    keep: RESTORE_KEEP,
  },
} as const;

interface VisibilityConfirmProps {
  id: string;
  action: VisibilityAction;
  busy: boolean;
  /** Fixed words about the last failure; the panel stays open for another try. */
  error: string | null;
  /** The failure message takes focus: the owner of this panel focuses it through this ref. */
  alertRef: RefObject<HTMLDivElement | null>;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Asks before a consequential change of visibility and says what it does. "Keep ..." has the focus
 * when it opens, so a stray Enter changes nothing, and Escape keeps the post. While the change
 * runs the button stays in the tab order (`aria-disabled`) so the keyboard user keeps their place.
 */
export default function VisibilityConfirm({
  id,
  action,
  busy,
  error,
  alertRef,
  onConfirm,
  onCancel,
}: VisibilityConfirmProps) {
  const titleId = useId();
  const textId = useId();
  const keepRef = useRef<HTMLButtonElement>(null);
  const words = WORDS[action];

  useEffect(() => {
    keepRef.current?.focus();
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && !busy) {
      event.stopPropagation();
      onCancel();
    }
  }

  return (
    <div
      id={id}
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={textId}
      onKeyDown={handleKeyDown}
      className="order-last basis-full bg-raised border border-line rounded-lg p-4 flex flex-col gap-3"
    >
      <p id={titleId} className="text-fg font-semibold text-sm">
        {words.title}
      </p>
      <ul id={textId} className="text-fg-muted text-sm list-disc pl-5 flex flex-col gap-1">
        {words.consequences.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {error && (
        <div
          ref={alertRef}
          tabIndex={-1}
          role="alert"
          className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 text-sm px-3 py-2 rounded"
        >
          {error}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          ref={keepRef}
          type="button"
          onClick={onCancel}
          aria-disabled={busy}
          className="bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm px-4 py-2 rounded transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {words.keep}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          aria-disabled={busy}
          className="border border-line-strong text-fg hover:bg-surface font-semibold text-sm px-4 py-2 rounded transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {busy ? words.busy : error ? RETRY_LABEL : words.confirm}
        </button>
      </div>
    </div>
  );
}
