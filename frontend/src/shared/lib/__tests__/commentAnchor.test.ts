import { commentAnchorId, commentHref, parseCommentHash } from '@/shared/lib/commentAnchor';

describe('the address of one comment', () => {
  it('names the post and the comment', () => {
    expect(commentAnchorId(55)).toBe('comment-55');
    expect(commentHref('hello world', 55)).toBe('/forum/hello%20world#comment-55');
  });

  it('reads the comment back from the fragment', () => {
    expect(parseCommentHash('#comment-55')).toBe(55);
  });

  it.each(['', '#comments', '#comment-', '#comment-0', '#comment-1a', '#insights'])(
    'names no comment for "%s"',
    (hash) => expect(parseCommentHash(hash)).toBeNull()
  );
});
