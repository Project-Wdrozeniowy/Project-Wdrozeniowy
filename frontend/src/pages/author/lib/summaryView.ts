import {
  ANALYTICS_PERIODS,
  DEFAULT_ANALYTICS_PERIOD,
  type AnalyticsPeriod,
} from '@/shared/api/analytics/analytics.const';

/** The address parameter that holds the chosen period, so a reload and a shared link keep it. */
export const SUMMARY_PERIOD_PARAM = 'period';

/** The period of the address; anything the API does not offer is the default, seven days. */
export function parseSummaryPeriod(params: URLSearchParams): AnalyticsPeriod {
  const value = params.get(SUMMARY_PERIOD_PARAM);
  return ANALYTICS_PERIODS.find((period) => period === value) ?? DEFAULT_ANALYTICS_PERIOD;
}

/** The parameters with the chosen period; the default period leaves no parameter. */
export function withSummaryPeriod(params: URLSearchParams, period: AnalyticsPeriod) {
  const next = new URLSearchParams(params);
  if (period === DEFAULT_ANALYTICS_PERIOD) next.delete(SUMMARY_PERIOD_PARAM);
  else next.set(SUMMARY_PERIOD_PARAM, period);
  return next;
}

const dayFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const timeFormat = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'UTC',
});
const MIDNIGHT = 24 * 60 * 60 * 1000;

/**
 * The window in words, all UTC as the API gives it: the period starts at the UTC midnight of its
 * first day and ends, not included, when the summary was made, so today is a partial day. A window
 * that ends exactly at midnight has no partial day: its last day is the one before.
 */
export function summaryWindowText(window: { windowStart: string; windowEnd: string }): string {
  const start = new Date(window.windowStart);
  const end = new Date(window.windowEnd);
  const atMidnight = end.getTime() % MIDNIGHT === 0;
  const lastDay = atMidnight ? new Date(end.getTime() - 1) : end;
  const year = lastDay.getUTCFullYear();
  const first =
    start.getUTCFullYear() === year
      ? dayFormat.format(start)
      : `${dayFormat.format(start)}, ${start.getUTCFullYear()}`;
  const range = `${first} – ${dayFormat.format(lastDay)}, ${year} · UTC.`;
  const time = timeFormat.format(end);
  return atMidnight
    ? `${range} The end, ${time} UTC, is not included.`
    : `${range} Today is partial, counted up to ${time} UTC.`;
}
