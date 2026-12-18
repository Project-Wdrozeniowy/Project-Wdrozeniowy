import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import {
  GIF_CANCEL_LABEL,
  GIF_CLOSE_LABEL,
  GIF_EMPTY_TEXT,
  GIF_FAILED_TEXT,
  GIF_LOADING_TEXT,
  GIF_PICKER_HINT,
  GIF_PICKER_TITLE,
  GIF_RESULTS_HEADING,
  GIF_RETRY_LABEL,
  GIF_SEARCH_DELAY_MS,
  GIF_SEARCH_LABEL,
  GIF_SEARCH_PLACEHOLDER,
  GIF_STALE_MS,
  GIF_TRENDING_HEADING,
  GIF_UNAVAILABLE_TEXT,
  gifResultCount,
} from '@/shared/constants/gifPicker.const';
import { GifProviderError } from '@/shared/lib/gifProvider';
import type { GifProvider, GifResult } from '@/shared/lib/gifProvider';
import { useDebouncedValue } from '@/shared/lib/useDebouncedValue';
import GifDetail from '@/shared/ui/GifDetail';
import GifResultGrid from '@/shared/ui/GifResultGrid';

interface GifPickerProps {
  provider: GifProvider;
  /** The GIF is chosen: its description and its address. The text is the caller's to change. */
  onInsert: (description: string, url: string) => void;
  /** Closed without inserting: Cancel, Close or Escape. The draft has not been touched. */
  onCancel: () => void;
}

const BUTTON =
  'rounded border border-line bg-surface px-3 py-1.5 text-sm font-semibold text-fg hover:bg-raised focus-visible:outline-2 focus-visible:outline-blue-500';

/**
 * Search, choose and insert a GIF, next to the editor and not over it. It asks the provider only
 * for what is typed. Escape closes only this panel; a failure of the provider is said in the panel
 * and never touches the draft.
 */
export default function GifPicker({ provider, onInsert, onCancel }: GifPickerProps) {
  const titleId = useId();
  const searchId = useId();
  const search = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<GifResult | null>(null);
  const query = useDebouncedValue(text.trim(), GIF_SEARCH_DELAY_MS);

  const results = useQuery({
    queryKey: ['gifs', provider.name, query],
    queryFn: ({ signal }) => provider.search(query, signal),
    staleTime: GIF_STALE_MS,
    retry: false,
  });

  // Opening puts the cursor in the search box.
  useEffect(() => {
    search.current?.focus();
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Escape') return;
    // Only the panel closes: the dialog around the editor stays open.
    event.stopPropagation();
    onCancel();
  }

  const unavailable =
    results.error instanceof GifProviderError && results.error.kind === 'unavailable';
  const list = results.data ?? [];

  return (
    <div
      role="dialog"
      aria-labelledby={titleId}
      onKeyDown={handleKeyDown}
      className="flex max-h-[80vh] flex-col rounded-xl border border-line bg-surface shadow-2xl"
    >
      <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
        <div>
          <h3 id={titleId} className="text-base font-semibold text-fg">
            {GIF_PICKER_TITLE}
          </h3>
          <p className="text-xs text-fg-subtle">{GIF_PICKER_HINT}</p>
        </div>
        <button type="button" onClick={onCancel} aria-label={GIF_CLOSE_LABEL} className={BUTTON}>
          ✕
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
        {chosen ? (
          <GifDetail
            result={chosen}
            onBack={() => setChosen(null)}
            onCancel={onCancel}
            onInsert={onInsert}
          />
        ) : (
          <>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={searchId} className="text-sm font-semibold text-fg">
                {GIF_SEARCH_LABEL}
              </label>
              <input
                ref={search}
                id={searchId}
                type="search"
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder={GIF_SEARCH_PLACEHOLDER}
                autoComplete="off"
                className="input"
              />
            </div>

            {unavailable ? (
              <p role="alert" className="text-sm text-fg">
                {GIF_UNAVAILABLE_TEXT}
              </p>
            ) : results.isError ? (
              <div role="alert" className="flex flex-col items-start gap-2 text-sm text-fg">
                <p>{GIF_FAILED_TEXT}</p>
                <button type="button" onClick={() => void results.refetch()} className={BUTTON}>
                  {GIF_RETRY_LABEL}
                </button>
              </div>
            ) : results.isPending ? (
              <p role="status" className="text-sm text-fg-subtle">
                {GIF_LOADING_TEXT}
              </p>
            ) : list.length === 0 ? (
              <p role="status" className="text-sm font-semibold text-fg">
                {GIF_EMPTY_TEXT(query)}
              </p>
            ) : (
              <>
                <p className="text-sm font-semibold text-fg">
                  {query ? GIF_RESULTS_HEADING : GIF_TRENDING_HEADING} ·{' '}
                  {gifResultCount(list.length)}
                </p>
                <p role="status" className="sr-only">
                  {gifResultCount(list.length)}
                </p>
                <GifResultGrid key={query} results={list} onSelect={setChosen} />
              </>
            )}
          </>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3">
        <p className="text-xs text-fg-subtle">{provider.attribution}</p>
        {!chosen && (
          <button type="button" onClick={onCancel} className={BUTTON}>
            {GIF_CANCEL_LABEL}
          </button>
        )}
      </div>
    </div>
  );
}
