import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import MarkdownToolbar from '@/shared/ui/MarkdownToolbar';

function Editor({ maxLength }: { maxLength?: number }) {
  const [value, setValue] = useState('keep this word');
  return (
    <>
      <MarkdownToolbar textareaId="box" />
      <textarea
        id="box"
        aria-label="Box"
        maxLength={maxLength}
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <output>{value}</output>
    </>
  );
}

const box = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Box' });

describe('MarkdownToolbar', () => {
  it('formats the selection, keeps the rest of the draft and returns to the box', async () => {
    const user = userEvent.setup();
    render(<Editor />);
    box().setSelectionRange(10, 14);
    await user.click(screen.getByRole('button', { name: 'Bold' }));
    expect(screen.getByRole('status')).toHaveTextContent('keep this **word**');
    expect(box()).toHaveFocus();
    expect(box().value.slice(box().selectionStart, box().selectionEnd)).toBe('word');
  });

  it('is one Tab stop, moved through by arrows, Home and End', async () => {
    const user = userEvent.setup();
    render(<Editor />);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Bold' })).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('button', { name: 'Image link' })).toHaveFocus();
    await user.keyboard('{Home}{ArrowRight}');
    expect(screen.getByRole('button', { name: 'Italic' })).toHaveFocus();
    await user.tab();
    expect(box()).toHaveFocus();
  });

  it('does not push the text past its limit', async () => {
    const user = userEvent.setup();
    render(<Editor maxLength={15} />);
    await user.click(screen.getByRole('button', { name: 'Bold' }));
    expect(box()).toHaveValue('keep this word');
  });
});
