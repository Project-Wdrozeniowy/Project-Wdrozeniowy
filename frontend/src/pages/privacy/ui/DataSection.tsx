import { useId } from 'react';
import type { ReactNode } from 'react';

interface DataSectionProps {
  title: string;
  children: ReactNode;
}

/** One card of the page, a landmark named by its heading. */
export default function DataSection({ title, children }: DataSectionProps) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="bg-surface rounded-xl p-5 flex flex-col gap-4 border border-line min-w-0"
    >
      <h2 id={titleId} className="text-fg font-semibold text-xl">
        {title}
      </h2>
      {children}
    </section>
  );
}
