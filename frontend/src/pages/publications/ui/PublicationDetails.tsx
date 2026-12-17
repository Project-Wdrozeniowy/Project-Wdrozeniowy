import { Link } from 'react-router';
import PublicationVisibilityControl from '@/features/publication-visibility/PublicationVisibilityControl';
import {
  FOCUS_CLASS,
  INSIGHTS_LINK_TEXT,
  PERIOD_DAYS,
} from '@/pages/publications/config/publications.const';
import {
  countText,
  openingsText,
  totalOpeningsText,
} from '@/pages/publications/lib/publicationsView';
import type { OwnPostMetricsDto } from '@/shared/api/generated/models/ownPostMetricsDto.dto';
import type { OwnPostMetricsPageDtoOpeningsCoverage } from '@/shared/api/generated/models/ownPostMetricsPageDtoOpeningsCoverage.dto';
import type { OwnPostMetricsPageDtoPeriod } from '@/shared/api/generated/models/ownPostMetricsPageDtoPeriod.dto';
import { POST_INSIGHTS_HASH } from '@/shared/constants/postInsights.const';
import { cn } from '@/shared/lib/cn';

interface PublicationDetailsProps {
  post: OwnPostMetricsDto;
  href: string;
  period: OwnPostMetricsPageDtoPeriod;
  coverage: OwnPostMetricsPageDtoOpeningsCoverage;
}

/** Every number of a post, each named with what it counts over. */
export default function PublicationDetails({
  post,
  href,
  period,
  coverage,
}: PublicationDetailsProps) {
  const values = [
    [`Openings, ${PERIOD_DAYS[period]}`, openingsText(post.openingsInWindow)],
    [`Comments, ${PERIOD_DAYS[period]}`, countText(post.commentsInWindow)],
    ['Score now', countText(post.currentVoteScore)],
    ['Up now', countText(post.currentUpvotes)],
    ['Down now', countText(post.currentDownvotes)],
    ['All-time openings', totalOpeningsText(post.totalOpenings, coverage)],
    ['All-time comments', countText(post.totalComments)],
  ];

  return (
    <div className="mt-3 flex flex-col items-start gap-3 rounded-xl bg-raised p-4">
      <dl className="grid w-full grid-cols-2 sm:grid-cols-4 gap-3">
        {values.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-fg-subtle">{label}</dt>
            <dd className="m-0 font-semibold text-fg">{value}</dd>
          </div>
        ))}
      </dl>
      {/* The own list holds the author's posts, drafts included: withdrawing and restoring live here. */}
      <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-2">
        <Link
          to={`${href}${POST_INSIGHTS_HASH}`}
          aria-label={`${INSIGHTS_LINK_TEXT} of ${post.title}`}
          className={cn('rounded text-sm font-semibold text-accent', FOCUS_CLASS)}
        >
          {INSIGHTS_LINK_TEXT}
        </Link>
        <PublicationVisibilityControl slug={post.slug} status={post.status} />
      </div>
    </div>
  );
}
