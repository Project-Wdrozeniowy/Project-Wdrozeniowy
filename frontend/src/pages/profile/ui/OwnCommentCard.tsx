import { Link } from 'react-router';
import {
  OWN_COMMENTS_DESTINATION_PREFIX,
  OWN_COMMENT_UNAVAILABLE_FALLBACK,
  OWN_COMMENT_UNAVAILABLE_TEXT,
} from '@/pages/profile/config/ownComments.const';
import type { OwnCommentDto } from '@/shared/api/generated/models/ownCommentDto.dto';
import { commentHref } from '@/shared/lib/commentAnchor';
import { formatDate } from '@/shared/lib/formatDate';

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long' });

interface OwnCommentCardProps {
  comment: OwnCommentDto;
}

/** One own comment: an excerpt, when it was written, and where it can be read now. */
export default function OwnCommentCard({ comment }: OwnCommentCardProps) {
  const { available, postSlug, postTitle, commentId, unavailableReason } = comment.destination;
  const reason = unavailableReason
    ? OWN_COMMENT_UNAVAILABLE_TEXT[unavailableReason]
    : OWN_COMMENT_UNAVAILABLE_FALLBACK;

  return (
    <article className="bg-surface rounded-xl p-4 flex flex-col gap-2 border border-line">
      <p className="text-fg text-sm whitespace-pre-wrap break-words line-clamp-3">
        {comment.content}
      </p>
      <time dateTime={comment.createdAt} className="text-fg-subtle text-xs">
        {formatDate(comment.createdAt, dateFormat)}
      </time>
      {available && postSlug && postTitle && commentId ? (
        <p className="border-t border-line pt-2 text-sm text-fg-subtle break-words">
          {OWN_COMMENTS_DESTINATION_PREFIX}{' '}
          <Link
            to={commentHref(postSlug, commentId)}
            className="font-semibold text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            {postTitle}
          </Link>
        </p>
      ) : (
        <p className="rounded-lg bg-raised px-3 py-2 text-sm text-fg-muted">{reason}</p>
      )}
    </article>
  );
}
