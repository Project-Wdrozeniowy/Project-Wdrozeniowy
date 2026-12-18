import { Link } from 'react-router';
import MuteButton from '@/features/post-subscription/MuteButton';
import type { PostSummaryDto as PostSummary } from '@/shared/api/generated/models/postSummaryDto.dto';
import { postHref } from '@/shared/lib/searchUrl';
import { topicHref } from '@/shared/lib/topicUrl';
import CategoryChip from '@/shared/ui/CategoryChip';
import { watchedCommentsLabel } from '@/widgets/post-feed/config/subscriptions.const';

interface WatchedRowProps {
  post: PostSummary;
  onMuted: () => void;
}

/** One watched discussion: its title (a link), its category and comments, and a Mute button. */
export default function WatchedRow({ post, onMuted }: WatchedRowProps) {
  return (
    <li className="flex items-center justify-between gap-4 px-4 py-3 border-b border-line last:border-b-0">
      <div className="flex flex-col gap-2 min-w-0">
        <Link
          to={postHref(post.slug)}
          className="text-fg font-semibold wrap-anywhere hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
        >
          {post.title}
        </Link>
        <div className="flex items-center flex-wrap gap-x-3 gap-y-1">
          {post.category && (
            <CategoryChip
              name={post.category.name}
              slug={post.category.slug}
              href={topicHref({ name: post.category.name, slug: post.category.slug })}
            />
          )}
          <span className="text-fg-subtle text-sm">{watchedCommentsLabel(post.commentCount)}</span>
        </div>
      </div>
      <MuteButton slug={post.slug} title={post.title} onMuted={onMuted} />
    </li>
  );
}
