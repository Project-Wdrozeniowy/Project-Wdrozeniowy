import {
  DASHBOARD_METRICS,
  parseDashboardFilters,
  resolveScope,
  scopeLabel,
  scopeParams,
  scopeValue,
  withScope,
} from '@/pages/dashboard/lib/dashboardFilters';
import type { CategoryDto } from '@/shared/api/generated/models/categoryDto.dto';

const parse = (query: string) => parseDashboardFilters(new URLSearchParams(query));
const category = (id: number, name: string): CategoryDto => ({
  id,
  name,
  slug: name.toLowerCase(),
  description: null,
  displayOrder: id,
  visible: true,
  createdAt: '2026-01-01T00:00:00Z',
});

describe('parseDashboardFilters', () => {
  it('is the week, posts and all categories with nothing in the address', () => {
    expect(parse('')).toEqual({
      period: '7d',
      metric: 'posts',
      scope: { kind: 'all' },
      invalidScope: false,
    });
  });

  it('reads the window, the metric and a category from the address, as the API and the forum name them', () => {
    expect(parse('period=30d&metric=openings&categoryId=42')).toEqual({
      period: '30d',
      metric: 'openings',
      scope: { kind: 'category', categoryId: 42 },
      invalidScope: false,
    });
  });

  it('reads the posts without a category, and ignores uncategorized=false', () => {
    expect(parse('uncategorized=true').scope).toEqual({ kind: 'uncategorized' });
    expect(parse('uncategorized=false').scope).toEqual({ kind: 'all' });
    expect(parse('uncategorized=false').invalidScope).toBe(false);
  });

  it.each(['posts', 'comments', 'openings'])('knows the metric %s', (metric) => {
    expect(parse(`metric=${metric}`).metric).toBe(metric);
    expect(DASHBOARD_METRICS).toContain(metric);
  });

  it.each(['', 'views', 'Posts', 'openings,posts', '__proto__'])(
    'falls back to posts for the metric %j',
    (metric) => {
      expect(parse(`metric=${metric}`).metric).toBe('posts');
    }
  );

  it.each(['', '90d', '24h', '30D'])('falls back to the week for the window %j', (period) => {
    expect(parse(`period=${period}`).period).toBe('7d');
  });

  it.each([
    ['both a category and uncategorized', 'categoryId=3&uncategorized=true'],
    ['a category that is not a number', 'categoryId=abc'],
    ['a zero category', 'categoryId=0'],
    ['a negative category', 'categoryId=-2'],
    ['a decimal category', 'categoryId=1.5'],
    ['an exponent category', 'categoryId=1e3'],
    ['an empty category', 'categoryId='],
    ['a huge category', `categoryId=${'9'.repeat(30)}`],
    ['two categories', 'categoryId=1&categoryId=2'],
    ['an unknown uncategorized value', 'uncategorized=yes'],
  ])('shows all categories and says the selection was not valid for %s', (_name, query) => {
    const filters = parse(query);

    expect(filters.scope).toEqual({ kind: 'all' });
    expect(filters.invalidScope).toBe(true);
  });

  it('keeps the window and the metric when the selection is invalid', () => {
    const filters = parse('period=30d&metric=comments&categoryId=x');

    expect(filters).toMatchObject({ period: '30d', metric: 'comments', invalidScope: true });
  });
});

describe('scopeParams', () => {
  it('gives the API the filter it understands, and nothing for all categories', () => {
    expect(scopeParams({ kind: 'all' })).toEqual({});
    expect(scopeParams({ kind: 'category', categoryId: 7 })).toEqual({ categoryId: 7 });
    expect(scopeParams({ kind: 'uncategorized' })).toEqual({ uncategorized: true });
  });
});

describe('scopeValue and withScope', () => {
  it('names a selection for the select: all, none (uncategorized) or the id', () => {
    expect(scopeValue({ kind: 'all' })).toBe('all');
    expect(scopeValue({ kind: 'uncategorized' })).toBe('none');
    expect(scopeValue({ kind: 'category', categoryId: 12 })).toBe('12');
  });

  it('writes a selection into the address, replacing the one before and keeping the rest', () => {
    const before = new URLSearchParams('period=30d&metric=openings&categoryId=3&activityTable=1');

    expect(withScope(before, 'none').toString()).toBe(
      'period=30d&metric=openings&activityTable=1&uncategorized=true'
    );
    expect(withScope(before, '9').toString()).toBe(
      'period=30d&metric=openings&activityTable=1&categoryId=9'
    );
    expect(withScope(before, 'all').toString()).toBe('period=30d&metric=openings&activityTable=1');
  });

  it('drops an invalid selection from the address when a new one is chosen', () => {
    const before = new URLSearchParams('categoryId=3&uncategorized=true');

    expect(withScope(before, '4').toString()).toBe('categoryId=4');
  });

  it('does not take a value that is not a selection', () => {
    const before = new URLSearchParams('categoryId=3');

    for (const value of ['', 'x', '0', '-1', '1.5']) {
      expect(withScope(before, value).toString()).toBe('');
    }
  });
});

describe('resolveScope', () => {
  const list = [category(1, 'Gaming'), category(2, 'Science')];

  it('keeps a category the list knows, and all categories and uncategorized as they are', () => {
    expect(resolveScope({ kind: 'category', categoryId: 2 }, list)).toEqual({
      scope: { kind: 'category', categoryId: 2 },
      unknown: false,
    });
    expect(resolveScope({ kind: 'all' }, list).unknown).toBe(false);
    expect(resolveScope({ kind: 'uncategorized' }, list).unknown).toBe(false);
  });

  it('shows all categories for a category the list does not know, and says so', () => {
    expect(resolveScope({ kind: 'category', categoryId: 99 }, list)).toEqual({
      scope: { kind: 'all' },
      unknown: true,
    });
  });

  it('keeps the category while the list is not there yet: the API decides', () => {
    expect(resolveScope({ kind: 'category', categoryId: 99 }, undefined)).toEqual({
      scope: { kind: 'category', categoryId: 99 },
      unknown: false,
    });
  });
});

describe('scopeLabel', () => {
  const list = [category(1, 'Gaming')];

  it('says what the figures cover, in words', () => {
    expect(scopeLabel({ kind: 'all' }, list)).toBe('All categories');
    expect(scopeLabel({ kind: 'uncategorized' }, list)).toBe('Uncategorized');
    expect(scopeLabel({ kind: 'category', categoryId: 1 }, list)).toBe('Category: Gaming');
  });

  it('does not make a name up for a category it does not know', () => {
    expect(scopeLabel({ kind: 'category', categoryId: 5 }, list)).toBe('Category 5');
    expect(scopeLabel({ kind: 'category', categoryId: 5 }, undefined)).toBe('Category 5');
  });
});
