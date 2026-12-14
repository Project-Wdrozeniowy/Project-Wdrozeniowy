// Component/model fixtures do not replace real backend acceptance owned by PWDRZ-67.
import { AxiosError } from 'axios';
import {
  COMMENT_EDIT_ERROR,
  COMMENT_EDIT_FORBIDDEN,
  COMMENT_EDIT_GONE,
  COMMENT_EDIT_SIGNED_OUT,
} from '../comment.const';
import {
  canDeleteComment,
  canEditComment,
  canReplyToComment,
  editErrorMessage,
  isCommentDeleted,
} from '../comments';
import type { Comment } from '@/shared/api/forum/comment.dto';
import type { UserProfileDto as UserProfile } from '@/shared/api/generated/models/userProfileDto.dto';

function makeUser(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 1,
    username: 'alice',
    displayName: 'Alice',
    avatarUrl: null,
    bio: null,
    role: 'USER',
    status: 'ACTIVE',
    postCount: 0,
    commentCount: 0,
    createdAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeComment(overrides: Partial<Comment> = {}): Comment {
  return {
    id: 10,
    postId: 1,
    parentId: null,
    content: 'hello',
    status: 'VISIBLE',
    voteScore: 0,
    depth: 0,
    author: { id: 1, username: 'alice', displayName: 'Alice', avatarUrl: null, role: 'USER' },
    replies: [],
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('isCommentDeleted', () => {
  it('is true only for DELETED comments', () => {
    expect(isCommentDeleted(makeComment({ status: 'DELETED' }))).toBe(true);
    expect(isCommentDeleted(makeComment({ status: 'VISIBLE' }))).toBe(false);
  });
});

describe('canDeleteComment', () => {
  it('allows the author', () => {
    expect(canDeleteComment(makeComment(), makeUser({ id: 1 }))).toBe(true);
  });

  it('allows moderators and admins on other users’ comments', () => {
    expect(canDeleteComment(makeComment(), makeUser({ id: 2, role: 'MODERATOR' }))).toBe(true);
    expect(canDeleteComment(makeComment(), makeUser({ id: 3, role: 'ADMIN' }))).toBe(true);
  });

  it('denies other regular users', () => {
    expect(canDeleteComment(makeComment(), makeUser({ id: 2 }))).toBe(false);
  });

  it('denies guests', () => {
    expect(canDeleteComment(makeComment(), null)).toBe(false);
  });

  it('denies deleting an already deleted comment', () => {
    const deleted = makeComment({ status: 'DELETED', content: null, author: null });
    expect(canDeleteComment(deleted, makeUser({ role: 'ADMIN' }))).toBe(false);
  });
});

describe('canReplyToComment', () => {
  it('requires a signed-in user', () => {
    expect(canReplyToComment(makeComment(), null)).toBe(false);
    expect(canReplyToComment(makeComment(), makeUser())).toBe(true);
  });

  it('is allowed up to depth 4 and blocked at the maximum depth', () => {
    expect(canReplyToComment(makeComment({ depth: 4 }), makeUser())).toBe(true);
    expect(canReplyToComment(makeComment({ depth: 5 }), makeUser())).toBe(false);
  });

  it('is blocked for deleted comments', () => {
    expect(canReplyToComment(makeComment({ status: 'DELETED' }), makeUser())).toBe(false);
  });
});

describe('canEditComment', () => {
  it('allows the author of a visible comment on an open post', () => {
    expect(canEditComment(makeComment(), makeUser({ id: 1 }), false)).toBe(true);
  });

  it('does not allow another member, a guest, or a moderator or admin for a comment that is not theirs', () => {
    expect(canEditComment(makeComment(), makeUser({ id: 2 }), false)).toBe(false);
    expect(canEditComment(makeComment(), null, false)).toBe(false);
    expect(canEditComment(makeComment(), makeUser({ id: 2, role: 'MODERATOR' }), false)).toBe(
      false
    );
    expect(canEditComment(makeComment(), makeUser({ id: 2, role: 'ADMIN' }), false)).toBe(false);
  });

  it('does not allow a deleted comment, even the author', () => {
    expect(
      canEditComment(
        makeComment({ status: 'DELETED', content: null, author: null }),
        makeUser(),
        false
      )
    ).toBe(false);
    expect(canEditComment(makeComment({ status: 'DELETED' }), makeUser(), false)).toBe(false);
  });

  it('does not allow a hidden comment', () => {
    expect(canEditComment(makeComment({ status: 'HIDDEN' }), makeUser(), false)).toBe(false);
  });

  it('does not allow anything on a locked post: the server refuses it', () => {
    expect(canEditComment(makeComment(), makeUser(), true)).toBe(false);
  });
});

describe('editErrorMessage', () => {
  const http = (status: number, data: unknown = {}) =>
    new AxiosError('failed', 'ERR', undefined, undefined, { status, data } as never);

  it('says a comment can no longer be edited for a 403, and that it is gone for a 404', () => {
    expect(editErrorMessage(http(403))).toBe(COMMENT_EDIT_FORBIDDEN);
    expect(editErrorMessage(http(404))).toBe(COMMENT_EDIT_GONE);
  });

  it('shows what the server says about a rejected text (a 400), which is useful and safe', () => {
    expect(editErrorMessage(http(400, { detail: 'content must not be blank' }))).toBe(
      'content must not be blank'
    );
    expect(editErrorMessage(http(400, {}))).toBe(COMMENT_EDIT_ERROR);
  });

  it('says the session has ended for a 401, and never leaves the form without a word', () => {
    expect(editErrorMessage(http(401))).toBe(COMMENT_EDIT_SIGNED_OUT);
    expect(editErrorMessage(http(401))).not.toBe('');
  });

  it('never shows the text of a server failure or of a network error', () => {
    expect(editErrorMessage(http(500, { detail: 'PSQLException secret-host' }))).toBe(
      COMMENT_EDIT_ERROR
    );
    expect(editErrorMessage(http(503))).toBe(COMMENT_EDIT_ERROR);
    expect(editErrorMessage(new Error('Network Error'))).toBe(COMMENT_EDIT_ERROR);
  });
});
