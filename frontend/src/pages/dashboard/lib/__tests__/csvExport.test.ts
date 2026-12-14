import { activityCsv, categoryCsv } from '@/pages/dashboard/lib/csvExport';
import { makeCategories, makeOpeningsActivity } from '@/test/fakeAnalyticsServer';
import { parseCsv } from '@/test/csvParse';

const WEEK = makeOpeningsActivity(
  [
    ['2026-11-12', 4, 10, null],
    ['2026-11-13', 0, 0, null],
    ['2026-11-14', 2, 5, 0],
    ['2026-11-15', 1, 3, 7],
    ['2026-11-16', 3, 50, 12],
    ['2026-11-17', 6, 30, 4],
    ['2026-11-18', 5, 20, 9],
  ],
  '7d',
  '2026-11-14T09:30:00Z'
);
const ALL = 'All categories';

describe('activityCsv', () => {
  const { filename, text } = activityCsv(WEEK, ALL);
  const [header, ...rows] = parseCsv(text);

  it('names the file by the window and the day it was read', () => {
    expect(filename).toBe('orbita-activity-7d-all-2026-11-18.csv');
    expect(activityCsv({ ...WEEK, period: '30d' }, ALL).filename).toBe(
      'orbita-activity-30d-all-2026-11-18.csv'
    );
  });

  it('names the file by the posts it covers too, so two selections of the same day never share a name', () => {
    const category = activityCsv({ ...WEEK, categoryId: 7 }, 'Category: Gaming').filename;
    const none = activityCsv({ ...WEEK, uncategorized: true }, 'Uncategorized').filename;
    const all = activityCsv(WEEK, ALL).filename;

    expect(category).toBe('orbita-activity-7d-category-7-2026-11-18.csv');
    expect(none).toBe('orbita-activity-7d-uncategorized-2026-11-18.csv');
    expect(new Set([category, none, all]).size).toBe(3);
  });

  it('names the file by the UTC day of the read time, also when the server writes it with an offset', () => {
    // 2026-11-18T00:30+01:00 is 2026-11-17T23:30Z: the file says UTC, so it says the 17th.
    expect(activityCsv({ ...WEEK, generatedAt: '2026-11-18T00:30:00+01:00' }, ALL).filename).toBe(
      'orbita-activity-7d-all-2026-11-17.csv'
    );
    expect(activityCsv({ ...WEEK, generatedAt: '2026-11-18T23:30:00-05:00' }, ALL).filename).toBe(
      'orbita-activity-7d-all-2026-11-19.csv'
    );
  });

  it('does not fail on a read time it cannot parse: it keeps the date part it was given', () => {
    expect(activityCsv({ ...WEEK, generatedAt: '2026-11-18-not-a-time' }, ALL).filename).toBe(
      'orbita-activity-7d-all-2026-11-18.csv'
    );
  });

  it('has the window, the selection, the read time, the UTC day, the three counts and the state of the day as columns', () => {
    expect(header).toEqual([
      'Period',
      'Category selection',
      'Window start (UTC)',
      'Window end (UTC, exclusive)',
      'Read at (UTC)',
      'Date (UTC)',
      'Posts',
      'Comments',
      'Openings',
      'Day status',
    ]);
  });

  it('has one row for every day of the response, in its order, with its counts unchanged', () => {
    expect(rows).toHaveLength(WEEK.days.length);
    expect(rows.map((row) => row.slice(5, 8))).toEqual(
      WEEK.days.map((day) => [day.date, String(day.posts), String(day.comments)])
    );
  });

  it('writes the openings as the page does: a measured quiet day as 0, a day before the collection as Not measured', () => {
    expect(rows.map((row) => row[8])).toEqual([
      'Not measured',
      'Not measured',
      '0',
      '7',
      '12',
      '4',
      '9',
    ]);
  });

  it('never turns a day with no openings number into 0, even when the server calls it measured', () => {
    const odd = {
      ...WEEK,
      days: [{ date: '2026-11-18', posts: 1, comments: 1, openings: null, openingsMeasured: true }],
    };

    expect(parseCsv(activityCsv(odd, ALL).text)[1][8]).toBe('Not measured');
  });

  it('says which posts the figures cover, on every row, as the page words it', () => {
    for (const selection of ['All categories', 'Category: Science & Tech', 'Uncategorized']) {
      const parsed = parseCsv(activityCsv(WEEK, selection).text).slice(1);

      expect(parsed.every((row) => row[1] === selection)).toBe(true);
    }
  });

  it('keeps a category name with special characters, and protects one that would run as a formula', () => {
    const rowsOf = (selection: string) => parseCsv(activityCsv(WEEK, selection).text)[1][1];

    expect(rowsOf('Category: R&D, "Labs"')).toBe('Category: R&D, "Labs"');
    // The selection always starts with its own words, so a name can never be first: still guarded.
    expect(rowsOf('=HYPERLINK("http://x","go")')).toBe('\'=HYPERLINK("http://x","go")');
  });

  it('repeats the window of the response on every row, as the response writes it', () => {
    for (const row of rows) {
      expect([row[0], ...row.slice(2, 5)]).toEqual([
        'Last 7 days',
        WEEK.windowStart,
        WEEK.windowEnd,
        WEEK.generatedAt,
      ]);
    }
  });

  it('writes the dates as ISO days, which a spreadsheet reads as dates', () => {
    for (const row of rows) expect(row[5]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('marks only the last day, today, as partial', () => {
    expect(rows.map((row) => row[9])).toEqual([
      'Complete',
      'Complete',
      'Complete',
      'Complete',
      'Complete',
      'Complete',
      'Partial (counted up to the read time)',
    ]);
  });

  it('keeps a quiet day as 0, never as an empty cell', () => {
    expect(rows[1].slice(6, 8)).toEqual(['0', '0']);
  });

  it('exports no raw event and no reader or author: only counts', () => {
    expect(header).toHaveLength(10);
    expect(text).not.toMatch(/reader|author|username|email/i);
  });

  it('has only the header for a response with no days: nothing is invented', () => {
    expect(parseCsv(activityCsv({ ...WEEK, days: [] }, ALL).text)).toHaveLength(1);
  });
});

describe('categoryCsv', () => {
  const data = makeCategories(
    [
      ['AI / Tech', 6, 'ai-tech'],
      ['R&D, "Labs"\nlate', 3, 'labs'],
      ['=HYPERLINK("http://x","go")', 1, 'formula'],
      ['Café 日本語 😀', 0, 'cafe'],
      [null, 2],
    ],
    '30d'
  );
  const { filename, text } = categoryCsv(data);
  const [header, ...rows] = parseCsv(text);

  it('names the file by the window and the day it was read', () => {
    expect(filename).toBe('orbita-categories-30d-2026-11-18.csv');
  });

  it('has the window, the category, its slug, the posts and the share as columns', () => {
    expect(header).toEqual([
      'Period',
      'Window start (UTC)',
      'Window end (UTC, exclusive)',
      'Read at (UTC)',
      'Category',
      'Category slug',
      'Posts',
      'Share of public posts (fraction 0 to 1)',
    ]);
  });

  it('has one row for every row of the table, in the table order, with "No category" last', () => {
    expect(rows.map((row) => row[4])).toEqual([
      'AI / Tech',
      'R&D, "Labs"\nlate',
      '\'=HYPERLINK("http://x","go")',
      'Café 日本語 😀',
      'No category',
    ]);
    expect(rows.map((row) => row[6])).toEqual(['6', '3', '1', '0', '2']);
  });

  it('keeps every special character of a label, and protects the one that would run as a formula', () => {
    expect(rows[1][4]).toBe('R&D, "Labs"\nlate');
    expect(rows[3][4]).toBe('Café 日本語 😀');
    expect(rows[2][4].startsWith("'=")).toBe(true);
  });

  it('writes the share as the API gives it, and the slug of a category, empty for none', () => {
    expect(rows.map((row) => row[7])).toEqual(data.categories.map((row) => String(row.share)));
    expect(rows[0][5]).toBe('ai-tech');
    expect(rows[4][5]).toBe('');
  });

  it('keeps an unavailable share unavailable, in the table words, never as 0', () => {
    const empty = categoryCsv(makeCategories([['Gaming', 0, 'gaming']]));
    const parsed = parseCsv(empty.text).slice(1);

    expect(parsed.map((row) => row[7])).toEqual(['Not applicable', 'Not applicable']);
    expect(parsed.map((row) => row[6])).toEqual(['0', '0']);
  });

  it('repeats the window of the response on every row', () => {
    for (const row of rows) {
      expect(row.slice(0, 4)).toEqual([
        'Last 30 days',
        data.windowStart,
        data.windowEnd,
        data.generatedAt,
      ]);
    }
  });
});
