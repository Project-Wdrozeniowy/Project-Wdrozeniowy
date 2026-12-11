import {
  DEFAULT_SORT,
  NOT_COLLECTED_NOTICE,
  NOT_COLLECTED_TEXT,
  SORT_OPTIONS,
} from '@/pages/publications/config/publications.const';
import {
  ANALYTICS_PERIODS,
  DEFAULT_ANALYTICS_PERIOD,
  type AnalyticsPeriod,
} from '@/shared/api/analytics/analytics.const';
import type { GetMyPostsSort } from '@/shared/api/generated/models/getMyPostsSort.dto';
import type { OwnPostMetricsDto } from '@/shared/api/generated/models/ownPostMetricsDto.dto';
import { OwnPostMetricsPageDtoOpeningsCoverage as Coverage } from '@/shared/api/generated/models/ownPostMetricsPageDtoOpeningsCoverage.dto';

export function parsePeriod(value: string | null): AnalyticsPeriod {
  return ANALYTICS_PERIODS.find((period) => period === value) ?? DEFAULT_ANALYTICS_PERIOD;
}

export function parseSort(value: string | null): GetMyPostsSort {
  return SORT_OPTIONS.find((option) => option.id === value)?.id ?? DEFAULT_SORT;
}

/** The page in the address counts from 1. */
export function parsePage(value: string | null): number {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

export function sortValue(post: OwnPostMetricsDto, sort: GetMyPostsSort): number | null {
  if (sort === 'comments') return post.commentsInWindow;
  if (sort === 'voteScore') return post.currentVoteScore;
  return post.openingsInWindow;
}

export const countText = (value: number): string => value.toLocaleString('en-US');

export function openingsText(value: number | null): string {
  return value === null ? NOT_COLLECTED_TEXT : countText(value);
}

/** With nothing collected the all-time total is not a measured zero either. */
export function totalOpeningsText(total: number, coverage: Coverage): string {
  return coverage === Coverage.NONE ? NOT_COLLECTED_TEXT : countText(total);
}

export function barShare(value: number | null, largest: number): number {
  return value === null || value <= 0 || largest <= 0 ? 0 : value / largest;
}

const dayFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const datedFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export const dayText = (iso: string): string => dayFormat.format(new Date(iso));

/** The year is said only when it is not the year of the window. */
export function createdText(createdAt: string, windowStart: string): string {
  const sameYear = new Date(createdAt).getUTCFullYear() === new Date(windowStart).getUTCFullYear();
  return (sameYear ? dayFormat : datedFormat).format(new Date(createdAt));
}

/** The end of the window is exclusive: the last day it covers is the one before. */
export function windowLabel(start: string, end: string): string {
  const lastDay = new Date(new Date(end).getTime() - 1);
  return `${dayText(start)} – ${dayFormat.format(lastDay)} (UTC)`;
}

export function coverageNotice(coverage: Coverage, collectedFrom: string): string | null {
  if (coverage === Coverage.NONE) return NOT_COLLECTED_NOTICE;
  if (coverage === Coverage.PARTIAL) {
    return `Openings are counted from ${dayText(collectedFrom)}, so they cover only part of this period.`;
  }
  return null;
}
