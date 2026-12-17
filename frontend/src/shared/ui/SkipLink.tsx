import type { MouseEvent } from 'react';
import { MAIN_CONTENT_ID, SKIP_LINK_LABEL } from '@/shared/constants/landmarks.const';

/** Past the header for a keyboard user; seen only while it has the focus. */
export default function SkipLink() {
  function skip(event: MouseEvent<HTMLAnchorElement>) {
    // Moving the focus is enough: a hash would add a history entry.
    event.preventDefault();
    document.getElementById(MAIN_CONTENT_ID)?.focus();
  }

  return (
    <a
      href={`#${MAIN_CONTENT_ID}`}
      onClick={skip}
      className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-fg focus:outline-2 focus:outline-blue-500"
    >
      {SKIP_LINK_LABEL}
    </a>
  );
}
