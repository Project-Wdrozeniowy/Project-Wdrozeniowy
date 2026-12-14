import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { downloadFile } from '@/shared/lib/downloadFile';
import CsvDownloadButton from '@/shared/ui/CsvDownloadButton';
import { blobText } from '@/test/csvParse';

vi.mock('@/shared/lib/downloadFile', () => ({ downloadFile: vi.fn() }));

const build = () => ({ filename: 'orbita-test-7d.csv', text: '"A"\r\n"é"\r\n' });

function renderButton(props: Partial<React.ComponentProps<typeof CsvDownloadButton>> = {}) {
  return render(
    <CsvDownloadButton
      context="of the test table"
      build={build}
      unavailableReason={null}
      {...props}
    />
  );
}

beforeEach(() => vi.clearAllMocks());

describe('CsvDownloadButton', () => {
  it('is named by its visible words and says what it exports', () => {
    renderButton();

    const button = screen.getByRole('button', { name: 'Download CSV of the test table' });
    expect(button).toHaveTextContent(/^Download CSV$/);
    expect(button).not.toHaveAttribute('aria-disabled');
  });

  it('downloads the file it is given, once per press, as UTF-8 with its name', async () => {
    renderButton();

    await userEvent.setup().click(screen.getByRole('button', { name: /Download CSV/ }));

    expect(downloadFile).toHaveBeenCalledTimes(1);
    const [blob, filename] = vi.mocked(downloadFile).mock.calls[0];
    expect(filename).toBe('orbita-test-7d.csv');
    expect(await blobText(blob)).toBe('﻿"A"\r\n"é"\r\n');
    expect(blob.type).toBe('text/csv;charset=utf-8');
  });

  it('works from the keyboard: Enter and Space both download', async () => {
    renderButton();
    const user = userEvent.setup();
    await user.tab();
    expect(screen.getByRole('button')).toHaveFocus();

    await user.keyboard('{Enter}');
    await user.keyboard(' ');

    expect(downloadFile).toHaveBeenCalledTimes(2);
  });

  it('says in a status that the file was offered, by name', async () => {
    renderButton();

    await userEvent.setup().click(screen.getByRole('button', { name: /Download CSV/ }));

    expect(screen.getByRole('status')).toHaveTextContent('Download started: orbita-test-7d.csv');
  });

  it('builds the file at the press, from what is shown then, not when it was drawn', async () => {
    const lazy = vi.fn(build);
    renderButton({ build: lazy });
    expect(lazy).not.toHaveBeenCalled();

    await userEvent.setup().click(screen.getByRole('button', { name: /Download CSV/ }));

    expect(lazy).toHaveBeenCalledTimes(1);
  });

  describe('when it cannot be used', () => {
    it('keeps the focus, says why in words, and downloads nothing', async () => {
      renderButton({ unavailableReason: 'The figures are being refreshed.' });
      const button = screen.getByRole('button', { name: /Download CSV/ });

      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).not.toBeDisabled();
      expect(button).toHaveAccessibleDescription('The figures are being refreshed.');
      expect(screen.getByText('The figures are being refreshed.')).toBeVisible();
      await userEvent.setup().click(button);
      button.focus();
      await userEvent.setup().keyboard('{Enter}');

      expect(downloadFile).not.toHaveBeenCalled();
      expect(button).toHaveFocus();
      expect(screen.getByRole('status')).toBeEmptyDOMElement();
    });

    it('does not even build the file', async () => {
      const lazy = vi.fn(build);
      renderButton({ build: lazy, unavailableReason: 'Not now.' });

      await userEvent.setup().click(screen.getByRole('button', { name: /Download CSV/ }));

      expect(lazy).not.toHaveBeenCalled();
    });

    it('is usable again, and the reason is gone, once it can be used', async () => {
      const view = renderButton({ unavailableReason: 'Not now.' });
      view.rerender(
        <CsvDownloadButton context="of the test table" build={build} unavailableReason={null} />
      );

      expect(screen.queryByText('Not now.')).toBeNull();
      await userEvent.setup().click(screen.getByRole('button', { name: /Download CSV/ }));
      expect(downloadFile).toHaveBeenCalledTimes(1);
    });
  });

  it('forgets an old status when the file it would offer changes', async () => {
    const view = renderButton();
    await userEvent.setup().click(screen.getByRole('button', { name: /Download CSV/ }));
    expect(screen.getByRole('status')).not.toBeEmptyDOMElement();

    view.rerender(
      <CsvDownloadButton
        context="of the test table"
        build={() => ({ filename: 'other.csv', text: '' })}
        unavailableReason="Refreshing."
      />
    );

    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('does not bring an old status back when the button is usable again after a refresh', async () => {
    const view = renderButton();
    await userEvent.setup().click(screen.getByRole('button', { name: /Download CSV/ }));
    expect(screen.getByRole('status')).toHaveTextContent('Download started');

    // A refresh blocks the button, and when it is over the button is usable again.
    view.rerender(
      <CsvDownloadButton
        context="of the test table"
        build={build}
        unavailableReason="Refreshing."
      />
    );
    view.rerender(
      <CsvDownloadButton context="of the test table" build={build} unavailableReason={null} />
    );

    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});
