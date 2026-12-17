import { useEffect, useId } from 'react';
import { Link } from 'react-router';
import { EditPostButton } from '@/features/edit-post/EditPostButton';
import OwnPostVisibility from '@/features/publication-visibility/OwnPostVisibility';
import WithdrawnNotice from '@/features/publication-visibility/WithdrawnNotice';
import { fullDate, postBadges } from '@/pages/post/lib/postView';
import ShareButton from '@/features/post-interactions/ShareButton';
import SubscribeButton from '@/features/post-subscription/SubscribeButton';
import ActionButton from '@/features/post-interactions/ActionButton';
import ActionLink from '@/features/post-interactions/ActionLink';
import { PostVoteColumn } from '@/features/post-interactions/PostVoteColumn';
import type { PostDto as Post } from '@/shared/api/generated/models/postDto.dto';
import { authorName, initialOf } from '@/shared/lib/author';
import { authorHref } from '@/shared/lib/authorUrl';
import { topicHref } from '@/shared/lib/topicUrl';
import CategoryChip from '@/shared/ui/CategoryChip';
import { CommentIcon, SaveIcon } from '@/shared/ui/icons';
import Markdown from '@/shared/ui/Markdown';
import { pageTitle } from '@/shared/lib/pageTitle';
import { formatTimeAgo } from '@/utils/format';
import { ACTION_UNAVAILABLE_HINT, PostTagLinks, commentsLabel } from '@/widgets/post-feed';
import AnalyticsButton from './AnalyticsButton';

interface PostArticleProps {
  post: Post;
  analytics?: { available: boolean; open: boolean; targetId: string; onToggle: () => void };
}

/**
 * The post of the thread page. The text is user content written in Markdown (the API says so), shown
 * by `Markdown`, which allows no raw HTML, no script and no remote images.
 */
export default function PostArticle({ post, analytics }: PostArticleProps) {
  useEffect(() => {
    document.title = pageTitle(post.title);
  }, [post.title]);
  const titleId = useId();
  const name = authorName(post.author);
  const badges = postBadges(post);

  return (
    <article
      aria-labelledby={titleId}
      className="bg-surface rounded-xl p-4 sm:p-6 flex gap-4 border border-line"
    >
      <PostVoteColumn postId={post.id} score={post.voteScore} myVote={post.myVote} />

      <div className="flex-1 min-w-0 flex flex-col gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div
            aria-hidden="true"
            className="w-6 h-6 rounded-full bg-raised flex items-center justify-center shrink-0"
          >
            <span className="text-fg text-xs font-bold">{initialOf(name)}</span>
          </div>
          <Link
            to={authorHref(post.author.username)}
            className="text-fg font-semibold text-sm hover:text-accent focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            {name}
          </Link>
          <time
            dateTime={post.createdAt}
            title={fullDate(post.createdAt)}
            className="text-fg-subtle text-xs"
          >
            • {formatTimeAgo(post.createdAt)}
          </time>
          {badges.map((badge) => (
            <span
              key={badge}
              className="bg-blue-600 text-white text-xs font-semibold px-2 py-0.5 rounded"
            >
              {badge}
            </span>
          ))}
        </div>

        <WithdrawnNotice post={post} />

        <h1 id={titleId} className="text-fg font-bold text-2xl leading-snug break-words">
          {post.title}
        </h1>

        {post.category && (
          <CategoryChip
            name={post.category.name}
            slug={post.category.slug}
            href={topicHref({ name: post.category.name, slug: post.category.slug })}
          />
        )}

        <PostTagLinks
          tags={post.tags.map(({ name: tagName, slug }) => ({ name: tagName, slug }))}
        />

        <Markdown>{post.content}</Markdown>

        <div className="flex items-center gap-2 flex-wrap">
          <ActionLink
            icon={<CommentIcon />}
            label={commentsLabel(post.commentCount)}
            to="#comments"
            replace
          />
          <ShareButton key={post.slug} slug={post.slug} draft={post.status === 'DRAFT'} />
          <ActionButton icon={<SaveIcon />} label="Save" disabled title={ACTION_UNAVAILABLE_HINT} />
          <SubscribeButton slug={post.slug} subscribed={post.subscribed} />
          <EditPostButton post={post} />
          <OwnPostVisibility post={post} />
          {analytics && <AnalyticsButton {...analytics} />}
        </div>
      </div>
    </article>
  );
}
