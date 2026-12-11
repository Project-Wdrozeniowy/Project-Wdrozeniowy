import { useRef } from 'react';
import { COMPARISON_LOAD_ERROR } from '@/pages/dashboard/config/dashboard.const';
import type { PublicActivityComparisonQuery } from '@/shared/api/analytics/usePublicActivityComparison';
import { getLoadPhase } from '@/shared/lib/loadPhase';
import { CommentIcon, PostIcon } from '@/shared/ui/icons';
import { useStore } from '@/store';
import { ComparisonDifference, ComparisonPercentage } from './ComparisonChange';
import ComparisonError from './ComparisonError';
import OwnStatCards from './OwnStatCards';
import StatCard from './StatCard';

interface StatsSectionProps {
  comparison: PublicActivityComparisonQuery;
}

export default function StatsSection({ comparison }: StatsSectionProps) {
  const isAuthenticated = useStore((state) => state.isAuthenticated);
  const heading = useRef<HTMLHeadingElement>(null);
  const phase = getLoadPhase(comparison);
  const publicCards = [
    { label: 'Posts', icon: <PostIcon />, metric: comparison.data?.posts },
    { label: 'Comments', icon: <CommentIcon />, metric: comparison.data?.comments },
  ];

  return (
    <section aria-label="Key figures" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <h2 tabIndex={-1} ref={heading} className="sr-only focus:not-sr-only sm:col-span-2">
        Key figures
      </h2>
      {phase === 'failed' || phase === 'retrying' ? (
        <div className="rounded-xl border border-line bg-surface p-3 sm:col-span-2">
          <ComparisonError
            comparison={comparison}
            heading={heading}
            message={COMPARISON_LOAD_ERROR}
            announce={false}
          />
        </div>
      ) : (
        publicCards.map(({ label, icon, metric }) => (
          <StatCard
            key={label}
            label={label}
            icon={icon}
            value={metric?.current}
            isPending={comparison.isPending}
            isError={false}
            comparison={
              metric && (
                <>
                  <span className="text-fg-subtle">
                    vs previous period: {metric.previous.toLocaleString('en-US')}
                  </span>
                  <span className="rounded-full bg-raised px-2 py-0.5 text-xs text-fg-muted">
                    partial day
                  </span>
                  <ComparisonDifference value={metric.change} />
                  <ComparisonPercentage value={metric.changePercent} />
                </>
              )
            }
          />
        ))
      )}
      {isAuthenticated && <OwnStatCards />}
    </section>
  );
}
