/**
 * The leaf of the index route `/`. The route's loader redirects to the forum (replacing the entry)
 * before anything is drawn, so this draws nothing: it is not a page. It exists because React
 * Router matches `/` to a leaf first, and warns in the console when that leaf has no element or
 * Component, even though the redirect happens before it is rendered.
 */
export default function RootIndex() {
  return null;
}
