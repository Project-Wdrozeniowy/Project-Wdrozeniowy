import { activityMetrics } from '@/pages/dashboard/lib/dashboardView';
import { openingsComparison, openingsNote } from '@/pages/dashboard/lib/openingsView';
import { makeComparison, makeOpeningsActivity, withOpenings } from '@/test/fakeAnalyticsServer';

describe('the openings per day', () => {
  const week = makeOpeningsActivity(
    [
      ['2026-11-12', 4, 10, null],
      ['2026-11-13', 0, 0, null],
      ['2026-11-14', 2, 5, 0],
      ['2026-11-15', 1, 3, 7],
      ['2026-11-16', 3, 50, 12],
    ],
    '7d',
    '2026-11-14T09:30:00Z'
  );

  it('is a third metric, after posts and comments, in its own words', () => {
    const metrics = activityMetrics(week);

    expect(metrics.map((metric) => [metric.id, metric.name])).toEqual([
      ['posts', 'Posts'],
      ['comments', 'Comments'],
      ['openings', 'Openings'],
    ]);
    expect(metrics[2].unit).toEqual({ one: 'opening', other: 'openings' });
  });

  it('keeps a measured quiet day as 0 and a day before the collection as no value, never as 0', () => {
    const openings = activityMetrics(week)[2];

    expect(openings.points.map((point) => point.value)).toEqual([null, null, 0, 7, 12]);
  });

  it('does not count a measured day that has no number as a zero', () => {
    const odd = {
      ...week,
      days: [{ date: '2026-11-16', posts: 1, comments: 1, openings: null, openingsMeasured: true }],
    };

    expect(activityMetrics(odd)[2].points[0].value).toBeNull();
  });

  it('trusts the flag, not the number: a day not measured has no value even when a number came with it', () => {
    const odd = {
      ...week,
      days: [{ date: '2026-11-16', posts: 1, comments: 1, openings: 5, openingsMeasured: false }],
    };

    expect(activityMetrics(odd)[2].points[0].value).toBeNull();
  });

  it('keeps posts and comments for every day: they need no collection', () => {
    const [posts, comments] = activityMetrics(week);

    expect(posts.points.map((point) => point.value)).toEqual([4, 0, 2, 1, 3]);
    expect(comments.points.map((point) => point.value)).toEqual([10, 0, 5, 3, 50]);
  });

  it('has no points for the openings while there is no answer yet', () => {
    expect(activityMetrics(undefined)[2].points).toEqual([]);
  });

  it('says since when the openings are counted, and that earlier days are not zero', () => {
    expect(openingsNote(week)).toBe(
      'Openings are counted from Nov 14, 2026 UTC. Earlier days are not zero.'
    );
  });

  it('uses the UTC day of the collection start, not the reader day', () => {
    expect(openingsNote({ ...week, openingsCollectedFrom: '2026-11-14T23:59:00Z' })).toContain(
      'Nov 14, 2026'
    );
  });
});

describe('the openings of the comparison', () => {
  const base = makeComparison(31, 18);
  const FULL = (openings: number) => ({ coverage: 'FULL' as const, openings });

  it('compares two windows that were fully covered: values, change and percentage', () => {
    const view = openingsComparison(
      withOpenings(base, { current: FULL(60), previous: FULL(40), change: 20, changePercent: 50 })
    );

    expect(view).toMatchObject({
      comparable: true,
      current: { coverage: 'FULL', value: 60 },
      previous: { coverage: 'FULL', value: 40 },
      change: 20,
      changePercent: 50,
    });
  });

  it('keeps a real zero baseline: a change, and no percentage, as the contract says', () => {
    const view = openingsComparison(
      withOpenings(base, { current: FULL(9), previous: FULL(0), change: 9, changePercent: null })
    );

    expect(view.comparable).toBe(true);
    expect(view.previous.value).toBe(0);
    expect(view.change).toBe(9);
    expect(view.changePercent).toBeNull();
  });

  it('does not compare when the current window was only partly covered: its number stays, the change does not exist', () => {
    const view = openingsComparison(
      withOpenings(base, {
        current: { coverage: 'PARTIAL', openings: 12 },
        previous: { coverage: 'NONE', openings: null },
        change: 12,
        changePercent: 99,
      })
    );

    expect(view).toMatchObject({
      comparable: false,
      current: { coverage: 'PARTIAL', value: 12 },
      previous: { coverage: 'NONE', value: null },
      change: null,
      changePercent: null,
    });
  });

  it('does not compare a covered current window with a previous one that was not covered fully', () => {
    const view = openingsComparison(
      withOpenings(base, {
        current: FULL(60),
        previous: { coverage: 'PARTIAL', openings: 5 },
        change: 55,
        changePercent: 1100,
      })
    );

    expect(view.comparable).toBe(false);
    expect(view.change).toBeNull();
    expect(view.changePercent).toBeNull();
    expect(view.current.value).toBe(60);
    expect(view.previous).toEqual({ coverage: 'PARTIAL', value: 5 });
  });

  it('has no number at all for a window with no collection, never a 0', () => {
    const view = openingsComparison(
      withOpenings(base, {
        current: { coverage: 'NONE', openings: null },
        previous: { coverage: 'NONE', openings: null },
      })
    );

    expect(view.current).toEqual({ coverage: 'NONE', value: null });
    expect(view.previous).toEqual({ coverage: 'NONE', value: null });
    expect(view.comparable).toBe(false);
  });

  it('never invents a change from what the server says is not comparable', () => {
    const lying = withOpenings(base, {
      current: { coverage: 'PARTIAL', openings: 5 },
      previous: FULL(1),
    });
    lying.openings = { ...lying.openings, change: 4, changePercent: 400 };

    const view = openingsComparison(lying);

    expect(view.change).toBeNull();
    expect(view.changePercent).toBeNull();
  });

  it('reads the day since when openings are counted', () => {
    const view = openingsComparison(
      withOpenings(base, {
        current: { coverage: 'PARTIAL', openings: 1 },
        previous: { coverage: 'NONE', openings: null },
        collectedFrom: '2026-11-14T09:30:00Z',
      })
    );

    expect(view.collectedFromDay).toBe('Nov 14, 2026');
  });

  describe('each reason alone is enough not to compare', () => {
    const FULL = { coverage: 'FULL' as const, openings: 10 };
    const comparable = withOpenings(base, {
      current: FULL,
      previous: FULL,
      change: 0,
      changePercent: 0,
    });
    const flag = (data: typeof comparable, value: boolean) => ({
      ...data,
      openings: { ...data.openings, comparable: value, change: 5, changePercent: 50 },
    });

    it('the server says not comparable, though both windows look fully covered', () => {
      const view = openingsComparison(flag(comparable, false));

      expect(view.comparable).toBe(false);
      expect(view.change).toBeNull();
    });

    it('the current window is only partly covered, though the server says comparable', () => {
      const data = withOpenings(base, {
        current: { coverage: 'PARTIAL', openings: 10 },
        previous: FULL,
      });

      expect(openingsComparison(flag(data, true)).comparable).toBe(false);
    });

    it('the previous window is only partly covered, though the server says comparable', () => {
      const data = withOpenings(base, {
        current: FULL,
        previous: { coverage: 'PARTIAL', openings: 10 },
      });

      expect(openingsComparison(flag(data, true)).comparable).toBe(false);
    });

    it('both are fully covered and the server agrees: it compares, with what the server computed', () => {
      const view = openingsComparison(flag(comparable, true));

      expect(view).toMatchObject({ comparable: true, change: 5, changePercent: 50 });
    });
  });

  it('has no count for a window with no coverage even when a number came with it', () => {
    const data = withOpenings(base, {
      current: { coverage: 'NONE', openings: 7 },
      previous: { coverage: 'NONE', openings: 7 },
    });

    expect(openingsComparison(data).current.value).toBeNull();
    expect(openingsComparison(data).previous.value).toBeNull();
  });

  it('does not compare when the server says it can but gives no change: a +0 would be made up', () => {
    const data = withOpenings(base, {
      current: FULL(10),
      previous: FULL(10),
      change: 0,
      changePercent: 0,
    });
    data.openings = { ...data.openings, comparable: true, change: null, changePercent: null };

    const view = openingsComparison(data);

    expect(view.comparable).toBe(false);
    expect(view.change).toBeNull();
  });

  it('still compares a real zero baseline: a change and no percentage', () => {
    const data = withOpenings(base, {
      current: FULL(9),
      previous: FULL(0),
      change: 9,
      changePercent: null,
    });

    expect(openingsComparison(data)).toMatchObject({
      comparable: true,
      change: 9,
      changePercent: null,
    });
  });
});
