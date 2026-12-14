import { useSearchParams } from 'react-router';
import {
  DASHBOARD_SUBTITLE,
  DASHBOARD_TITLE,
  INVALID_SCOPE_NOTICE,
  UNKNOWN_CATEGORY_NOTICE,
} from '@/pages/dashboard/config/dashboard.const';
import {
  parseDashboardFilters,
  resolveScope,
  scopeLabel,
  scopeParams,
  scopeValue,
  withScope,
} from '@/pages/dashboard/lib/dashboardFilters';
import { useDashboardCategories } from '@/shared/api/analytics/useDashboardCategories';
import { usePublicActivityComparison } from '@/shared/api/analytics/usePublicActivityComparison';
import Sidebar from '@/widgets/sidebar/Sidebar';
import CategorySelect from './CategorySelect';
import ChartsSection from './ChartsSection';
import PeriodSwitch from './PeriodSwitch';
import StatsSection from './StatsSection';
import TopPostsCard from './TopPostsCard';
import ComparisonSection from './ComparisonSection';
import ComparisonSummary from './ComparisonSummary';
import useDashboardScroll from '@/pages/dashboard/lib/useDashboardScroll';

/**
 * The public dashboard. Its whole selection lives in the address (`period`, `metric`, and
 * `categoryId` or `uncategorized=true`, the names of the API and of the forum's publication
 * filter), so a reload, a shared link and Back from a list the figures opened show the same view.
 * A change replaces the entry instead of adding one: Back leaves for where the reader came from.
 */
export default function DashboardPage() {
  const scrollRef = useDashboardScroll();
  const [params, setParams] = useSearchParams();
  const filters = parseDashboardFilters(params);
  const categories = useDashboardCategories();
  const { period, metric } = filters;
  const { scope, unknown } = resolveScope(filters.scope, categories.data);
  const scopeText = scopeLabel(scope, categories.data);
  const categoryName =
    scope.kind === 'category'
      ? categories.data?.find((category) => category.id === scope.categoryId)?.name
      : undefined;
  // A category of the address is checked against the list first: asking the API for one that is not
  // there would only bring a 404. If the list itself cannot be loaded, the API decides.
  const settled = filters.scope.kind !== 'category' || !categories.isPending;
  const comparison = usePublicActivityComparison(period, scopeParams(scope), settled);

  function update(change: (next: URLSearchParams) => URLSearchParams) {
    setParams((previous) => change(new URLSearchParams(previous)), {
      replace: true,
      preventScrollReset: true,
    });
  }
  function changeSetting(key: string, value: string) {
    update((next) => {
      next.set(key, value);
      return next;
    });
  }
  const notice = filters.invalidScope
    ? INVALID_SCOPE_NOTICE
    : unknown
      ? UNKNOWN_CATEGORY_NOTICE
      : null;

  return (
    <div ref={scrollRef} className="flex flex-col gap-6">
      <div>
        <h1 className="text-fg font-bold text-3xl">{DASHBOARD_TITLE}</h1>
        <p className="text-fg-subtle text-base mt-1">{DASHBOARD_SUBTITLE}</p>
      </div>

      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <PeriodSwitch value={period} onChange={(value) => changeSetting('period', value)} />
        <CategorySelect
          value={scopeValue(scope)}
          categories={categories.data}
          selectedCategoryId={scope.kind === 'category' ? scope.categoryId : null}
          onChange={(value) => update((next) => withScope(next, value))}
          loadFailed={categories.isError}
          retrying={categories.isFetching}
          onRetry={() => categories.refetch()}
        />
      </div>
      {notice && (
        <p role="status" className="text-sm text-fg-muted">
          {notice}
        </p>
      )}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1">
          <StatsSection comparison={comparison} scopeText={scopeText} />
          <ComparisonSection comparison={comparison} scopeText={scopeText} />
        </div>
        <Sidebar
          className="w-full min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1"
          communityActivity={<ComparisonSummary comparison={comparison} scopeText={scopeText} />}
        />
        <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-2">
          <ChartsSection
            period={period}
            metricId={metric}
            scope={scope}
            enabled={settled}
            scopeText={scopeText}
            categoryName={categoryName}
            onMetricChange={(value) => changeSetting('metric', value)}
            activityTableOpen={params.get('activityTable') === '1'}
            onActivityTableOpenChange={(open) => changeSetting('activityTable', open ? '1' : '0')}
            categoryTableOpen={params.get('categoryTable') === '1'}
            onCategoryTableOpenChange={(open) => changeSetting('categoryTable', open ? '1' : '0')}
          />
          <TopPostsCard period={period} scopeFiltered={scope.kind !== 'all'} />
        </div>
      </div>
    </div>
  );
}
