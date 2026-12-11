import { COMPARISON_LOAD_ERROR } from '@/pages/dashboard/config/dashboard.const';
import { signedDifference } from '@/pages/dashboard/lib/comparisonNumbers';
import type { PublicActivityComparisonQuery } from '@/shared/api/analytics/usePublicActivityComparison';
import { getLoadPhase } from '@/shared/lib/loadPhase';

interface ComparisonSummaryProps {
  comparison: PublicActivityComparisonQuery;
}

export default function ComparisonSummary({ comparison }: ComparisonSummaryProps) {
  const phase = getLoadPhase(comparison);
  const data = comparison.data;

  return (
    <section aria-label="Community activity" className="rounded-xl border border-line bg-surface">
      <h2 className="border-b border-line p-4 text-sm font-semibold text-fg">Community activity</h2>
      <div className="grid gap-2 p-4 text-xs">
        {(phase === 'failed' || phase === 'retrying') && (
          <p className="text-danger">{COMPARISON_LOAD_ERROR}</p>
        )}
        {phase === 'loading' && (
          <div aria-hidden="true" className="grid gap-2">
            <div className="h-10 animate-pulse rounded-lg bg-raised" />
            <div className="h-10 animate-pulse rounded-lg bg-raised" />
          </div>
        )}
        {data && (
          <dl className="grid gap-2">
            {[
              { name: 'Posts', metric: data.posts },
              { name: 'Comments', metric: data.comments },
            ].map(({ name, metric }) => (
              <div key={name} className="space-y-1 rounded-lg border border-line bg-page p-3">
                <dt className="text-sm font-semibold text-fg">{name}</dt>
                <dd className="wrap-anywhere text-fg-muted tabular-nums">
                  Current {metric.current.toLocaleString('en-US')} · Previous{' '}
                  {metric.previous.toLocaleString('en-US')} · Change{' '}
                  {signedDifference(metric.change)}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </section>
  );
}
