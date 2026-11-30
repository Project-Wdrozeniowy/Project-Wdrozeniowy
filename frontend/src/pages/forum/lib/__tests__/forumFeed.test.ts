import {
  countActiveFilters,
  parsePageParam,
  parseTagParam,
  searchHref,
  sortTabHref,
  topicToCategorySlug,
  withoutFilters,
  withTopic,
} from '@/pages/forum/lib/forumFeed';

const params = (query: string) => new URLSearchParams(query);

describe('parsePageParam', () => {
  it('converts the 1-based URL page to the 0-based API page', () => {
    expect(parsePageParam('1')).toBe(0);
    expect(parsePageParam('2')).toBe(1);
    expect(parsePageParam('10')).toBe(9);
  });

  it.each([
    null,
    '',
    '0',
    '-1',
    'abc',
    '1.5',
    ' 2',
    '2 ',
    '1e3',
    '99999999999999999999',
    '1000000',
  ])('falls back to the first page for %s', (value) => {
    expect(parsePageParam(value)).toBe(0);
  });
});

describe('topicToCategorySlug', () => {
  it('maps a topic label to its category slug', () => {
    expect(topicToCategorySlug('AI / Tech')).toBe('ai');
    expect(topicToCategorySlug('Gaming')).toBe('gaming');
  });

  it('returns undefined for unknown labels', () => {
    expect(topicToCategorySlug('Nonsense')).toBeUndefined();
    expect(topicToCategorySlug('')).toBeUndefined();
  });
});

describe('parseTagParam', () => {
  it('reads the tag and trims it', () => {
    expect(parseTagParam('spring-boot')).toBe('spring-boot');
    expect(parseTagParam('  react ')).toBe('react');
  });

  it('means no filter for a missing or blank tag', () => {
    expect(parseTagParam(null)).toBeUndefined();
    expect(parseTagParam('   ')).toBeUndefined();
  });

  it('keeps an unknown tag, so the feed shows it empty instead of unfiltered', () => {
    expect(parseTagParam('no-such-tag')).toBe('no-such-tag');
  });

  it('never cuts a long tag into a different one', () => {
    expect(parseTagParam('a'.repeat(300))).toHaveLength(300);
  });
});

describe('searchHref', () => {
  it('writes the parameters after the path, and nothing for none', () => {
    expect(searchHref('/forum', params('sort=top&page=2'))).toBe('/forum?sort=top&page=2');
    expect(searchHref('/forum', params(''))).toBe('/forum');
  });
});

describe('sortTabHref', () => {
  it('writes the order, and does not write the default one (new)', () => {
    expect(sortTabHref('/forum', params(''), 'top')).toBe('/forum?sort=top');
    expect(sortTabHref('/forum', params('sort=top'), 'new')).toBe('/forum');
  });

  it('keeps every filter, and drops the page, because another order has other pages', () => {
    expect(sortTabHref('/forum', params('topic=Gaming&tag=react&page=3'), 'top')).toBe(
      '/forum?topic=Gaming&tag=react&sort=top'
    );
    expect(sortTabHref('/forum', params('sort=top&topic=Gaming&page=3'), 'new')).toBe(
      '/forum?topic=Gaming'
    );
  });

  it('keeps the analytics dates and category', () => {
    const query = 'createdFrom=2026-11-01T00%3A00%3A00Z&categoryId=4&page=2';
    expect(sortTabHref('/forum', params(query), 'top')).toBe(
      '/forum?createdFrom=2026-11-01T00%3A00%3A00Z&categoryId=4&sort=top'
    );
  });
});

describe('withTopic', () => {
  it('sets the topic and drops the page, keeping the order, the tag and the dates', () => {
    const next = withTopic(
      params('sort=top&tag=react&page=2&createdFrom=2026-11-01T00:00:00Z'),
      'Gaming'
    );
    expect(next.get('topic')).toBe('Gaming');
    expect(next.get('sort')).toBe('top');
    expect(next.get('tag')).toBe('react');
    expect(next.get('createdFrom')).toBe('2026-11-01T00:00:00Z');
    expect(next.has('page')).toBe(false);
  });

  it('replaces the analytics category, which is the same choice', () => {
    const next = withTopic(params('categoryId=4&categoryName=Gaming&uncategorized=true'), 'News');
    expect(next.get('topic')).toBe('News');
    expect(['categoryId', 'categoryName', 'uncategorized'].some((key) => next.has(key))).toBe(
      false
    );
  });

  it('removes the topic for All', () => {
    expect(withTopic(params('topic=Gaming&sort=top'), 'All').toString()).toBe('sort=top');
  });
});

describe('withoutFilters', () => {
  it('drops the topic, the tag, the analytics filters and the page, and keeps the order', () => {
    const next = withoutFilters(
      params(
        'sort=top&topic=Gaming&tag=react&page=3&createdFrom=2026-11-01T00:00:00Z&createdTo=2026-11-02T00:00:00Z&categoryId=4&categoryName=Gaming'
      )
    );
    expect(next.toString()).toBe('sort=top');
  });
});

describe('countActiveFilters', () => {
  it('is 0 for a feed with no filter, whatever its order and page', () => {
    expect(countActiveFilters(params(''))).toBe(0);
    expect(countActiveFilters(params('sort=top&page=3'))).toBe(0);
    expect(countActiveFilters(params('topic=All'))).toBe(0);
  });

  it('counts the topic, the tag, the dates and the category once each', () => {
    expect(countActiveFilters(params('topic=Gaming'))).toBe(1);
    expect(countActiveFilters(params('topic=Gaming&tag=react'))).toBe(2);
    expect(
      countActiveFilters(
        params('createdFrom=2026-11-01T00:00:00Z&createdTo=2026-11-02T00:00:00Z&categoryId=4')
      )
    ).toBe(2);
    expect(
      countActiveFilters(params('topic=Gaming&tag=react&createdFrom=2026-11-01T00:00:00Z'))
    ).toBe(3);
  });

  it('does not count an unknown topic or a blank tag', () => {
    expect(countActiveFilters(params('topic=Nonsense&tag=%20'))).toBe(0);
  });

  it('counts a link it cannot read as one filter', () => {
    expect(countActiveFilters(params('createdFrom=not-a-date'))).toBe(1);
  });
});
