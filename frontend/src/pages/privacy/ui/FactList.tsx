import type { ReactNode } from 'react';

export interface Fact {
  label: string;
  value: ReactNode;
  testId?: string;
}

interface FactListProps {
  facts: readonly Fact[];
}

/** Names and values; a long value wraps under its name on a narrow screen. */
export default function FactList({ facts }: FactListProps) {
  return (
    <dl className="flex flex-col divide-y divide-line text-sm">
      {facts.map(({ label, value, testId }) => (
        <div
          key={label}
          data-testid={testId}
          className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2"
        >
          <dt className="text-fg-subtle">{label}</dt>
          <dd className="text-fg font-semibold min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
