import { NOT_COLLECTED_TEXT, NOT_COMPARABLE_TEXT } from '@/pages/dashboard/config/dashboard.const';
import { openingsComparison } from '@/pages/dashboard/lib/openingsView';
import type { PublicActivityComparisonQuery } from '@/shared/api/analytics/usePublicActivityComparison';
import { ChartBarIcon } from '@/shared/ui/icons';
import { ComparisonDifference, ComparisonPercentage } from './ComparisonChange';
import StatCard from './StatCard';

interface OpeningsStatCardProps {
  comparison: PublicActivityComparisonQuery;
}

/**
 * The intentional openings of the window, against the one before it. A change and a percentage are
 * shown only when both windows were fully covered by the collection; otherwise the count stays
 * (with the day it is counted from) and nothing is compared. A window with no collection is "Not
 * collected", never 0.
 */
export default function OpeningsStatCard({ comparison }: OpeningsStatCardProps) {
  const view = comparison.data ? openingsComparison(comparison.data) : undefined;

  return (
    <StatCard
      label="Openings"
      icon={<ChartBarIcon />}
      value={view?.current.value ?? undefined}
      isPending={comparison.isPending}
      isError={false}
      unavailableText={NOT_COLLECTED_TEXT}
      comparison={
        view &&
        view.current.value !== null &&
        (view.comparable ? (
          <>
            <span className="text-fg-subtle">
              vs previous period: {view.previous.value?.toLocaleString('en-US')}
            </span>
            <ComparisonDifference value={view.change ?? 0} />
            <ComparisonPercentage value={view.changePercent} />
          </>
        ) : (
          <>
            <span className="text-fg-subtle">{NOT_COMPARABLE_TEXT} with the previous period</span>
            {view.current.coverage === 'PARTIAL' && (
              <span className="text-fg-subtle">Counted from {view.collectedFromDay} UTC</span>
            )}
          </>
        ))
      }
    />
  );
}
