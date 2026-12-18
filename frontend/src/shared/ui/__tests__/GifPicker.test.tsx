import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { GifProviderError } from '@/shared/lib/gifProvider';
import type { GifProvider, GifResult } from '@/shared/lib/gifProvider';
import { GifProviderContext } from '@/shared/lib/gifProviderContext';
import MarkdownToolbar from '@/shared/ui/MarkdownToolbar';

const RESULTS: GifResult[] = ['one', 'two', 'three'].map((id) => ({
  id,
  title: `Orbit ${id}`,
  stillUrl: `https://media.giphy.com/media/${id}/s.gif`,
  previewUrl: `https://media.giphy.com/media/${id}/p.gif`,
  url: `https://media.giphy.com/media/${id}/giphy.gif`,
}));

function provider(search: GifProvider['search']): GifProvider {
  return { name: 'fake', attribution: 'Powered by FAKE', search };
}

function Editor({ gifs, onKeyDown }: { gifs: GifProvider | null; onKeyDown?: () => void }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <GifProviderContext.Provider value={gifs}>
        {/* Stands for the dialog around the editor: it must not see an Escape meant for the picker. */}
        <div onKeyDown={onKeyDown}>
          <MarkdownToolbar textareaId="box" />
          <textarea id="box" aria-label="Box" defaultValue="Draft text" />
        </div>
      </GifProviderContext.Provider>
    </QueryClientProvider>
  );
}

const box = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Box' });
const gifButton = () => screen.getByRole('button', { name: 'Add a GIF' });
const ok = () => vi.fn().mockResolvedValue(RESULTS);

async function open(user: ReturnType<typeof userEvent.setup>) {
  await user.click(gifButton());
  await screen.findByRole('listbox', { name: 'GIF results' });
}

describe('the GIF button', () => {
  it('is not there when no provider is configured', () => {
    render(<Editor gifs={null} />);
    expect(screen.queryByRole('button', { name: 'Add a GIF' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Bold' })).toBeInTheDocument();
  });

  it('is the last button of the toolbar, reached by the arrow keys', async () => {
    const user = userEvent.setup();
    render(<Editor gifs={provider(ok())} />);
    await user.tab();
    await user.keyboard('{End}');
    expect(gifButton()).toHaveFocus();
    expect(gifButton()).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('the GIF picker', () => {
  it('opens on the trending list with the search box focused and the provider named', async () => {
    const search = ok();
    const user = userEvent.setup();
    render(<Editor gifs={provider(search)} />);

    await open(user);

    expect(screen.getByRole('searchbox', { name: 'Search GIFs' })).toHaveFocus();
    expect(search).toHaveBeenCalledWith('', expect.any(AbortSignal));
    expect(screen.getByText('Powered by FAKE')).toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(3);
  });

  it('searches what is typed, after a short pause', async () => {
    const search = ok();
    const user = userEvent.setup();
    render(<Editor gifs={provider(search)} />);
    await open(user);

    await user.type(screen.getByRole('searchbox'), 'loop');

    await waitFor(() => expect(search).toHaveBeenLastCalledWith('loop', expect.any(AbortSignal)));
    expect(search).not.toHaveBeenCalledWith('l', expect.anything());
  });

  it('is chosen and inserted by keyboard at the cursor, without replacing the selected text', async () => {
    const user = userEvent.setup();
    render(<Editor gifs={provider(ok())} />);
    box().setSelectionRange(0, 5);
    await open(user);

    await user.tab();
    expect(screen.getAllByRole('option')[0]).toHaveFocus();
    await user.keyboard('{ArrowRight}{Enter}');
    expect(screen.getByLabelText('Description (alt text)')).toHaveValue('Orbit two');
    await user.click(screen.getByRole('button', { name: 'Insert GIF' }));

    expect(box()).toHaveValue(
      'Draft![Orbit two](https://media.giphy.com/media/two/giphy.gif) text'
    );
    expect(box()).toHaveFocus();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('writes the description the person typed', async () => {
    const user = userEvent.setup();
    render(<Editor gifs={provider(ok())} />);
    await open(user);

    await user.click(screen.getAllByRole('option')[0]);
    const description = screen.getByLabelText('Description (alt text)');
    await user.clear(description);
    await user.type(description, 'a spinning orbit');
    await user.click(screen.getByRole('button', { name: 'Insert GIF' }));

    expect(box().value).toContain(
      '![a spinning orbit](https://media.giphy.com/media/one/giphy.gif)'
    );
  });

  it('goes back to the results from the chosen GIF', async () => {
    const user = userEvent.setup();
    render(<Editor gifs={provider(ok())} />);
    await open(user);
    await user.click(screen.getAllByRole('option')[1]);

    await user.click(screen.getByRole('button', { name: 'Back to results' }));

    expect(screen.getAllByRole('option')).toHaveLength(3);
  });

  it('closes on Cancel and returns to the GIF button, the draft untouched', async () => {
    const user = userEvent.setup();
    render(<Editor gifs={provider(ok())} />);
    await open(user);

    await user.click(screen.getAllByRole('button', { name: 'Cancel' })[0]);

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(gifButton()).toHaveFocus();
    expect(box()).toHaveValue('Draft text');
  });

  it('closes on Escape, and only the picker: the dialog around it does not hear it', async () => {
    const outer = vi.fn();
    const user = userEvent.setup();
    render(<Editor gifs={provider(ok())} onKeyDown={outer} />);
    await open(user);
    outer.mockClear();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(gifButton()).toHaveFocus();
    expect(outer).not.toHaveBeenCalled();
  });

  it('says there is nothing for a search', async () => {
    const search = vi.fn().mockImplementation(async (query: string) => (query ? [] : RESULTS));
    const user = userEvent.setup();
    render(<Editor gifs={provider(search)} />);
    await open(user);

    await user.type(screen.getByRole('searchbox'), 'zzzz');

    expect(await screen.findByText('No GIFs found for “zzzz”.')).toBeInTheDocument();
  });

  it('says a failure, offers Retry and keeps the draft', async () => {
    const search = vi
      .fn()
      .mockRejectedValueOnce(new GifProviderError('failed'))
      .mockResolvedValue(RESULTS);
    const user = userEvent.setup();
    render(<Editor gifs={provider(search)} />);
    await user.click(gifButton());

    expect(await screen.findByText('Could not load GIFs.')).toBeInTheDocument();
    expect(box()).toHaveValue('Draft text');
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('listbox', { name: 'GIF results' })).toBeInTheDocument();
  });

  it('says the provider is unavailable, with no Retry, and the editor still works', async () => {
    const search = vi.fn().mockRejectedValue(new GifProviderError('unavailable'));
    const user = userEvent.setup();
    render(<Editor gifs={provider(search)} />);
    await user.click(gifButton());

    expect(
      await screen.findByText('GIFs are unavailable right now. You can keep editing your draft.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();

    await user.click(screen.getAllByRole('button', { name: 'Cancel' })[0]);
    await user.click(screen.getByRole('button', { name: 'Bold' }));
    expect(box().value).toContain('Draft text');
    expect(box().value).toContain('**');
  });

  it('closes on a press outside, without changing the draft', async () => {
    const user = userEvent.setup();
    render(<Editor gifs={provider(ok())} />);
    await open(user);

    await user.click(document.body);

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(box()).toHaveValue('Draft text');
  });
});
