import { useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { GIF_RESULTS_LABEL, gifResultOptionLabel } from '@/shared/constants/gifPicker.const';
import type { GifResult } from '@/shared/lib/gifProvider';
import { cn } from '@/shared/lib/cn';

interface GifResultGridProps {
  results: GifResult[];
  onSelect: (result: GifResult) => void;
}

/** The columns the grid has right now: the CSS decides (fewer on a phone), the keys follow it. */
function columnsOf(grid: HTMLElement | null): number {
  const columns = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : 1;
  return Math.max(1, columns);
}

/**
 * The results as one list box: one Tab stop, arrows move (up and down by a row), Home and End go
 * to the start and the end of the row, Enter or Space selects. The grid shows stills, so it never
 * moves while it is read.
 */
export default function GifResultGrid({ results, onSelect }: GifResultGridProps) {
  const grid = useRef<HTMLDivElement>(null);
  const options = useRef<(HTMLButtonElement | null)[]>([]);
  const [current, setCurrent] = useState(0);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const columns = columnsOf(grid.current);
    const last = results.length - 1;
    const rowStart = current - (current % columns);
    const targets: Record<string, number> = {
      ArrowRight: Math.min(current + 1, last),
      ArrowLeft: Math.max(current - 1, 0),
      ArrowDown: Math.min(current + columns, last),
      ArrowUp: Math.max(current - columns, 0),
      Home: rowStart,
      End: Math.min(rowStart + columns - 1, last),
    };
    const target = targets[event.key];
    if (target === undefined) return;
    event.preventDefault();
    options.current[target]?.focus();
  }

  return (
    <div
      ref={grid}
      role="listbox"
      aria-label={GIF_RESULTS_LABEL}
      onKeyDown={handleKeyDown}
      className="grid grid-cols-2 gap-2 sm:grid-cols-3"
    >
      {results.map((result, index) => (
        <button
          key={result.id}
          ref={(node) => {
            options.current[index] = node;
          }}
          type="button"
          role="option"
          aria-selected={false}
          aria-label={gifResultOptionLabel(result.title)}
          tabIndex={index === current ? 0 : -1}
          onFocus={() => setCurrent(index)}
          onClick={() => onSelect(result)}
          className={cn(
            'block aspect-square overflow-hidden rounded-lg bg-raised',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500',
            'hover:ring-2 hover:ring-blue-500/40'
          )}
        >
          <img
            src={result.stillUrl}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="size-full object-cover"
          />
        </button>
      ))}
    </div>
  );
}
