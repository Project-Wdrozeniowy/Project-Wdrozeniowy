import type { MarkdownEdit } from '@/shared/lib/markdownFormat';

/**
 * Writes the change into the box as typing would, so the form that owns the text hears it and,
 * where the browser supports it, Ctrl/Cmd+Z takes it back. A change past `maxlength` is not made.
 */
export function applyMarkdownEdit(box: HTMLTextAreaElement, edit: MarkdownEdit) {
  const { from, to, insert, selectionStart, selectionEnd } = edit;
  box.focus();
  if (box.maxLength >= 0 && box.value.length - (to - from) + insert.length > box.maxLength) return;
  const next = box.value.slice(0, from) + insert + box.value.slice(to);
  box.setSelectionRange(from, to);
  // Deprecated, but still the only way to change a box and keep its undo history.
  document.execCommand?.('insertText', false, insert);
  if (box.value !== next) {
    // React ignores a plain assignment: use the native setter, then announce the input.
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, next);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }
  box.setSelectionRange(selectionStart, selectionEnd);
}
