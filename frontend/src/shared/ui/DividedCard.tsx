import type { ReactNode } from 'react';

interface DividedCardProps {
  /** Id of the heading: the card is a named region. */
  headingId: string;
  title: string;
  /** A small mark next to the heading, such as who can see the card. */
  badge?: ReactNode;
  /** One line under the heading saying what the card shows. */
  description?: string;
  /** Controls of the screen, shown at the end of the heading row. */
  actions?: ReactNode;
  children: ReactNode;
}

/** A card whose heading and description are set apart from its content by a rule. */
export default function DividedCard({
  headingId,
  title,
  badge,
  description,
  actions,
  children,
}: DividedCardProps) {
  return (
    <section
      aria-labelledby={headingId}
      className="bg-surface rounded-xl border border-line overflow-hidden"
    >
      <header className="p-5 border-b border-line">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 id={headingId} className="text-fg font-semibold text-xl">
              {title}
            </h2>
            {badge}
          </div>
          {actions}
        </div>
        {description && <p className="text-fg-subtle text-sm mt-1">{description}</p>}
      </header>
      <div className="p-5 flex flex-col gap-4">{children}</div>
    </section>
  );
}
