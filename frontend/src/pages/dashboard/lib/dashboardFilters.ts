import {
  ALL_CATEGORIES_LABEL,
  UNCATEGORIZED_LABEL,
} from '@/pages/dashboard/config/dashboard.const';
import {
  DEFAULT_ANALYTICS_PERIOD,
  type AnalyticsPeriod,
} from '@/shared/api/analytics/analytics.const';
import type { CategoryDto } from '@/shared/api/generated/models/categoryDto.dto';

/** What the daily chart counts. Openings need collection coverage; posts and comments never do. */
export const DASHBOARD_METRICS = ['posts', 'comments', 'openings'] as const;
export type DashboardMetric = (typeof DASHBOARD_METRICS)[number];

/** Which posts the figures cover: all of them, one category, or the posts without a category. */
export type DashboardScope =
  | { kind: 'all' }
  | { kind: 'category'; categoryId: number }
  | { kind: 'uncategorized' };

export interface DashboardFilters {
  period: AnalyticsPeriod;
  metric: DashboardMetric;
  scope: DashboardScope;
  /** The address asked for a category selection that makes no sense; all categories are shown. */
  invalidScope: boolean;
}

/** The names of the address are those of the API and of the forum's publication filter. */
export const SCOPE_PARAMS = ['categoryId', 'uncategorized'] as const;

const CATEGORY_ID = /^[1-9]\d*$/;

function parseScope(params: URLSearchParams): { scope: DashboardScope; invalidScope: boolean } {
  const all = { scope: { kind: 'all' } as DashboardScope, invalidScope: false };
  const invalid = { scope: { kind: 'all' } as DashboardScope, invalidScope: true };
  if (SCOPE_PARAMS.some((key) => params.getAll(key).length > 1)) return invalid;
  const categoryId = params.get('categoryId');
  const uncategorized = params.get('uncategorized');
  if (uncategorized !== null && uncategorized !== 'true' && uncategorized !== 'false')
    return invalid;
  if (categoryId !== null) {
    if (!CATEGORY_ID.test(categoryId) || !Number.isSafeInteger(Number(categoryId))) return invalid;
    if (uncategorized === 'true') return invalid;
    return { scope: { kind: 'category', categoryId: Number(categoryId) }, invalidScope: false };
  }
  if (uncategorized === 'true') return { scope: { kind: 'uncategorized' }, invalidScope: false };
  return all;
}

/** The dashboard's selection as its address says it: window, metric and category. */
export function parseDashboardFilters(params: URLSearchParams): DashboardFilters {
  const metric = params.get('metric');
  return {
    period: params.get('period') === '30d' ? '30d' : DEFAULT_ANALYTICS_PERIOD,
    metric: DASHBOARD_METRICS.find((candidate) => candidate === metric) ?? 'posts',
    ...parseScope(params),
  };
}

/** What the API is asked for: nothing for all categories. */
export function scopeParams(scope: DashboardScope): { categoryId?: number; uncategorized?: true } {
  if (scope.kind === 'category') return { categoryId: scope.categoryId };
  if (scope.kind === 'uncategorized') return { uncategorized: true };
  return {};
}

/** The value of the category select for a selection: `all`, `none` (uncategorized) or the id. */
export function scopeValue(scope: DashboardScope): string {
  if (scope.kind === 'category') return String(scope.categoryId);
  return scope.kind === 'uncategorized' ? 'none' : 'all';
}

/** The address with another category selection, the rest kept. A value that is none is all. */
export function withScope(params: URLSearchParams, value: string): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const key of SCOPE_PARAMS) next.delete(key);
  if (value === 'none') next.set('uncategorized', 'true');
  else if (CATEGORY_ID.test(value) && Number.isSafeInteger(Number(value))) {
    next.set('categoryId', value);
  }
  return next;
}

/**
 * A category that the list of categories does not know cannot be shown: all categories are, and the
 * page says so. While the list is not there yet, the API decides.
 */
export function resolveScope(
  scope: DashboardScope,
  categories: readonly CategoryDto[] | undefined
): { scope: DashboardScope; unknown: boolean } {
  if (scope.kind !== 'category' || !categories) return { scope, unknown: false };
  if (categories.some((category) => category.id === scope.categoryId)) {
    return { scope, unknown: false };
  }
  return { scope: { kind: 'all' }, unknown: true };
}

/** What the figures cover, in words. A name is never made up for a category that is not known. */
export function scopeLabel(
  scope: DashboardScope,
  categories: readonly CategoryDto[] | undefined
): string {
  if (scope.kind === 'all') return ALL_CATEGORIES_LABEL;
  if (scope.kind === 'uncategorized') return UNCATEGORIZED_LABEL;
  const name = categories?.find((category) => category.id === scope.categoryId)?.name;
  return name ? `Category: ${name}` : `Category ${scope.categoryId}`;
}
