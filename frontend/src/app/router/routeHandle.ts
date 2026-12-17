/**
 * What a route says about its frame. `wide` pages use the whole width and have no sidebar (the
 * settings page, as in the design); every other page of the main layout keeps the sidebar.
 */
export interface RouteHandle {
  wide?: boolean;
  sidebar?: 'page';
  /** Names the browser tab; a page with a better name sets its own. */
  title?: string;
}

export function isWideRoute(handle: unknown): boolean {
  return (handle as RouteHandle | undefined)?.wide === true;
}

export function hasPageSidebar(handle: unknown): boolean {
  return (handle as RouteHandle | undefined)?.sidebar === 'page';
}

/** The title of the deepest matched route that has one. */
export function routeTitle(matches: { handle?: unknown }[]): string | undefined {
  return matches.map((match) => (match.handle as RouteHandle | undefined)?.title).findLast(Boolean);
}
