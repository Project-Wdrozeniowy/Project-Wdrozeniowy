import {
  COMPARISON_LOAD_ERROR,
  NOT_COLLECTED_TEXT,
  NOT_COMPARABLE_TEXT,
} from '@/pages/dashboard/config/dashboard.const';
import { signedDifference } from '@/pages/dashboard/lib/comparisonNumbers';
import { openingsComparison } from '@/pages/dashboard/lib/openingsView';
import type { PublicActivityComparisonQuery } from '@/shared/api/analytics/usePublicActivityComparison';
import { getLoadPhase } from '@/shared/lib/loadPhase';

interface ComparisonSummaryProps {
  comparison: PublicActivityComparisonQuery;
  /** What the figures cover: "All categories", "Category: Gaming" or "Uncategorized". */
  scopeText: string;
}

type OpeningsView = ReturnType<typeof openingsComparison>;

/** The openings in a line, as far as the coverage allows: nothing compared, nothing made up. */
function openingsSummary(view: OpeningsView | undefined): string {
  if (!view) return '';
  if (view.current.value === null) return NOT_COLLECTED_TEXT;
  const current = view.current.value.toLocaleString('en-US');
  if (view.comparable) {
    return `Current ${current} · Previous ${view.previous.value?.toLocaleString('en-US')} · Change ${signedDifference(view.change ?? 0)}`;
  }
  const since =
    view.current.coverage === 'PARTIAL' ? ` (counted from ${view.collectedFromDay} UTC)` : '';
  return `Current ${current}${since} · ${NOT_COMPARABLE_TEXT}`;
}

export default function ComparisonSummary({ comparison, scopeText }: ComparisonSummaryProps) {
  const phase = getLoadPhase(comparison);
  const data = comparison.data;
  const openings = data ? openingsComparison(data) : undefined;

  return (
    <section aria-label="Community activity" className="rounded-xl border border-line bg-surface">
      <h2 className="border-b border-line p-4 text-sm font-semibold text-fg">Community activity</h2>
      <div className="grid gap-2 p-4 text-xs">
        <p className="font-medium text-fg">{scopeText}</p>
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
            <div className="space-y-1 rounded-lg border border-line bg-page p-3">
              <dt className="text-sm font-semibold text-fg">Openings</dt>
              <dd className="wrap-anywhere text-fg-muted tabular-nums">
                {openingsSummary(openings)}
              </dd>
            </div>
          </dl>
        )}
      </div>
    </section>
  );
}
