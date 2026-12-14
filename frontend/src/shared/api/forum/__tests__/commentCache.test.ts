import type { InfiniteData } from '@tanstack/react-query';
import type { PagedResponse } from '@/shared/api/client/pagination.dto';
import type { Comment } from '@/shared/api/forum/comment.dto';
import { replaceEdited } from '@/shared/api/forum/commentCache';

function comment(id: number, overrides: Partial<Comment> = {}): Comment {
  return {
    id,
    postId: 10,
    parentId: null,
    content: `Comment ${id}`,
    status: 'VISIBLE',
    voteScore: id,
    depth: 0,
    author: { id: 1, username: 'alice', displayName: 'Alice', avatarUrl: null, role: 'USER' },
    replies: [],
    createdAt: '2026-10-10T10:00:00Z',
    updatedAt: '2026-10-10T10:00:00Z',
    ...overrides,
  };
}

const page = (content: Comment[], number: number): PagedResponse<Comment> => ({
  content,
  page: number,
  size: 2,
  totalElements: 4,
  totalPages: 2,
  first: number === 0,
  last: number === 1,
});

const thread = (): InfiniteData<PagedResponse<Comment>> => ({
  pages: [
    page(
      [
        comment(1, {
          replies: [
            comment(5, { depth: 1, parentId: 1, replies: [comment(6, { depth: 2, parentId: 5 })] }),
          ],
        }),
        comment(2),
      ],
      0
    ),
    page([comment(3), comment(4)], 1),
  ],
  pageParams: [0, 1],
});

// What the server answers to an edit: the changed fields, and no replies (it does not load them).
const answer = (id: number, content: string): Comment =>
  comment(id, { content, updatedAt: '2026-10-11T08:00:00Z', voteScore: 999, replies: [] });

describe('replaceEdited', () => {
  it('puts the new text and the update time on a root comment, and keeps its place', () => {
    const result = replaceEdited(thread(), answer(2, 'Edited text'))!;

    expect(result.pages[0].content.map((entry) => entry.id)).toEqual([1, 2]);
    expect(result.pages[0].content[1]).toMatchObject({
      content: 'Edited text',
      updatedAt: '2026-10-11T08:00:00Z',
    });
  });

  it('finds a comment on another page and one deep in the replies', () => {
    const onSecond = replaceEdited(thread(), answer(4, 'Page two'))!;
    expect(onSecond.pages[1].content[1].content).toBe('Page two');

    const deep = replaceEdited(thread(), answer(6, 'Deep'))!;
    expect(deep.pages[0].content[0].replies[0].replies[0].content).toBe('Deep');
  });

  it('keeps everything the answer does not carry: replies, votes, author, depth and time of creation', () => {
    const result = replaceEdited(thread(), answer(1, 'Edited root'))!;
    const edited = result.pages[0].content[0];

    expect(edited.replies.map((reply) => reply.id)).toEqual([5]);
    expect(edited.replies[0].replies.map((reply) => reply.id)).toEqual([6]);
    expect(edited.voteScore).toBe(1);
    expect(edited.createdAt).toBe('2026-10-10T10:00:00Z');
    expect(edited.author?.username).toBe('alice');
    expect(edited.depth).toBe(0);
  });

  it('leaves every other comment untouched, and the same objects', () => {
    const before = thread();
    const result = replaceEdited(before, answer(2, 'x'))!;

    expect(result.pages[1]).toBe(before.pages[1]);
    expect(result.pages[0].content[0]).toBe(before.pages[0].content[0]);
  });

  it('returns the same object when the comment is not in the thread', () => {
    const before = thread();

    expect(replaceEdited(before, answer(99, 'x'))).toBe(before);
  });

  it('does not invent a thread that is not loaded', () => {
    expect(replaceEdited(undefined, answer(1, 'x'))).toBeUndefined();
  });

  it('does not bring a deleted comment back: only a visible one takes the text', () => {
    const before = thread();
    before.pages[1].content[0] = comment(3, { status: 'DELETED', content: null, author: null });

    expect(replaceEdited(before, answer(3, 'Back from the dead'))).toBe(before);
  });
});
