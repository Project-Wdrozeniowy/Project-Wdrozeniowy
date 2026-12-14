import {
  CSV_ACTIVITY_HEADER,
  CSV_ACTIVITY_PREFIX,
  CSV_CATEGORY_HEADER,
  CSV_CATEGORY_PREFIX,
  CSV_DAY_COMPLETE,
  CSV_DAY_PARTIAL,
  CSV_OPENINGS_NOT_MEASURED,
  CSV_REFRESHING_REASON,
  CSV_REFRESH_FAILED_REASON,
  CSV_SHARE_UNAVAILABLE,
} from '@/pages/dashboard/config/dashboard.const';
import { categorySeries } from '@/pages/dashboard/lib/dashboardView';
import { ANALYTICS_PERIOD_LABELS } from '@/shared/api/analytics/analytics.const';
import type { PublicActivityDto } from '@/shared/api/generated/models/publicActivityDto.dto';
import type { PublicCategoryDistributionDto } from '@/shared/api/generated/models/publicCategoryDistributionDto.dto';
import { toCsv } from '@/shared/lib/csv';
import type { CsvFile } from '@/shared/ui/CsvDownloadButton';

interface AnalyticsWindow {
  period: PublicActivityDto['period'];
  windowStart: string;
  windowEnd: string;
  generatedAt: string;
}

/** The window of the response on every row, as the response writes it, so a row stands alone. */
function windowCells(data: AnalyticsWindow) {
  return [ANALYTICS_PERIOD_LABELS[data.period], data.windowStart, data.windowEnd, data.generatedAt];
}

/**
 * `orbita-activity-7d-all-2026-11-18.csv`: what it is, the window, the posts it covers (`all`,
 * `category-<id>` or `uncategorized`, from the response) and the UTC day it was read, so two
 * selections of the same day never share a name.
 */
function filename(prefix: string, data: AnalyticsWindow, scope?: string) {
  const covered = scope === undefined ? '' : `-${scope}`;
  return `${prefix}-${data.period}${covered}-${utcDay(data.generatedAt)}.csv`;
}

/** The posts a response covers, as the response says it. */
function scopeSlug(data: PublicActivityDto): string {
  if (data.categoryId !== null) return `category-${data.categoryId}`;
  return data.uncategorized ? 'uncategorized' : 'all';
}

/** The UTC day of an instant, also when the server writes it with an offset (the file says UTC). */
function utcDay(instant: string): string {
  const date = new Date(instant);
  return Number.isNaN(date.getTime()) ? instant.slice(0, 10) : date.toISOString().slice(0, 10);
}

/**
 * The daily activity as the page shows it: one row for every UTC day of the response, in its order,
 * with the posts, the comments and the openings (the page shows one of them at a time; the file has
 * all three, from the same response) and the posts the figures cover (`selection`, as the page words
 * it). The last day is today, counted up to the read time. A day before the openings were collected
 * says "Not measured", never 0.
 */
export function activityCsv(data: PublicActivityDto, selection: string): CsvFile {
  const [period, ...window] = windowCells(data);
  const rows = data.days.map((day, index) => [
    period,
    selection,
    ...window,
    day.date,
    day.posts,
    day.comments,
    day.openingsMeasured && day.openings !== null ? day.openings : CSV_OPENINGS_NOT_MEASURED,
    index === data.days.length - 1 ? CSV_DAY_PARTIAL : CSV_DAY_COMPLETE,
  ]);
  return {
    filename: filename(CSV_ACTIVITY_PREFIX, data, scopeSlug(data)),
    text: toCsv([...CSV_ACTIVITY_HEADER], rows),
  };
}

/**
 * The posts by category as the page shows them: one row for every row of the table, in its order,
 * "No category" last. A share the API does not give stays unavailable, never 0.
 */
export function categoryCsv(data: PublicCategoryDistributionDto): CsvFile {
  const rows = categorySeries(data).map((row) => [
    ...windowCells(data),
    row.label,
    row.category?.slug ?? '',
    row.posts,
    row.share ?? CSV_SHARE_UNAVAILABLE,
  ]);
  return {
    filename: filename(CSV_CATEGORY_PREFIX, data),
    text: toCsv([...CSV_CATEGORY_HEADER], rows),
  };
}

/**
 * Why a table cannot be exported now, or `null`. A file is only made from figures that are on
 * screen, settled and current: not while a refresh runs (they are about to change) and not after a
 * refresh failed (they are the old ones).
 */
export function exportBlockedReason(query: {
  isFetching: boolean;
  isRefetchError: boolean;
}): string | null {
  if (query.isRefetchError) return CSV_REFRESH_FAILED_REASON;
  if (query.isFetching) return CSV_REFRESHING_REASON;
  return null;
}
