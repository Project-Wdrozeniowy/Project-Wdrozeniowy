import {
  barShare,
  coverageNotice,
  openingsText,
  parsePage,
  parsePeriod,
  parseSort,
  sortValue,
  totalOpeningsText,
  windowLabel,
} from '@/pages/publications/lib/publicationsView';
import type { OwnPostMetricsDto } from '@/shared/api/generated/models/ownPostMetricsDto.dto';

const post: OwnPostMetricsDto = {
  postId: 1,
  title: 'A',
  slug: 'a',
  status: 'PUBLISHED',
  createdAt: '2026-10-02T08:30:00Z',
  openingsInWindow: 24,
  commentsInWindow: 5,
  currentVoteScore: -2,
  currentUpvotes: 1,
  currentDownvotes: 3,
  totalOpenings: 180,
  totalComments: 31,
};

describe('the address parameters', () => {
  it('accepts what the API offers and falls back for anything else', () => {
    expect(parsePeriod('30d')).toBe('30d');
    expect(parsePeriod('1y')).toBe('7d');
    expect(parsePeriod(null)).toBe('7d');
    expect(parseSort('comments')).toBe('comments');
    expect(parseSort('nonsense')).toBe('openings');
    expect(parsePage('3')).toBe(3);
    for (const value of [null, '0', '-1', '1.5', 'x']) expect(parsePage(value)).toBe(1);
  });
});

describe('the number of a row', () => {
  it('follows the chosen order, and Newest shows openings', () => {
    expect(sortValue(post, 'openings')).toBe(24);
    expect(sortValue(post, 'comments')).toBe(5);
    expect(sortValue(post, 'voteScore')).toBe(-2);
    expect(sortValue(post, 'createdAt')).toBe(24);
  });

  it('keeps an unknown number unknown, never zero', () => {
    expect(sortValue({ ...post, openingsInWindow: null }, 'openings')).toBeNull();
    expect(openingsText(null)).toBe('Not collected');
    expect(openingsText(0)).toBe('0');
    expect(openingsText(1200)).toBe('1,200');
    expect(totalOpeningsText(0, 'NONE')).toBe('Not collected');
    expect(totalOpeningsText(0, 'FULL')).toBe('0');
  });

  it('draws a bar as a share of the largest on the page, none for unknown or not positive', () => {
    expect(barShare(8, 24)).toBeCloseTo(1 / 3);
    expect(barShare(0, 24)).toBe(0);
    expect(barShare(-2, 24)).toBe(0);
    expect(barShare(null, 24)).toBe(0);
    expect(barShare(0, 0)).toBe(0);
  });
});

describe('the window', () => {
  it('is worded as UTC days, the end being exclusive', () => {
    expect(windowLabel('2026-12-05T00:00:00Z', '2026-12-12T00:00:00Z')).toBe(
      '5 Dec – 11 Dec (UTC)'
    );
  });

  it('says how far openings were collected, and nothing when fully', () => {
    expect(coverageNotice('FULL', '2026-11-01T00:00:00Z')).toBeNull();
    expect(coverageNotice('PARTIAL', '2026-12-08T10:15:00Z')).toBe(
      'Openings are counted from 8 Dec, so they cover only part of this period.'
    );
    expect(coverageNotice('NONE', '2026-12-20T00:00:00Z')).toBe(
      'Openings were not collected in this period.'
    );
  });
});
