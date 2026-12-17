import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { COMMENT_MAX_LENGTH } from '@/features/post-comments/comment.const';
import { cn } from '@/shared/lib/cn';
import MarkdownEditor from '@/shared/ui/MarkdownEditor';

interface CommentFormProps {
  /** Resolves on success; a rejection keeps the text and shows the error. */
  onSubmit: (content: string) => Promise<void>;
  /** Maps a rejection to a user-facing message. */
  getErrorMessage: (error: unknown) => string;
  label?: string;
  placeholder?: string;
  submitLabel?: string;
  onCancel?: () => void;
}

export function CommentForm({
  onSubmit,
  getErrorMessage,
  label = 'Add a comment',
  placeholder = 'Write a comment…',
  submitLabel = 'Post comment',
  onCancel,
}: CommentFormProps) {
  const textareaId = useId();
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmed = content.trim();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!trimmed || submitting) return;

    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(trimmed);
      setContent('');
    } catch (err: unknown) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2">
      <label htmlFor={textareaId} className="sr-only">
        {label}
      </label>
      <MarkdownEditor
        textareaId={textareaId}
        disabled={submitting}
        keepTypedText
        previewClassName="gap-2 text-sm text-fg-soft"
      >
        <textarea
          id={textareaId}
          value={content}
          onChange={(event) => setContent(event.target.value)}
          readOnly={submitting}
          placeholder={placeholder}
          rows={3}
          maxLength={COMMENT_MAX_LENGTH}
          className="w-full resize-none rounded-lg bg-raised px-3 py-2 text-sm text-fg placeholder-fg-subtle focus:outline-2 focus:outline-blue-500"
        />
      </MarkdownEditor>
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
      <div className="flex items-center justify-end gap-3">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="text-xs text-fg-subtle transition-colors hover:text-fg-soft"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={!trimmed || submitting}
          className={cn(
            'rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors',
            'hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50'
          )}
        >
          {submitting ? 'Posting…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
