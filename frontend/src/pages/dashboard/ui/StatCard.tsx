import { UNAVAILABLE_TEXT } from '@/pages/dashboard/config/dashboard.const';
import type { ReactNode } from 'react';

interface StatCardProps {
  label: string;
  /** The picture of what the card counts; decorative, the label names the card. */
  icon: ReactNode;
  /** What the number counts, e.g. "Last 7 days". */
  caption?: string;
  value: number | undefined;
  comparison?: ReactNode;
  isPending: boolean;
  isError: boolean;
  /** What stands in place of a value that does not exist; "Not available" unless said otherwise. */
  unavailableText?: string;
}

export default function StatCard({
  label,
  icon,
  caption,
  value,
  comparison,
  isPending,
  isError,
  unavailableText = UNAVAILABLE_TEXT,
}: StatCardProps) {
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 rounded-xl border border-line bg-surface p-5">
      <div className="flex flex-col gap-1 min-w-0">
        <span className="text-fg-subtle text-sm">{label}</span>
        {isPending ? (
          <span
            role="status"
            aria-label={`Loading ${label}`}
            aria-busy="true"
            className="h-9 w-20 bg-raised rounded animate-pulse"
          />
        ) : isError || value === undefined ? (
          <span className="text-fg-subtle text-base py-1.5">{unavailableText}</span>
        ) : (
          <span className="wrap-anywhere text-3xl font-bold text-fg tabular-nums">
            {value.toLocaleString('en-US')}
          </span>
        )}
        {caption && <span className="text-xs text-fg-subtle">{caption}</span>}
      </div>
      <div
        aria-hidden="true"
        className="flex size-9 items-center justify-center rounded-full bg-blue-500/15 text-accent"
      >
        {icon}
      </div>
      {comparison && (
        <div className="col-span-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg wrap-anywhere tabular-nums">
          {comparison}
        </div>
      )}
    </div>
  );
}
