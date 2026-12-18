export const GIF_BUTTON_LABEL = 'GIF';
export const GIF_BUTTON_ARIA_LABEL = 'Add a GIF';
export const GIF_PICKER_TITLE = 'Choose a GIF';
export const GIF_PICKER_HINT = 'Add a reaction to your draft.';
export const GIF_SEARCH_LABEL = 'Search GIFs';
export const GIF_SEARCH_PLACEHOLDER = 'Try “orbit”';
export const GIF_RESULTS_LABEL = 'GIF results';
export const GIF_TRENDING_HEADING = 'Trending';
export const GIF_RESULTS_HEADING = 'Search results';
export const GIF_LOADING_TEXT = 'Loading GIFs…';
export const GIF_EMPTY_TEXT = (query: string) => `No GIFs found for “${query}”.`;
export const GIF_FAILED_TEXT = 'Could not load GIFs.';
export const GIF_UNAVAILABLE_TEXT =
  'GIFs are unavailable right now. You can keep editing your draft.';
export const GIF_RETRY_LABEL = 'Retry';
export const GIF_CANCEL_LABEL = 'Cancel';
export const GIF_CLOSE_LABEL = 'Close';
export const GIF_INSERT_LABEL = 'Insert GIF';
export const GIF_BACK_LABEL = 'Back to results';
export const GIF_DESCRIPTION_LABEL = 'Description (alt text)';
export const GIF_DESCRIPTION_HINT = 'Describe the GIF for people who cannot see it.';
export const GIF_PLAY_LABEL = 'Play';
export const GIF_PAUSE_LABEL = 'Pause';
export const GIF_FALLBACK_ALT = 'GIF';
export const gifResultCount = (count: number) => `${count} ${count === 1 ? 'GIF' : 'GIFs'}`;
export const gifResultOptionLabel = (title: string) => (title ? `GIF: ${title}` : 'GIF');

/** How many results one search asks for, and how long typing waits before it asks. */
export const GIF_RESULT_LIMIT = 18;
export const GIF_SEARCH_DELAY_MS = 350;
/** A search result is kept this long, so going back and forth does not ask the provider again. */
export const GIF_STALE_MS = 5 * 60 * 1000;
