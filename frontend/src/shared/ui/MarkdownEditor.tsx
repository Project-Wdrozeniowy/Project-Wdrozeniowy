import { lazy, Suspense, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { cn } from '@/shared/lib/cn';
import {
  MARKDOWN_PREVIEW_EMPTY,
  MARKDOWN_PREVIEW_LABEL,
  MARKDOWN_PREVIEW_LOADING,
  MARKDOWN_WRITE_LABEL,
} from '@/shared/ui/markdownEditor.const';
import MarkdownToolbar from '@/shared/ui/MarkdownToolbar';

// The renderer is large, and most people who open a form never ask for the preview.
const Markdown = lazy(() => import('@/shared/ui/Markdown'));

interface MarkdownEditorProps {
  /** The id of the textarea given as the child. */
  textareaId: string;
  disabled?: boolean;
  /** Passed to the renderer, so the preview matches what is shown after saving. */
  keepTypedText?: boolean;
  previewClassName?: string;
  /** The textarea. It stays mounted during the preview, with its text and undo history. */
  children: ReactNode;
}

const TAB =
  'rounded px-3 py-1 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-500';

/** A Markdown textarea with its formatting toolbar and a preview of the result. */
export default function MarkdownEditor({
  textareaId,
  disabled,
  keepTypedText,
  previewClassName,
  children,
}: MarkdownEditorProps) {
  /** The text being previewed; null while writing. */
  const [preview, setPreview] = useState<string | null>(null);

  // Sending the form returns to the box first, so an error can focus it and a sent text does not
  // stay on screen as a preview.
  useEffect(() => {
    const box = document.getElementById(textareaId);
    const form = box instanceof HTMLTextAreaElement ? box.form : null;
    const write = () => flushSync(() => setPreview(null));
    form?.addEventListener('submit', write);
    return () => form?.removeEventListener('submit', write);
  }, [textareaId]);

  function showPreview() {
    const box = document.getElementById(textareaId);
    if (box instanceof HTMLTextAreaElement) setPreview(box.value);
  }

  const writing = preview === null;
  const tabs = [
    { label: MARKDOWN_WRITE_LABEL, active: writing, show: () => setPreview(null) },
    { label: MARKDOWN_PREVIEW_LABEL, active: !writing, show: showPreview },
  ];

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1">
          {tabs.map(({ label, active, show }) => (
            <button
              key={label}
              type="button"
              aria-pressed={active}
              onClick={show}
              className={cn(TAB, active ? 'bg-raised text-fg' : 'text-fg-subtle hover:text-fg')}
            >
              {label}
            </button>
          ))}
        </div>
        {writing && <MarkdownToolbar textareaId={textareaId} disabled={disabled} />}
      </div>
      <div hidden={!writing}>{children}</div>
      {!writing && (
        <div
          role="region"
          aria-label={MARKDOWN_PREVIEW_LABEL}
          className="min-h-20 min-w-0 rounded-lg border border-line px-3 py-2"
        >
          {preview.trim() ? (
            <Suspense
              fallback={<p className="text-sm text-fg-subtle">{MARKDOWN_PREVIEW_LOADING}</p>}
            >
              <Markdown className={previewClassName} keepTypedText={keepTypedText}>
                {preview}
              </Markdown>
            </Suspense>
          ) : (
            <p className="text-sm text-fg-subtle">{MARKDOWN_PREVIEW_EMPTY}</p>
          )}
        </div>
      )}
    </div>
  );
}
