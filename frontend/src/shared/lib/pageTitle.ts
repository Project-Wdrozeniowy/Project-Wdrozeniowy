const APP_NAME = 'Orbita';

/** What the browser tab and a screen reader call the page. */
export function pageTitle(name?: string) {
  return name ? `${name} · ${APP_NAME}` : APP_NAME;
}
