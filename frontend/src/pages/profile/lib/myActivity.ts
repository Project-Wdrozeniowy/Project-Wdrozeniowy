import { PROFILE_ACTIVITY_PERIODS } from '@/pages/profile/config/profileActivity.const';
import type { AnalyticsPeriod } from '@/shared/api/analytics/analytics.const';
import type { UserActivityTrendDto } from '@/shared/api/generated/models/userActivityTrendDto.dto';
import type { ActivityMetric } from '@/widgets/activity-chart';

const dayWithYear = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const dayWithoutYear = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const clock = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'UTC',
});
const DAY_MS = 24 * 60 * 60 * 1000;

/** The window of the URL; anything that is not one of the contract's windows is the week. */
export function parseActivityPeriod(value: string | null): AnalyticsPeriod {
  return PROFILE_ACTIVITY_PERIODS.some((period) => period.id === value)
    ? (value as AnalyticsPeriod)
    : '7d';
}

/**
 * Posts and comments per UTC day, as the API counts them. A day before the history of the account
 * has no value (`null`), a measured quiet day has 0, and the last day is today: it is not over.
 */
export function myActivityMetrics(trend: UserActivityTrendDto | undefined): ActivityMetric[] {
  const days = trend?.days ?? [];
  const points = (count: 'posts' | 'comments') =>
    days.map((day, index) => ({
      date: day.date,
      value: day.measured ? day[count] : null,
      partial: index === days.length - 1,
    }));
  return [
    { id: 'posts', name: 'Posts', unit: { one: 'post', other: 'posts' }, points: points('posts') },
    {
      id: 'comments',
      name: 'Comments',
      unit: { one: 'comment', other: 'comments' },
      points: points('comments'),
    },
  ];
}

/**
 * "Nov 20 – Nov 26, 2026 · UTC. Today is partial, counted up to 14:30 UTC." The response's end is
 * exclusive, so the last counted day is the one before it.
 */
export function windowText(trend: UserActivityTrendDto): string {
  const first = new Date(trend.windowStart);
  const last = new Date(new Date(trend.windowEnd).getTime() - DAY_MS);
  const sameYear = first.getUTCFullYear() === last.getUTCFullYear();
  const start = (sameYear ? dayWithoutYear : dayWithYear).format(first);
  return `${start} – ${dayWithYear.format(last)} · UTC. Today is partial, counted up to ${clock.format(new Date(trend.generatedAt))} UTC.`;
}

/** Why the days before the history are not zero, with the UTC day it starts on. */
export function historyStartText(collectedFrom: string): string {
  return `Your history starts on ${dayWithYear.format(new Date(collectedFrom))} UTC. Earlier days are not zero.`;
}
