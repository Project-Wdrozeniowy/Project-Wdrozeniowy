import { useId, useState } from 'react';
import {
  GIF_BACK_LABEL,
  GIF_CANCEL_LABEL,
  GIF_DESCRIPTION_HINT,
  GIF_DESCRIPTION_LABEL,
  GIF_FALLBACK_ALT,
  GIF_INSERT_LABEL,
  GIF_PAUSE_LABEL,
  GIF_PLAY_LABEL,
} from '@/shared/constants/gifPicker.const';
import type { GifResult } from '@/shared/lib/gifProvider';
import { usePrefersReducedMotion } from '@/shared/lib/usePrefersReducedMotion';

interface GifDetailProps {
  result: GifResult;
  onBack: () => void;
  onCancel: () => void;
  onInsert: (description: string, url: string) => void;
}

const BUTTON =
  'rounded border border-line bg-surface px-3 py-1.5 text-sm font-semibold text-fg hover:bg-raised focus-visible:outline-2 focus-visible:outline-blue-500';

/**
 * The chosen GIF, larger, with its description for the alt text. It moves unless the person asked
 * for less motion; either way it can be paused and played.
 */
export default function GifDetail({ result, onBack, onCancel, onInsert }: GifDetailProps) {
  const descriptionId = useId();
  const hintId = useId();
  const reduced = usePrefersReducedMotion();
  // null: follow the system setting; a person's own choice wins.
  const [chosen, setChosen] = useState<boolean | null>(null);
  const playing = chosen ?? !reduced;
  const [description, setDescription] = useState(result.title);

  return (
    <div className="flex flex-col gap-3">
      <div className="relative flex justify-center rounded-lg bg-raised p-2">
        <img
          src={playing ? result.previewUrl : result.stillUrl}
          alt=""
          referrerPolicy="no-referrer"
          className="max-h-60 max-w-full rounded"
        />
        <button
          type="button"
          onClick={() => setChosen(!playing)}
          className={`${BUTTON} absolute bottom-3 right-3`}
        >
          {playing ? GIF_PAUSE_LABEL : GIF_PLAY_LABEL}
        </button>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={descriptionId} className="text-sm font-semibold text-fg">
          {GIF_DESCRIPTION_LABEL}
        </label>
        <input
          id={descriptionId}
          type="text"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          aria-describedby={hintId}
          className="input"
        />
        <p id={hintId} className="text-xs text-fg-subtle">
          {GIF_DESCRIPTION_HINT}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={onBack} className={BUTTON}>
          {GIF_BACK_LABEL}
        </button>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className={BUTTON}>
            {GIF_CANCEL_LABEL}
          </button>
          <button
            type="button"
            onClick={() =>
              onInsert(description.trim() || result.title || GIF_FALLBACK_ALT, result.url)
            }
            className="rounded bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
          >
            {GIF_INSERT_LABEL}
          </button>
        </div>
      </div>
    </div>
  );
}
