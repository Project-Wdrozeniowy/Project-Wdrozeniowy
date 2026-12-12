import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import ShareButton from '@/features/post-interactions/ShareButton';
import { toast } from '@/shared/lib/toast';

vi.mock('@/shared/lib/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const URL_OF_POST = `${window.location.origin}/forum/hello%20world`;
const writeText = vi.fn();

/** `userEvent.setup()` installs a clipboard of its own, so ours is put in place after it. */
function setup(clipboard: Partial<Clipboard> | undefined) {
  const user = userEvent.setup();
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
  return user;
}

beforeEach(() => {
  vi.clearAllMocks();
  writeText.mockResolvedValue(undefined);
});

describe('sharing a post', () => {
  it('copies the address of the post on this origin, and nothing else from the current one', async () => {
    window.history.pushState({}, '', '/forum?tag=secret&token=abc#comments');
    const user = setup({ writeText });
    render(<ShareButton slug="hello world" />);

    await user.click(screen.getByRole('button', { name: 'Share' }));

    expect(writeText).toHaveBeenCalledWith(URL_OF_POST);
    expect(toast.success).toHaveBeenCalledWith('Link copied', {
      description: 'It opens only for people who are allowed to read this post.',
    });
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('names the post in the button where several are listed', () => {
    render(<ShareButton slug="a" context="Hello thread" />);

    expect(screen.getByRole('button', { name: 'Share Hello thread' })).toHaveTextContent('Share');
  });

  it.each([
    ['is denied', { writeText: () => Promise.reject(new Error('NotAllowedError')) }],
    ['does not exist', undefined],
  ])('offers the link to copy by hand when the clipboard %s', async (_case, clipboard) => {
    const user = setup(clipboard as Partial<Clipboard> | undefined);
    render(<ShareButton slug="hello world" />);

    await user.click(screen.getByRole('button', { name: 'Share' }));

    const field = await screen.findByRole<HTMLInputElement>('textbox', { name: 'Post link' });
    expect(field).toHaveValue(URL_OF_POST);
    expect(field).toHaveAttribute('readonly');
    expect(field).toHaveFocus();
    expect(field.selectionStart).toBe(0);
    expect(field.selectionEnd).toBe(URL_OF_POST.length);
    expect(screen.getByRole('alert')).toHaveTextContent('We could not copy the link.');
    expect(screen.getByText(/allowed to read this post/)).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it.each(['Close', '{Escape}'])(
    'closes the manual copy with %s and gives the focus back to Share',
    async (way) => {
      const user = setup(undefined);
      render(<ShareButton slug="a" />);
      const share = screen.getByRole('button', { name: 'Share' });
      await user.click(share);
      await screen.findByRole('textbox');

      if (way === 'Close') await user.click(screen.getByRole('button', { name: 'Close' }));
      else await user.keyboard(way);

      expect(screen.queryByRole('textbox')).toBeNull();
      expect(share).toHaveFocus();
    }
  );

  it('closes the manual copy once a later attempt succeeds', async () => {
    writeText.mockRejectedValueOnce(new Error('denied'));
    const user = setup({ writeText });
    render(<ShareButton slug="a" />);
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await screen.findByRole('textbox');

    await user.click(screen.getByRole('button', { name: 'Share' }));

    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it('selects the link again when Share is pressed while it is already shown', async () => {
    const user = setup(undefined);
    render(<ShareButton slug="a" />);
    const share = screen.getByRole('button', { name: 'Share' });
    await user.click(share);
    await screen.findByRole('textbox');

    await user.click(share);

    await waitFor(() => expect(screen.getByRole('textbox')).toHaveFocus());
  });

  it('does not offer to share a draft, and says why', async () => {
    const user = setup({ writeText });
    render(<ShareButton slug="a" draft />);

    const share = screen.getByRole('button', { name: 'Share' });
    expect(share).toBeDisabled();
    expect(share).toHaveAccessibleDescription('A draft cannot be shared until it is published.');
    await user.click(share);
    expect(writeText).not.toHaveBeenCalled();
  });
});
