import {
  DAILY_ACTIVITY_REFRESH_ERROR_TEXT,
  PERIOD_FIGURE_LABELS,
} from '@/pages/profile/config/profileActivity.const';
import { windowText } from '@/pages/profile/lib/myActivity';
import type { UserActivityTrendDto } from '@/shared/api/generated/models/userActivityTrendDto.dto';
import { CommentIcon, PostIcon } from '@/shared/ui/icons';
import PanelError from '@/shared/ui/PanelError';
import FigureTile from './FigureTile';

interface DailyActivityMetaProps {
  trend: UserActivityTrendDto;
  /** A refresh failed while these figures are on screen. */
  refreshFailed: boolean;
  /** A retry is running. */
  retrying: boolean;
  onRetry: () => unknown;
}

/**
 * What the chart below counts: the window and the read time in UTC, the totals of the window, and
 * a failed refresh. The figures come from the response, never from the days drawn.
 */
export default function DailyActivityMeta({
  trend,
  refreshFailed,
  retrying,
  onRetry,
}: DailyActivityMetaProps) {
  return (
    <div className="flex flex-col gap-3">
      <p>{windowText(trend)}</p>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FigureTile label={PERIOD_FIGURE_LABELS.posts} icon={<PostIcon />}>
          {trend.postsInWindow.toLocaleString('en-US')}
        </FigureTile>
        <FigureTile label={PERIOD_FIGURE_LABELS.comments} icon={<CommentIcon />}>
          {trend.commentsInWindow.toLocaleString('en-US')}
        </FigureTile>
      </dl>
      {refreshFailed && (
        <div className="rounded-lg border border-line p-3">
          <PanelError
            message={DAILY_ACTIVITY_REFRESH_ERROR_TEXT}
            retrying={retrying}
            onRetry={onRetry}
          />
        </div>
      )}
    </div>
  );
}
