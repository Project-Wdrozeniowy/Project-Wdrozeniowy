import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { COMMENT_MAX_LENGTH } from '@/features/post-comments/comment.const';
import { cn } from '@/shared/lib/cn';
import MarkdownEditor from '@/shared/ui/MarkdownEditor';

interface CommentEditFormProps {
  /** The text of the comment when the editor opened. */
  initial: string;
  /** Names the box for assistive technology. */
  label: string;
  /** Resolves when the server accepted the change; a rejection keeps the text and shows the error. */
  onSave: (content: string) => Promise<void>;
  onCancel: () => void;
  /** Maps a rejection to a user-facing message; an empty one shows nothing. */
  getErrorMessage: (error: unknown) => string;
}

/**
 * The inline editor of an own comment: the box on the original text, with Save and Cancel. Save
 * is for a changed, non-blank text only. A failed save keeps the typed text, says why under the box
 * and leaves the focus where it was. While it saves, Save looks busy but stays focusable, and a
 * second press sends nothing. Escape does nothing: typed text is never lost by accident.
 */
export function CommentEditForm({
  initial,
  label,
  onSave,
  onCancel,
  getErrorMessage,
}: CommentEditFormProps) {
  const textareaId = useId();
  const errorId = useId();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [content, setContent] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // The editor opens with the cursor at the end of the text, ready to be changed.
  useEffect(() => {
    const box = textarea.current;
    if (!box) return;
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
  }, []);

  const trimmed = content.trim();
  const canSave = trimmed !== '' && trimmed !== initial.trim() && !saving;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setError('');
    try {
      await onSave(trimmed);
    } catch (err: unknown) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2">
      <label htmlFor={textareaId} className="sr-only">
        {label}
      </label>
      <MarkdownEditor
        textareaId={textareaId}
        disabled={saving}
        keepTypedText
        previewClassName="gap-2 text-sm text-fg-soft"
      >
        <textarea
          ref={textarea}
          id={textareaId}
          value={content}
          onChange={(event) => setContent(event.target.value)}
          rows={3}
          maxLength={COMMENT_MAX_LENGTH}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="w-full resize-none rounded-lg bg-raised px-3 py-2 text-sm text-fg focus:outline-2 focus:outline-blue-500"
        />
      </MarkdownEditor>
      {error && (
        <p id={errorId} role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
      <div className="flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="text-xs text-fg-subtle transition-colors hover:text-fg-soft focus-visible:outline-2 focus-visible:outline-blue-500"
        >
          Cancel
        </button>
        <button
          type="submit"
          aria-disabled={!canSave || undefined}
          className={cn(
            'rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors',
            'hover:bg-blue-700 aria-disabled:cursor-not-allowed aria-disabled:opacity-50',
            'aria-disabled:hover:bg-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500'
          )}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}
