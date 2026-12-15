import {
  parseSummaryPeriod,
  summaryWindowText,
  withSummaryPeriod,
} from '@/pages/author/lib/summaryView';

describe('parseSummaryPeriod', () => {
  it('reads the two periods the API offers', () => {
    expect(parseSummaryPeriod(new URLSearchParams('period=7d'))).toBe('7d');
    expect(parseSummaryPeriod(new URLSearchParams('period=30d'))).toBe('30d');
  });

  it('falls back to seven days for a missing, unknown or differently written period', () => {
    for (const query of ['', 'period=', 'period=90d', 'period=30D', 'period=7d,30d']) {
      expect(parseSummaryPeriod(new URLSearchParams(query))).toBe('7d');
    }
  });
});

describe('withSummaryPeriod', () => {
  it('writes a non-default period and keeps every other parameter', () => {
    const next = withSummaryPeriod(new URLSearchParams('page=2&x=1'), '30d');
    expect(next.get('period')).toBe('30d');
    expect(next.get('page')).toBe('2');
    expect(next.get('x')).toBe('1');
  });

  it('leaves no period in the address for the default one', () => {
    expect(withSummaryPeriod(new URLSearchParams('period=30d&x=1'), '7d').toString()).toBe('x=1');
  });

  it('does not change the parameters it was given', () => {
    const given = new URLSearchParams('period=30d');
    withSummaryPeriod(given, '7d');
    expect(given.toString()).toBe('period=30d');
  });
});

describe('summaryWindowText', () => {
  it('names the first and last UTC day and says today is partial, to the minute', () => {
    expect(
      summaryWindowText({
        windowStart: '2026-03-02T00:00:00Z',
        windowEnd: '2026-03-08T14:30:38.222Z',
      })
    ).toBe('Mar 2 – Mar 8, 2026 · UTC. Today is partial, counted up to 14:30 UTC.');
  });

  it('writes the thirty-day window the same way', () => {
    expect(
      summaryWindowText({
        windowStart: '2026-02-07T00:00:00Z',
        windowEnd: '2026-03-08T14:30:00Z',
      })
    ).toBe('Feb 7 – Mar 8, 2026 · UTC. Today is partial, counted up to 14:30 UTC.');
  });

  it('says both years when the window crosses a year', () => {
    expect(
      summaryWindowText({
        windowStart: '2025-12-28T00:00:00Z',
        windowEnd: '2026-01-03T09:05:00Z',
      })
    ).toBe('Dec 28, 2025 – Jan 3, 2026 · UTC. Today is partial, counted up to 09:05 UTC.');
  });

  it('reads an offset timestamp as the UTC instant it is', () => {
    expect(
      summaryWindowText({
        windowStart: '2026-03-02T01:00:00+01:00',
        windowEnd: '2026-03-08T15:30:00+01:00',
      })
    ).toBe('Mar 2 – Mar 8, 2026 · UTC. Today is partial, counted up to 14:30 UTC.');
  });

  it('does not call a window that ends exactly at midnight partial: its last day is the day before', () => {
    expect(
      summaryWindowText({
        windowStart: '2026-03-02T00:00:00Z',
        windowEnd: '2026-03-09T00:00:00Z',
      })
    ).toBe('Mar 2 – Mar 8, 2026 · UTC. The end, 00:00 UTC, is not included.');
  });
});
