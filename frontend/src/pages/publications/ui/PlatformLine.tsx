import { Link } from 'react-router';
import {
  FOCUS_CLASS,
  PLATFORM_ERROR_TEXT,
  PLATFORM_INTRO,
  PLATFORM_LABEL,
  PLATFORM_LINK_TEXT,
  PLATFORM_REFRESH_ERROR_TEXT,
} from '@/pages/publications/config/publications.const';
import { useFocusAfterRetry } from '@/pages/publications/lib/useFocusAfterRetry';
import { countText } from '@/pages/publications/lib/publicationsView';
import type { AnalyticsPeriod } from '@/shared/api/analytics/analytics.const';
import { usePublicActivityComparison } from '@/shared/api/analytics/usePublicActivityComparison';
import { cn } from '@/shared/lib/cn';
import { getLoadPhase } from '@/shared/lib/loadPhase';
import PanelError from '@/shared/ui/PanelError';

interface PlatformLineProps {
  period: AnalyticsPeriod;
}

/** What the whole platform did in the same window: public totals, with no claim about causes. */
export default function PlatformLine({ period }: PlatformLineProps) {
  const query = usePublicActivityComparison(period);
  const phase = getLoadPhase(query);
  const data = query.data;
  const openings = data?.openings.current;
  const { sectionRef, retry } = useFocusAfterRetry(
    query.isSuccess && !query.isFetching,
    query.refetch
  );

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-label={PLATFORM_LABEL}
      className={cn('rounded text-sm text-fg-subtle', FOCUS_CLASS)}
    >
      {phase === 'failed' || phase === 'retrying' ? (
        <PanelError message={PLATFORM_ERROR_TEXT} onRetry={retry} retrying={phase === 'retrying'} />
      ) : data ? (
        <div className="flex flex-col gap-2">
          <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span>{PLATFORM_INTRO}</span>
            <span className="text-fg">
              {countText(data.posts.current)} posts · {countText(data.comments.current)} comments ·{' '}
              {openings === null || openings === undefined
                ? 'openings not collected'
                : `${countText(openings)} openings`}
            </span>
            <Link
              to={`/dashboard?period=${period}`}
              className={cn('rounded font-semibold text-accent', FOCUS_CLASS)}
            >
              {PLATFORM_LINK_TEXT}
            </Link>
          </p>
          {query.isRefetchError && (
            <PanelError
              message={PLATFORM_REFRESH_ERROR_TEXT}
              onRetry={retry}
              retrying={query.isFetching}
            />
          )}
        </div>
      ) : (
        <div role="status" aria-label="Loading platform totals">
          <span className="block h-4 rounded bg-raised animate-pulse" />
        </div>
      )}
    </section>
  );
}
