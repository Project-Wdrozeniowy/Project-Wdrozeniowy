import { dayPublicationsHref, type PublicationScope } from '@/features/publication-drilldown';
import {
  ACTIVITY_CHART_DESCRIPTION,
  ACTIVITY_CHART_TITLE,
  CSV_ACTIVITY_CONTEXT,
  NO_ACTIVITY_TEXT,
  OPENINGS_MEASURED_SUFFIX,
  VISIBILITY_NOTE,
} from '@/pages/dashboard/config/dashboard.const';
import type { DashboardScope } from '@/pages/dashboard/lib/dashboardFilters';
import { scopeParams } from '@/pages/dashboard/lib/dashboardFilters';
import { openingsNote } from '@/pages/dashboard/lib/openingsView';
import { activityCsv, exportBlockedReason } from '@/pages/dashboard/lib/csvExport';
import { activityMetrics, countLabel } from '@/pages/dashboard/lib/dashboardView';
import {
  ANALYTICS_PERIOD_LABELS,
  type AnalyticsPeriod,
} from '@/shared/api/analytics/analytics.const';
import { usePublicActivity } from '@/shared/api/analytics/usePublicActivity';
import { getLoadPhase } from '@/shared/lib/loadPhase';
import CsvDownloadButton from '@/shared/ui/CsvDownloadButton';
import { ActivityChart } from '@/widgets/activity-chart';
import CategoryDistributionCard from './CategoryDistributionCard';
import RefreshFailedNotice from './RefreshFailedNotice';
import WindowMeta from './WindowMeta';

interface ChartsSectionProps {
  period: AnalyticsPeriod;
  metricId: string;
  /** The posts the daily figures cover. The category shares and the top posts stay platform-wide. */
  scope: DashboardScope;
  /** The selection is settled: the daily figures may be asked for. */
  enabled: boolean;
  /** What the figures cover, in words: "All categories", "Category: Gaming", "Uncategorized". */
  scopeText: string;
  /** The name of the selected category, when the list of categories knows it. */
  categoryName?: string;
  onMetricChange: (metric: string) => void;
  activityTableOpen: boolean;
  onActivityTableOpenChange: (open: boolean) => void;
  categoryTableOpen: boolean;
  onCategoryTableOpenChange: (open: boolean) => void;
}

export default function ChartsSection({
  period,
  metricId,
  scope,
  enabled,
  scopeText,
  categoryName,
  onMetricChange,
  activityTableOpen,
  onActivityTableOpenChange,
  categoryTableOpen,
  onCategoryTableOpenChange,
}: ChartsSectionProps) {
  const activity = usePublicActivity(period, scopeParams(scope), enabled);
  const data = activity.data;
  // A day link opens the forum with the same day and the same category, so the list matches the figure.
  const publicationScope: PublicationScope =
    scope.kind === 'category'
      ? { categoryId: scope.categoryId, categoryName }
      : scope.kind === 'uncategorized'
        ? { uncategorized: true }
        : {};
  const inCategory =
    scope.kind === 'category'
      ? ` in ${categoryName ?? `category ${scope.categoryId}`}`
      : scope.kind === 'uncategorized'
        ? ' without a category'
        : '';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 items-start gap-4 min-w-0">
      <ActivityChart
        title={ACTIVITY_CHART_TITLE}
        description={ACTIVITY_CHART_DESCRIPTION}
        metrics={activityMetrics(data)}
        kind="bar"
        metricId={metricId}
        onMetricChange={onMetricChange}
        tableOpen={activityTableOpen}
        onTableOpenChange={onActivityTableOpenChange}
        pointLinks={
          metricId === 'posts' && data
            ? Object.fromEntries(
                data.days.map((day) => [
                  day.date,
                  {
                    href: dayPublicationsHref(day.date, publicationScope),
                    label: `Open ${countLabel(day.posts, 'post', 'posts')}${inCategory} on ${new Date(`${day.date}T00:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })}, UTC`,
                  },
                ])
              )
            : undefined
        }
        periodLabel={
          scope.kind === 'all'
            ? ANALYTICS_PERIOD_LABELS[period]
            : `${ANALYTICS_PERIOD_LABELS[period]}, ${scopeText}`
        }
        phase={getLoadPhase(activity)}
        onRetry={() => activity.refetch()}
        emptyText={NO_ACTIVITY_TEXT}
        missingNote={data && metricId === 'openings' ? openingsNote(data) : undefined}
        tableActions={
          data && (
            <CsvDownloadButton
              context={CSV_ACTIVITY_CONTEXT}
              build={() => activityCsv(data, scopeText)}
              unavailableReason={exportBlockedReason(activity)}
            />
          )
        }
        meta={
          data && (
            <>
              <p className="font-medium text-fg">{scopeText}</p>
              <p className="font-medium text-fg">
                {countLabel(data.totalPosts, 'public post', 'public posts')} and{' '}
                {countLabel(data.totalComments, 'comment', 'comments')} in this window
              </p>
              {metricId === 'openings' && (
                <p className="font-medium text-fg">
                  {countLabel(data.totalOpenings, 'opening', 'openings')} {OPENINGS_MEASURED_SUFFIX}
                </p>
              )}
              <p>{VISIBILITY_NOTE}</p>
              <WindowMeta
                windowStart={data.windowStart}
                windowEnd={data.windowEnd}
                generatedAt={data.generatedAt}
              />
              {activity.isRefetchError && (
                <RefreshFailedNotice
                  what="the activity chart"
                  retrying={activity.isFetching}
                  onRetry={() => activity.refetch()}
                />
              )}
            </>
          )
        }
      />
      <CategoryDistributionCard
        period={period}
        scopeFiltered={scope.kind !== 'all'}
        tableOpen={categoryTableOpen}
        onTableOpenChange={onCategoryTableOpenChange}
      />
    </div>
  );
}
