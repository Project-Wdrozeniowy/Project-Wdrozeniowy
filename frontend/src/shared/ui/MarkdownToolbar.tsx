import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { GIF_BUTTON_ARIA_LABEL, GIF_BUTTON_LABEL } from '@/shared/constants/gifPicker.const';
import { applyMarkdownEdit } from '@/shared/lib/applyMarkdownEdit';
import { cn } from '@/shared/lib/cn';
import { gifMarkdown } from '@/shared/lib/gifProvider';
import { useGifProvider } from '@/shared/lib/gifProviderContext';
import { formatMarkdown } from '@/shared/lib/markdownFormat';
import type { MarkdownAction } from '@/shared/lib/markdownFormat';
import GifPicker from '@/shared/ui/GifPicker';
import { MARKDOWN_TOOLBAR_LABEL, MARKDOWN_TOOLS } from '@/shared/ui/markdownToolbar.const';

interface MarkdownToolbarProps {
  /** The id of the textarea the buttons change. */
  textareaId: string;
  disabled?: boolean;
}

const BUTTON = cn(
  'min-h-8 min-w-8 rounded border border-line bg-surface px-2 text-sm text-fg-soft',
  'transition-colors hover:bg-raised hover:text-fg',
  'focus-visible:outline-2 focus-visible:outline-blue-500',
  'disabled:cursor-not-allowed disabled:opacity-50'
);

/**
 * Formatting buttons over a Markdown textarea. One Tab stop: arrows, Home and End move between the
 * buttons. A button changes the selected text and returns the focus to the box. When a GIF provider
 * is configured (PWDRZ-232) the last button opens the GIF picker; without one there is no button.
 */
export default function MarkdownToolbar({ textareaId, disabled }: MarkdownToolbarProps) {
  const provider = useGifProvider();
  const [current, setCurrent] = useState(0);
  const [gifOpen, setGifOpen] = useState(false);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const gifButton = useRef<HTMLButtonElement>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const count = MARKDOWN_TOOLS.length + (provider ? 1 : 0);

  // A busy form (sending) closes the panel: nothing is written into a text that is being sent.
  if (disabled && gifOpen) setGifOpen(false);

  // A press outside the panel and its button closes it; the draft stays as it is.
  useEffect(() => {
    if (!gifOpen) return;
    const close = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setGifOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [gifOpen]);

  function apply(action: MarkdownAction) {
    const box = document.getElementById(textareaId);
    if (!(box instanceof HTMLTextAreaElement)) return;
    applyMarkdownEdit(box, formatMarkdown(box.value, box.selectionStart, box.selectionEnd, action));
  }

  function cancelGif() {
    setGifOpen(false);
    gifButton.current?.focus();
  }

  function insertGif(description: string, url: string) {
    const box = document.getElementById(textareaId);
    setGifOpen(false);
    if (!(box instanceof HTMLTextAreaElement)) return;
    // At the cursor, after any selected text: a selection is never replaced.
    const at = box.selectionEnd;
    const insert = gifMarkdown(description, url);
    applyMarkdownEdit(box, {
      from: at,
      to: at,
      insert,
      selectionStart: at + insert.length,
      selectionEnd: at + insert.length,
    });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const targets: Record<string, number> = {
      ArrowRight: (current + 1) % count,
      ArrowLeft: (current - 1 + count) % count,
      Home: 0,
      End: count - 1,
    };
    const target = targets[event.key];
    if (target === undefined) return;
    event.preventDefault();
    buttons.current[target]?.focus();
  }

  return (
    <div ref={wrapper} className="relative">
      <div
        role="toolbar"
        aria-label={MARKDOWN_TOOLBAR_LABEL}
        aria-controls={textareaId}
        onKeyDown={handleKeyDown}
        className="flex flex-wrap items-center gap-1"
      >
        {MARKDOWN_TOOLS.map(({ action, label, text, style }, index) => (
          <button
            key={action}
            ref={(node) => {
              buttons.current[index] = node;
            }}
            type="button"
            tabIndex={index === current ? 0 : -1}
            aria-label={label}
            title={label}
            disabled={disabled}
            onFocus={() => setCurrent(index)}
            // A press must not take the selection away from the box.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => apply(action)}
            className={cn(BUTTON, style)}
          >
            {text}
          </button>
        ))}
        {provider && (
          <button
            ref={(node) => {
              buttons.current[MARKDOWN_TOOLS.length] = node;
              gifButton.current = node;
            }}
            type="button"
            tabIndex={current === MARKDOWN_TOOLS.length ? 0 : -1}
            aria-label={GIF_BUTTON_ARIA_LABEL}
            title={GIF_BUTTON_ARIA_LABEL}
            aria-haspopup="dialog"
            aria-expanded={gifOpen}
            disabled={disabled}
            onFocus={() => setCurrent(MARKDOWN_TOOLS.length)}
            onClick={() => setGifOpen((open) => !open)}
            className={BUTTON}
          >
            {GIF_BUTTON_LABEL}
          </button>
        )}
      </div>
      {provider && gifOpen && (
        <div className="absolute right-0 top-full z-30 mt-2 w-[min(26rem,calc(100vw-4.5rem))]">
          <GifPicker provider={provider} onInsert={insertGif} onCancel={cancelGif} />
        </div>
      )}
    </div>
  );
}
