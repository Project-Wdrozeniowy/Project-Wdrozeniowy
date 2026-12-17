import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import MarkdownEditor from '@/shared/ui/MarkdownEditor';

function Editor({ text = '' }: { text?: string }) {
  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <MarkdownEditor textareaId="box">
        <textarea id="box" aria-label="Box" defaultValue={text} />
      </MarkdownEditor>
      <button type="submit">Send</button>
    </form>
  );
}

const button = (name: string) => screen.getByRole('button', { name });

describe('MarkdownEditor', () => {
  it('previews the formatted text and returns to the same draft', async () => {
    const user = userEvent.setup();
    render(<Editor text="some **bold**" />);
    await user.type(screen.getByRole('textbox'), ' words');
    await user.click(button('Preview'));

    const preview = screen.getByRole('region', { name: 'Preview' });
    expect(await within(preview).findByText('bold')).toContainHTML('<strong');
    expect(preview).not.toHaveTextContent('**');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(button('Preview')).toHaveAttribute('aria-pressed', 'true');

    await user.click(button('Write'));
    expect(screen.getByRole('textbox')).toHaveValue('some **bold** words');
  });

  it('says so when there is nothing to preview', async () => {
    const user = userEvent.setup();
    render(<Editor />);
    await user.click(button('Preview'));
    expect(screen.getByText('Nothing to preview.')).toBeInTheDocument();
  });

  it('goes back to the box when the form is sent', async () => {
    const user = userEvent.setup();
    render(<Editor text="draft" />);
    await user.click(button('Preview'));
    await user.click(button('Send'));
    expect(screen.getByRole('textbox')).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Preview' })).toBeNull();
  });
});
