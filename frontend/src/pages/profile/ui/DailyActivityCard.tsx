import { useSearchParams } from 'react-router';
import {
  ACTIVITY_METRIC_PARAM,
  ACTIVITY_PERIOD_PARAM,
  ACTIVITY_PERIOD_SWITCH_LABEL,
  ACTIVITY_TABLE_PARAM,
  DAILY_ACTIVITY_DESCRIPTION,
  DAILY_ACTIVITY_EMPTY_TEXT,
  DAILY_ACTIVITY_ERROR_TEXT,
  DAILY_ACTIVITY_TITLE,
  PROFILE_ACTIVITY_PERIODS,
} from '@/pages/profile/config/profileActivity.const';
import {
  historyStartText,
  myActivityMetrics,
  parseActivityPeriod,
} from '@/pages/profile/lib/myActivity';
import { useMyActivityTrend } from '@/shared/api/analytics/useMyActivityTrend';
import { getLoadPhase } from '@/shared/lib/loadPhase';
import ChoiceSwitch from '@/shared/ui/ChoiceSwitch';
import { ActivityChart } from '@/widgets/activity-chart';
import DailyActivityMeta from './DailyActivityMeta';
import OnlyYouBadge from './OnlyYouBadge';

const periodOptions = PROFILE_ACTIVITY_PERIODS.map(({ id, label }) => ({ id, label }));

/**
 * The owner's own posts and comments per UTC day (PWDRZ-209), as a chart and a table. The window,
 * the metric and the table are kept in the address, so a reload and a shared link show the same
 * view. The days before the account's history are "Not measured", never zero.
 */
export default function DailyActivityCard() {
  const [params, setParams] = useSearchParams();
  const period = parseActivityPeriod(params.get(ACTIVITY_PERIOD_PARAM));
  const metricId = params.get(ACTIVITY_METRIC_PARAM) === 'comments' ? 'comments' : 'posts';
  const query = useMyActivityTrend(period);
  const trend = query.data;
  const periodSummary = PROFILE_ACTIVITY_PERIODS.find(({ id }) => id === period)!.summary;

  function change(key: string, value: string) {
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
    <ActivityChart
      divided
      kind="bar"
      tableDateStyle="iso"
      legend="marks"
      title={DAILY_ACTIVITY_TITLE}
      description={DAILY_ACTIVITY_DESCRIPTION}
      badge={<OnlyYouBadge />}
      controls={
        <ChoiceSwitch
          legend={ACTIVITY_PERIOD_SWITCH_LABEL}
          options={periodOptions}
          value={period}
          onChange={(value) => change(ACTIVITY_PERIOD_PARAM, value)}
        />
      }
      metrics={myActivityMetrics(trend)}
      metricId={metricId}
      onMetricChange={(value) => change(ACTIVITY_METRIC_PARAM, value)}
      tableOpen={params.get(ACTIVITY_TABLE_PARAM) === '1'}
      onTableOpenChange={(open) => change(ACTIVITY_TABLE_PARAM, open ? '1' : '0')}
      periodLabel={periodSummary}
      phase={getLoadPhase(query)}
      onRetry={() => query.refetch()}
      emptyText={DAILY_ACTIVITY_EMPTY_TEXT}
      errorText={DAILY_ACTIVITY_ERROR_TEXT}
      missingNote={trend && historyStartText(trend.collectedFrom)}
      meta={
        trend && (
          <DailyActivityMeta
            trend={trend}
            refreshFailed={query.isRefetchError}
            retrying={query.isFetching}
            onRetry={() => query.refetch()}
          />
        )
      }
    />
  );
}
