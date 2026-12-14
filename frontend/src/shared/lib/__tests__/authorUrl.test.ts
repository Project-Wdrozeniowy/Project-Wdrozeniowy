import { authorHref } from '@/shared/lib/authorUrl';

describe('authorHref', () => {
  it('is the public page of the author, by username', () => {
    expect(authorHref('alice')).toBe('/users/alice');
    expect(authorHref('ivan_petrov')).toBe('/users/ivan_petrov');
  });

  it.each(['a b', 'a/b', 'a?b', 'a#b', 'a%b', 'ä😀', '..', 'a&b=c'])(
    'encodes %j, so it stays one path segment that reads back as the same name',
    (username) => {
      const href = authorHref(username);

      expect(href.startsWith('/users/')).toBe(true);
      const segment = href.slice('/users/'.length);
      expect(segment).not.toMatch(/[/?#\s]/);
      expect(decodeURIComponent(segment)).toBe(username);
    }
  );
});
