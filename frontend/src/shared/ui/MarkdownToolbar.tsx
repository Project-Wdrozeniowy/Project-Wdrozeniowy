import { useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { applyMarkdownEdit } from '@/shared/lib/applyMarkdownEdit';
import { cn } from '@/shared/lib/cn';
import { formatMarkdown } from '@/shared/lib/markdownFormat';
import type { MarkdownAction } from '@/shared/lib/markdownFormat';
import { MARKDOWN_TOOLBAR_LABEL, MARKDOWN_TOOLS } from '@/shared/ui/markdownToolbar.const';

interface MarkdownToolbarProps {
  /** The id of the textarea the buttons change. */
  textareaId: string;
  disabled?: boolean;
}

/**
 * Formatting buttons over a Markdown textarea. One Tab stop: arrows, Home and End move between the
 * buttons. A button changes the selected text and returns the focus to the box.
 */
export default function MarkdownToolbar({ textareaId, disabled }: MarkdownToolbarProps) {
  const [current, setCurrent] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  function apply(action: MarkdownAction) {
    const box = document.getElementById(textareaId);
    if (!(box instanceof HTMLTextAreaElement)) return;
    applyMarkdownEdit(box, formatMarkdown(box.value, box.selectionStart, box.selectionEnd, action));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const count = MARKDOWN_TOOLS.length;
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
          className={cn(
            'min-h-8 min-w-8 rounded border border-line bg-surface px-2 text-sm text-fg-soft',
            'transition-colors hover:bg-raised hover:text-fg',
            'focus-visible:outline-2 focus-visible:outline-blue-500',
            'disabled:cursor-not-allowed disabled:opacity-50',
            style
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
