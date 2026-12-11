export const VISIBILITY_FORM_TITLE = 'Public analytics summary';
export const VISIBILITY_LOADING_LABEL = 'Loading your privacy setting';
export const VISIBILITY_LOAD_ERROR_MESSAGE =
  'We could not load your privacy setting. Please try again.';
export const VISIBILITY_SAVE_ERROR_MESSAGE =
  'We could not save your choice. Nothing was changed. Please try again.';

export const VISIBILITY_TOGGLE_ID = 'analytics-visibility-toggle';
export const VISIBILITY_EXPLANATION_ID = 'analytics-visibility-explanation';
export const VISIBILITY_TOGGLE_LABEL = 'Make my analytics summary public';

/** The state as the server has it, said in words (not by colour alone). */
export const VISIBILITY_STATE_PUBLIC = 'Currently public';
export const VISIBILITY_STATE_PRIVATE = 'Currently private';
export const VISIBILITY_UNSAVED_MESSAGE = 'Unsaved change. Save it to apply it.';
export const VISIBILITY_SAVED_PUBLIC =
  'Saved. Your analytics summary is now public. Anyone who opens it can see it.';
export const VISIBILITY_SAVED_PRIVATE =
  'Saved. Your analytics summary is now private. New requests no longer receive it.';

export const VISIBILITY_INTRO =
  'Show two simple numbers about your activity to anyone. It is off until you turn it on.';

/**
 * What the owner is told before enabling. The wording follows the verified backend contract
 * (`GET /analytics/public/profiles/{username}/summary`): two counts for 7 or 30 UTC days, of
 * currently public posts and visible comments, readable without a session while it is enabled.
 */
export const VISIBILITY_EXPLANATION_TITLE = 'If you turn it on';
export const VISIBILITY_EXPLANATION: readonly string[] = [
  'Anyone who opens it can see it, including visitors who are not signed in.',
  'They see two numbers for the last 7 or 30 days (UTC): the number of your public posts and the number of your visible comments.',
  'Nothing else is shared: not your drafts, deleted or hidden content, who read or voted on your posts, scores or charts. Your own analytics stay available to you.',
];
export const VISIBILITY_OFF_NOTE =
  'Turn it off here at any time. New requests then get no summary, but copies someone already made cannot be recalled.';

export const PREVIEW_TITLE = 'What visitors see now';
export const PREVIEW_PRIVATE_TITLE = 'What visitors would see if you turn it on';
export const PREVIEW_PRIVATE_TEXT =
  'Nothing is public. Visitors would see only these two numbers for the last 7 or 30 days:';
export const PREVIEW_FIELDS = ['Public posts', 'Visible comments'] as const;
export const PREVIEW_PERIOD_LABEL = 'Last 7 days';
export const PREVIEW_LOADING = 'Reading the public summary…';
export const PREVIEW_ERROR = 'The public summary could not be read right now.';
