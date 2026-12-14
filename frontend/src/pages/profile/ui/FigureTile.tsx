import type { ReactNode } from 'react';

interface FigureTileProps {
  label: string;
  /** A picture of what is counted; decorative, the label names the figure. */
  icon: ReactNode;
  children: ReactNode;
}

/** One figure of the Activity section: its name with a picture, and the value under it. */
export default function FigureTile({ label, icon, children }: FigureTileProps) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-raised p-4">
      <dt className="flex items-center gap-2 text-sm text-fg-muted">
        <span aria-hidden="true" className="shrink-0">
          {icon}
        </span>
        {label}
      </dt>
      <dd className="mt-1 wrap-anywhere text-2xl font-bold text-fg tabular-nums">{children}</dd>
    </div>
  );
}
