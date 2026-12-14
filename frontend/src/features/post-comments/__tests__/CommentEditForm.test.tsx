import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { CommentEditForm } from '../CommentEditForm';

function renderForm(props: Partial<React.ComponentProps<typeof CommentEditForm>> = {}) {
  const onSave = vi.fn().mockResolvedValue(undefined);
  const onCancel = vi.fn();
  render(
    <CommentEditForm
      initial="Original text"
      label="Edit your comment"
      onSave={onSave}
      onCancel={onCancel}
      getErrorMessage={() => 'Could not save'}
      {...props}
    />
  );
  return { onSave, onCancel, user: userEvent.setup() };
}

describe('CommentEditForm', () => {
  it('opens on the original text, named for a screen reader, with the focus in the box at the end', () => {
    renderForm();

    const box = screen.getByRole('textbox', { name: 'Edit your comment' });
    expect(box).toHaveValue('Original text');
    expect(box).toHaveFocus();
    expect((box as HTMLTextAreaElement).selectionStart).toBe('Original text'.length);
  });

  it('cannot be saved while the text is the same as the original, with or without spaces at the ends', async () => {
    const { user, onSave } = renderForm();
    const save = screen.getByRole('button', { name: 'Save' });

    expect(save).toHaveAttribute('aria-disabled', 'true');
    await user.type(screen.getByRole('textbox'), '   ');
    expect(save).toHaveAttribute('aria-disabled', 'true');
    await user.click(save);

    expect(onSave).not.toHaveBeenCalled();
  });

  it('cannot be saved while it is blank', async () => {
    const { user, onSave } = renderForm();

    await user.clear(screen.getByRole('textbox'));
    await user.type(screen.getByRole('textbox'), '   ');

    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Enter}');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('saves the changed text, trimmed, once', async () => {
    const { user, onSave } = renderForm();
    const box = screen.getByRole('textbox');

    await user.clear(box);
    await user.type(box, '  A better text  ');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith('A better text');
  });

  it('can be saved from the keyboard: Tab to Save, Enter', async () => {
    const { user, onSave } = renderForm();
    await user.type(screen.getByRole('textbox'), '!');

    await user.tab();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus();
    await user.keyboard('{Enter}');

    await waitFor(() => expect(onSave).toHaveBeenCalledWith('Original text!'));
  });

  it('cancels with the button, and saves nothing', async () => {
    const { user, onSave, onCancel } = renderForm();
    await user.type(screen.getByRole('textbox'), ' changed');

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('does not treat the Escape key as a cancel: typed text is never lost by accident', async () => {
    const { user, onCancel } = renderForm();
    await user.type(screen.getByRole('textbox'), ' changed');

    await user.keyboard('{Escape}');

    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox')).toHaveValue('Original text changed');
  });

  it('keeps the typed text, shows the error under the box and ties it to the box, when saving fails', async () => {
    const { user } = renderForm({ onSave: vi.fn().mockRejectedValue(new Error('500')) });
    const box = screen.getByRole('textbox');
    await user.type(box, ' more');

    await user.click(screen.getByRole('button', { name: 'Save' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not save');
    expect(box).toHaveValue('Original text more');
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(box).toHaveAccessibleDescription('Could not save');
  });

  it('can be tried again after a failure, with the same text, and the error goes with a good save', async () => {
    const onSave = vi.fn().mockRejectedValueOnce(new Error('500')).mockResolvedValue(undefined);
    const { user } = renderForm({ onSave });
    await user.type(screen.getByRole('textbox'), ' more');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('alert');

    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(onSave).toHaveBeenNthCalledWith(2, 'Original text more');
    expect(screen.getByRole('textbox')).not.toHaveAttribute('aria-invalid');
  });

  it('shows no alert when the message is empty (the user is being sent to sign in)', async () => {
    const { user } = renderForm({
      onSave: vi.fn().mockRejectedValue(new Error('401')),
      getErrorMessage: () => '',
    });
    await user.type(screen.getByRole('textbox'), ' more');

    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Save' })).not.toHaveAttribute('aria-busy')
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('textbox')).toHaveValue('Original text more');
  });

  it('sends one request for a double click, keeps the focus on Save while it runs, and the text is kept', async () => {
    let finish!: () => void;
    const onSave = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { user } = renderForm({ onSave });
    await user.type(screen.getByRole('textbox'), ' more');
    const save = screen.getByRole('button', { name: 'Save' });

    await user.dblClick(save);

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(save).toHaveAttribute('aria-disabled', 'true');
    expect(save).not.toBeDisabled();
    expect(save).toHaveTextContent('Saving…');
    expect(screen.getByRole('textbox')).toHaveValue('Original text more');
    finish();
    await waitFor(() => expect(save).toHaveTextContent('Save'));
  });

  it('limits the text to what the server accepts', () => {
    renderForm();

    expect(screen.getByRole('textbox')).toHaveAttribute('maxLength', '10000');
  });
});
