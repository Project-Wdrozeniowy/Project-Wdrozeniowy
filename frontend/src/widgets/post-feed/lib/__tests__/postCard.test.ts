import { PINNED_BADGE_LABEL } from '@/widgets/post-feed/config/postCard.const';
import { toPostCardData } from '@/widgets/post-feed/lib/postCard';
import type { PostSummaryDto as PostSummary } from '@/shared/api/generated/models/postSummaryDto.dto';

const NOW = Date.parse('2026-10-10T12:00:00Z');

const summary: PostSummary = {
  id: 42,
  title: 'Hello',
  slug: 'hello world',
  status: 'PUBLISHED',
  pinned: false,
  viewCount: 5,
  voteScore: 7,
  myVote: null,
  tags: [],
  commentCount: 3,
  category: {
    id: 1,
    name: 'Gaming',
    slug: 'gaming',
    description: null,
    displayOrder: 1,
    visible: true,
    createdAt: '2026-10-01T00:00:00Z',
  },
  author: { id: 1, username: 'alice', displayName: 'Alice A.', avatarUrl: null, role: 'USER' },
  lastActivityAt: '2026-10-10T10:00:00Z',
  createdAt: '2026-10-10T10:00:00Z',
};

describe('toPostCardData', () => {
  it('maps the API summary to what the card renders', () => {
    expect(toPostCardData(summary, NOW)).toEqual({
      id: '42',
      slug: summary.slug,
      username: 'Alice A.',
      authorUsername: 'alice',
      userInitial: 'A',
      timeAgo: '2 hours ago',
      badge: null,
      category: 'Gaming',
      categorySlug: 'gaming',
      title: 'Hello',
      excerpt: null,
      votes: 7,
      comments: 3,
      tags: [],
      voting: { postId: 42, myVote: null },
    });
  });

  it('keeps the username apart from the name shown: the name can be a display name, the link needs the username', () => {
    const data = toPostCardData(
      { ...summary, author: { ...summary.author, username: 'a b', displayName: 'Some One' } },
      NOW
    );

    expect(data.username).toBe('Some One');
    expect(data.authorUsername).toBe('a b');
  });

  it('falls back to the username when there is no display name', () => {
    const data = toPostCardData(
      { ...summary, author: { ...summary.author, displayName: null } },
      NOW
    );
    expect(data.username).toBe('alice');
    expect(data.userInitial).toBe('A');
  });

  it('takes the whole first character, even an emoji, as the initial', () => {
    const data = toPostCardData(
      { ...summary, author: { ...summary.author, displayName: '😀 Bob' } },
      NOW
    );
    expect(data.userInitial).toBe('😀');
  });

  it('treats a blank display name as missing', () => {
    const data = toPostCardData(
      { ...summary, author: { ...summary.author, displayName: '  ' } },
      NOW
    );
    expect(data.username).toBe('alice');
  });

  it('handles a post without a category', () => {
    const data = toPostCardData({ ...summary, category: null }, NOW);
    expect(data.category).toBeNull();
    expect(data.categorySlug).toBeNull();
  });

  it('has no tags for a post without any', () => {
    expect(toPostCardData(summary, NOW).tags).toEqual([]);
  });

  it('keeps the tags of a listed post, the real feed shape, as links data', () => {
    // A PostSummary from the feed: compact tags, no post text, no `subscribed`.
    const listed: PostSummary = {
      ...summary,
      tags: [
        { id: 2, name: 'react', slug: 'react', postCount: 4 },
        { id: 7, name: 'Spring Boot', slug: 'spring-boot', postCount: 9 },
      ],
    };
    expect(toPostCardData(listed, NOW).tags).toEqual([
      { name: 'react', slug: 'react' },
      { name: 'Spring Boot', slug: 'spring-boot' },
    ]);
  });

  it('keeps the tags of a full post as links data', () => {
    const post = {
      ...summary,
      content: 'text',
      subscribed: false,
      updatedAt: '2026-10-10T10:00:00Z',
      tags: [
        { id: 1, name: 'react', slug: 'react', postCount: 4 },
        { id: 2, name: 'Spring Boot', slug: 'spring-boot', postCount: 9 },
      ],
    };
    expect(toPostCardData(post, NOW).tags).toEqual([
      { name: 'react', slug: 'react' },
      { name: 'Spring Boot', slug: 'spring-boot' },
    ]);
  });

  it('does not break on a null tags field', () => {
    const data = toPostCardData({ ...summary, tags: null } as unknown as PostSummary, NOW);
    expect(data.tags).toEqual([]);
  });

  it('marks pinned posts', () => {
    expect(toPostCardData({ ...summary, pinned: true }, NOW).badge).toBe(PINNED_BADGE_LABEL);
  });
});

/** Captured from GET /api/forum/posts on the real backend (Postgres + Flyway schema). */
const REAL_API_ITEM: PostSummary = {
  author: { id: 1, username: 'alice', displayName: null, avatarUrl: null, role: 'USER' },
  category: {
    id: 2,
    name: 'Gaming',
    slug: 'gaming',
    description: null,
    displayOrder: 2,
    visible: true,
    createdAt: '2026-10-10T22:39:00.830154Z',
  },
  commentCount: 0,
  createdAt: '2026-10-10T22:39:12.674315Z',
  id: 8,
  lastActivityAt: '2026-10-10T22:39:12.67421Z',
  pinned: false,
  slug: 'gaming-post-3',
  status: 'PUBLISHED',
  tags: [],
  title: 'Gaming post 3',
  viewCount: 0,
  voteScore: 0,
  myVote: null,
};

describe('toPostCardData with a real API response', () => {
  it('maps the payload the backend actually returns (no display name, no excerpt)', () => {
    const now = Date.parse('2026-10-10T22:49:13Z');
    expect(toPostCardData(REAL_API_ITEM, now)).toEqual({
      id: '8',
      slug: 'gaming-post-3',
      username: 'alice',
      authorUsername: 'alice',
      userInitial: 'A',
      timeAgo: '10 minutes ago',
      badge: null,
      category: 'Gaming',
      categorySlug: 'gaming',
      title: 'Gaming post 3',
      excerpt: null,
      votes: 0,
      comments: 0,
      tags: [],
      voting: { postId: 8, myVote: null },
    });
  });
});

describe('voting data', () => {
  it("carries the user's own vote of an API post", () => {
    const myVote = { id: 9, voteType: 'DOWN' as const };
    expect(toPostCardData({ ...summary, myVote }, NOW).voting).toEqual({ postId: 42, myVote });
  });
});
