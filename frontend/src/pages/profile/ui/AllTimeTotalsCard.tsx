import { useId } from 'react';
import {
  PROFILE_FIGURE_LABELS,
  PROFILE_LAST_ACTIVE_LABEL,
  PROFILE_LAST_ACTIVE_UNKNOWN_TEXT,
  PROFILE_NO_ACTIVITY_TEXT,
} from '@/pages/profile/config/profileView.const';
import {
  TOTALS_DESCRIPTION,
  TOTALS_ERROR_TEXT,
  TOTALS_LOADING_LABEL,
  TOTALS_TITLE,
} from '@/pages/profile/config/profileActivity.const';
import { useMyActivitySummary } from '@/shared/api/analytics/useMyActivitySummary';
import { formatDate } from '@/shared/lib/formatDate';
import DividedCard from '@/shared/ui/DividedCard';
import {
  BallotIcon,
  CalendarIcon,
  CommentIcon,
  PostIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
} from '@/shared/ui/icons';
import QueryState from '@/shared/ui/QueryState';
import SkeletonStatus from '@/shared/ui/SkeletonStatus';
import FigureTile from './FigureTile';

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long' });

/**
 * The owner's totals over all time (`GET /analytics/me`). They are not the window of the chart
 * above, and a failure here leaves the chart alone. While this section is open it is the only
 * reader of the totals (the profile card hides its own copy), so a failure is shown once.
 */
export default function AllTimeTotalsCard() {
  const headingId = useId();
  const query = useMyActivitySummary();
  const data = query.data;
  const lastActive = data ? formatDate(data.lastActivityAt, dateFormat) : null;
  // No date next to totals that are not zero would contradict them: say it is unknown instead.
  const noActivity = data ? data.totalPosts + data.totalComments === 0 : false;
  const count = (value: number) => value.toLocaleString('en-US');

  return (
    <DividedCard headingId={headingId} title={TOTALS_TITLE} description={TOTALS_DESCRIPTION}>
      <QueryState
        query={query}
        errorText={TOTALS_ERROR_TEXT}
        skeleton={
          <SkeletonStatus
            label={TOTALS_LOADING_LABEL}
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
          >
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="h-20 rounded-lg bg-raised animate-pulse" />
            ))}
          </SkeletonStatus>
        }
      >
        {data && (
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <FigureTile label={PROFILE_FIGURE_LABELS.posts} icon={<PostIcon />}>
              {count(data.totalPosts)}
            </FigureTile>
            <FigureTile label={PROFILE_FIGURE_LABELS.comments} icon={<CommentIcon />}>
              {count(data.totalComments)}
            </FigureTile>
            <FigureTile label={PROFILE_FIGURE_LABELS.upvotesReceived} icon={<ThumbsUpIcon />}>
              {count(data.totalUpvotesReceived)}
            </FigureTile>
            <FigureTile label={PROFILE_FIGURE_LABELS.downvotesReceived} icon={<ThumbsDownIcon />}>
              {count(data.totalDownvotesReceived)}
            </FigureTile>
            <FigureTile label={PROFILE_FIGURE_LABELS.votesCast} icon={<BallotIcon />}>
              {count(data.totalVotesCast)}
            </FigureTile>
            <FigureTile label={PROFILE_LAST_ACTIVE_LABEL} icon={<CalendarIcon />}>
              {lastActive ??
                (noActivity ? PROFILE_NO_ACTIVITY_TEXT : PROFILE_LAST_ACTIVE_UNKNOWN_TEXT)}
            </FigureTile>
          </dl>
        )}
      </QueryState>
    </DividedCard>
  );
}
