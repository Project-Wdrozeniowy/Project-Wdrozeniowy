import { useSearchParams } from 'react-router';
import { DASHBOARD_SUBTITLE, DASHBOARD_TITLE } from '@/pages/dashboard/config/dashboard.const';
import {
  DEFAULT_ANALYTICS_PERIOD,
  type AnalyticsPeriod,
} from '@/shared/api/analytics/analytics.const';
import { usePublicActivityComparison } from '@/shared/api/analytics/usePublicActivityComparison';
import Sidebar from '@/widgets/sidebar/Sidebar';
import ChartsSection from './ChartsSection';
import PeriodSwitch from './PeriodSwitch';
import StatsSection from './StatsSection';
import TopPostsCard from './TopPostsCard';
import ComparisonSection from './ComparisonSection';
import ComparisonSummary from './ComparisonSummary';
import useDashboardScroll from '@/pages/dashboard/lib/useDashboardScroll';

export default function DashboardPage() {
  const scrollRef = useDashboardScroll();
  const [params, setParams] = useSearchParams();
  const period: AnalyticsPeriod = params.get('period') === '30d' ? '30d' : DEFAULT_ANALYTICS_PERIOD;
  const metricId = params.get('metric') === 'comments' ? 'comments' : 'posts';
  const comparison = usePublicActivityComparison(period);
  function changeSetting(key: string, value: string) {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.set(key, value);
        return next;
      },
      { replace: true, preventScrollReset: true }
    );
  }

  return (
    <div ref={scrollRef} className="flex flex-col gap-6">
      <div>
        <h1 className="text-fg font-bold text-3xl">{DASHBOARD_TITLE}</h1>
        <p className="text-fg-subtle text-base mt-1">{DASHBOARD_SUBTITLE}</p>
      </div>

      <PeriodSwitch value={period} onChange={(value) => changeSetting('period', value)} />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1">
          <StatsSection comparison={comparison} />
          <ComparisonSection comparison={comparison} />
        </div>
        <Sidebar
          className="w-full min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1"
          communityActivity={<ComparisonSummary comparison={comparison} />}
        />
        <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-2">
          <ChartsSection
            period={period}
            metricId={metricId}
            onMetricChange={(value) => changeSetting('metric', value)}
            activityTableOpen={params.get('activityTable') === '1'}
            onActivityTableOpenChange={(open) => changeSetting('activityTable', open ? '1' : '0')}
            categoryTableOpen={params.get('categoryTable') === '1'}
            onCategoryTableOpenChange={(open) => changeSetting('categoryTable', open ? '1' : '0')}
          />
          <TopPostsCard period={period} />
        </div>
      </div>
    </div>
  );
}
