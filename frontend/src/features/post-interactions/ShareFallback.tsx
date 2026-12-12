import { useEffect, useId, useRef } from 'react';
import {
  SHARE_ACCESS_NOTE,
  SHARE_CLOSE_LABEL,
  SHARE_FAILED_TEXT,
  SHARE_LINK_LABEL,
} from './share.const';

interface ShareFallbackProps {
  url: string;
  onClose: () => void;
}

/** The link in a field, already selected, for when the browser will not copy it itself. */
export default function ShareFallback({ url, onClose }: ShareFallbackProps) {
  const inputId = useId();
  const noteId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    // All of it selected, and shown from its start: the caret goes to the left end.
    input.setSelectionRange(0, input.value.length, 'backward');
    input.scrollLeft = 0;
  }, []);

  return (
    <div
      className="flex flex-col gap-2 rounded-lg bg-raised p-3"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <p role="alert" className="text-sm text-fg">
        {SHARE_FAILED_TEXT}
      </p>
      <label htmlFor={inputId} className="text-xs font-semibold text-fg-muted">
        {SHARE_LINK_LABEL}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          // Its width comes from the row: the browser's own default grows with the font.
          size={1}
          readOnly
          value={url}
          aria-describedby={noteId}
          onFocus={(event) => event.currentTarget.setSelectionRange(0, url.length, 'backward')}
          className="min-w-0 flex-1 rounded border border-line-strong bg-surface px-3 py-2 text-sm text-fg focus-visible:outline-2 focus-visible:outline-blue-500"
        />
        <button
          type="button"
          onClick={onClose}
          className="rounded border border-line-strong px-3 py-2 text-sm font-semibold text-fg-soft hover:bg-raised-hover focus-visible:outline-2 focus-visible:outline-blue-500"
        >
          {SHARE_CLOSE_LABEL}
        </button>
      </div>
      <p id={noteId} className="text-xs text-fg-subtle">
        {SHARE_ACCESS_NOTE}
      </p>
    </div>
  );
}
