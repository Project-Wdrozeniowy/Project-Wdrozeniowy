import { useRef, type RefObject } from 'react';
import type { PublicActivityComparisonQuery } from '@/shared/api/analytics/usePublicActivityComparison';
import RetryButton from '@/shared/ui/RetryButton';

interface ComparisonErrorProps {
  comparison: PublicActivityComparisonQuery;
  heading: RefObject<HTMLHeadingElement | null>;
  message: string;
  stale?: boolean;
  announce?: boolean;
}

export default function ComparisonError({
  comparison,
  heading,
  message,
  stale,
  announce = true,
}: ComparisonErrorProps) {
  const container = useRef<HTMLDivElement>(null);
  const role = stale ? 'status' : 'alert';

  async function retry() {
    const active = document.activeElement;
    const hadFocus = container.current?.contains(active);
    const result = await comparison.refetch({ cancelRefetch: false });
    if (
      result.isSuccess &&
      hadFocus &&
      (document.activeElement === active || document.activeElement === document.body)
    ) {
      heading.current?.focus({ preventScroll: true });
    }
  }

  return (
    <div
      ref={container}
      className="flex flex-col items-start gap-2 rounded-lg border border-line p-3 text-xs"
    >
      <p role={announce ? role : undefined} className={stale ? 'text-fg-muted' : 'text-danger'}>
        {message}
      </p>
      <RetryButton
        variant="outline"
        retrying={comparison.isFetching}
        status={announce}
        onRetry={retry}
      />
    </div>
  );
}
