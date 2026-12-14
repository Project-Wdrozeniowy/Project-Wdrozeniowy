import { useId, useState } from 'react';
import { csvBlob } from '@/shared/lib/csv';
import { downloadFile } from '@/shared/lib/downloadFile';
import { cn } from '@/shared/lib/cn';

/** A file ready to be offered: its name, and its CSV text (without the byte order mark). */
export interface CsvFile {
  filename: string;
  text: string;
}

interface CsvDownloadButtonProps {
  /** What the file holds, said after the visible words: "of the daily activity". */
  context: string;
  /** Builds the file from what is on screen at the press, so it can never be older than the page. */
  build: () => CsvFile;
  /** Why the file cannot be offered now, or `null`. Said in words, and the press does nothing. */
  unavailableReason: string | null;
}

/**
 * "Download CSV" for a table the screen shows. It stays focusable while it cannot be used and says
 * why in a visible text the button is described by, so a keyboard or screen reader user is not left
 * guessing. A press builds the file, offers it, and says in a status that the download started.
 */
export default function CsvDownloadButton({
  context,
  build,
  unavailableReason,
}: CsvDownloadButtonProps) {
  const reasonId = useId();
  const [status, setStatus] = useState('');
  // A status belongs to the moment of the press, and to the figures of that moment: once the button
  // cannot be used (a refresh began) it is old, and it must not come back when the refresh is over.
  if (unavailableReason !== null && status !== '') setStatus('');

  function handleClick() {
    if (unavailableReason !== null) return;
    const file = build();
    downloadFile(csvBlob(file.text), file.filename);
    setStatus(`Download started: ${file.filename}`);
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={handleClick}
        aria-disabled={unavailableReason !== null || undefined}
        aria-describedby={unavailableReason !== null ? reasonId : undefined}
        aria-label={`Download CSV ${context}`}
        className={cn(
          'rounded border border-line-strong px-3 py-1.5 text-sm font-semibold text-fg',
          'hover:bg-raised aria-disabled:hover:bg-transparent',
          'aria-disabled:opacity-60 aria-disabled:cursor-not-allowed',
          'focus-visible:outline-2 focus-visible:outline-blue-500'
        )}
      >
        Download CSV
      </button>
      {unavailableReason !== null && (
        <p id={reasonId} className="text-xs text-fg-subtle">
          {unavailableReason}
        </p>
      )}
      <span role="status" className="sr-only">
        {status}
      </span>
    </div>
  );
}
