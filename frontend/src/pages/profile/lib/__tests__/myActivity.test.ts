import type { UserActivityTrendDto } from '@/shared/api/generated/models/userActivityTrendDto.dto';
import {
  historyStartText,
  myActivityMetrics,
  parseActivityPeriod,
  windowText,
} from '@/pages/profile/lib/myActivity';

// The example of the PWDRZ-209 contract: a member who joined three days ago.
const TREND: UserActivityTrendDto = {
  period: '7d',
  windowStart: '2026-11-20T00:00:00Z',
  windowEnd: '2026-11-27T00:00:00Z',
  generatedAt: '2026-11-26T14:30:00.000Z',
  collectedFrom: '2026-11-23T10:15:00.000Z',
  postsInWindow: 2,
  commentsInWindow: 3,
  days: [
    { date: '2026-11-20', measured: false, posts: null, comments: null },
    { date: '2026-11-21', measured: false, posts: null, comments: null },
    { date: '2026-11-22', measured: false, posts: null, comments: null },
    { date: '2026-11-23', measured: true, posts: 1, comments: 1 },
    { date: '2026-11-24', measured: true, posts: 0, comments: 0 },
    { date: '2026-11-25', measured: true, posts: 1, comments: 2 },
    { date: '2026-11-26', measured: true, posts: 0, comments: 0 },
  ],
};

describe('parseActivityPeriod', () => {
  it('knows the two windows of the contract and falls back to the week for anything else', () => {
    expect(parseActivityPeriod('30d')).toBe('30d');
    expect(parseActivityPeriod('7d')).toBe('7d');
    for (const value of [null, '', '24h', '90d', '30D', 'abc']) {
      expect(parseActivityPeriod(value)).toBe('7d');
    }
  });
});

describe('myActivityMetrics', () => {
  it('has no points while nothing is loaded, but keeps both names for the switch', () => {
    const metrics = myActivityMetrics(undefined);

    expect(metrics.map((metric) => [metric.id, metric.name])).toEqual([
      ['posts', 'Posts'],
      ['comments', 'Comments'],
    ]);
    expect(metrics.every((metric) => metric.points.length === 0)).toBe(true);
  });

  it('takes every day from the response: a measured zero stays 0, a day before the history has no value', () => {
    const [posts, comments] = myActivityMetrics(TREND);

    expect(posts.points.map((point) => point.value)).toEqual([null, null, null, 1, 0, 1, 0]);
    expect(comments.points.map((point) => point.value)).toEqual([null, null, null, 1, 0, 2, 0]);
    expect(posts.points.map((point) => point.date)).toEqual(TREND.days.map((day) => day.date));
  });

  it('marks only the last day as partial: it is the current UTC day', () => {
    const [posts] = myActivityMetrics(TREND);

    expect(posts.points.map((point) => point.partial === true)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      true,
    ]);
  });

  it('does not treat a missing count of a measured day as zero', () => {
    const odd: UserActivityTrendDto = {
      ...TREND,
      days: [{ date: '2026-11-26', measured: true, posts: null, comments: null }],
    };

    expect(myActivityMetrics(odd)[0].points[0].value).toBeNull();
  });
});

describe('windowText', () => {
  it('names the first and the last counted day and the read time, in UTC', () => {
    expect(windowText(TREND)).toBe(
      'Nov 20 – Nov 26, 2026 · UTC. Today is partial, counted up to 14:30 UTC.'
    );
  });

  it('ends on the day before the exclusive end, also across a month and a year', () => {
    expect(
      windowText({
        ...TREND,
        windowStart: '2026-12-28T00:00:00Z',
        windowEnd: '2027-01-04T00:00:00Z',
        generatedAt: '2027-01-03T09:05:00.000Z',
      })
    ).toBe('Dec 28, 2026 – Jan 3, 2027 · UTC. Today is partial, counted up to 09:05 UTC.');
    expect(
      windowText({
        ...TREND,
        windowStart: '2026-02-07T00:00:00Z',
        windowEnd: '2026-03-09T00:00:00Z',
      })
    ).toBe('Feb 7 – Mar 8, 2026 · UTC. Today is partial, counted up to 14:30 UTC.');
  });

  it('reads the time in UTC whatever the zone of the browser is', () => {
    expect(windowText({ ...TREND, generatedAt: '2026-11-26T23:59:00.000Z' })).toContain(
      'counted up to 23:59 UTC'
    );
  });
});

describe('historyStartText', () => {
  it('says since which UTC day the history counts and that the days before are not zero', () => {
    expect(historyStartText('2026-11-23T10:15:00.000Z')).toBe(
      'Your history starts on Nov 23, 2026 UTC. Earlier days are not zero.'
    );
  });

  it('uses the UTC day, not the day of the browser', () => {
    expect(historyStartText('2026-11-23T23:59:00.000Z')).toContain('Nov 23, 2026 UTC');
  });
});
