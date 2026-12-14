/** The daily activity card and the totals card of the Activity section (PWDRZ-153). */

export const DAILY_ACTIVITY_TITLE = 'Daily activity';
export const DAILY_ACTIVITY_DESCRIPTION =
  'Your public posts and visible comments, by the day you made them.';
export const DAILY_ACTIVITY_ERROR_TEXT = 'We could not load your daily activity';
export const DAILY_ACTIVITY_REFRESH_ERROR_TEXT =
  'We could not refresh your activity. What you see may be out of date.';
export const DAILY_ACTIVITY_EMPTY_TEXT = 'No days to show for this window.';
export const ONLY_YOU_LABEL = 'Only you';

export const PERIOD_FIGURE_LABELS = {
  posts: 'Posts in this period',
  comments: 'Comments in this period',
} as const;

/** The windows of the contract (`GET /analytics/me/activity?period=`), as the switch words them. */
export const PROFILE_ACTIVITY_PERIODS = [
  { id: '7d', label: '7 days', summary: 'Last 7 days' },
  { id: '30d', label: '30 days', summary: 'Last 30 days' },
] as const;
export const ACTIVITY_PERIOD_SWITCH_LABEL = 'Time window';

/** Query parameters of the open section: the chosen window, metric and table, kept on reload. */
export const ACTIVITY_PERIOD_PARAM = 'period';
export const ACTIVITY_METRIC_PARAM = 'metric';
export const ACTIVITY_TABLE_PARAM = 'activityTable';

export const TOTALS_TITLE = 'All-time totals';
export const TOTALS_DESCRIPTION = 'These totals cover all time, not the period above.';
export const TOTALS_ERROR_TEXT = 'We could not load your totals';
export const TOTALS_LOADING_LABEL = 'Loading your totals';
