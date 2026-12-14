import { Link } from 'react-router';
import {
  AUTHOR_UNAVAILABLE_LINK,
  AUTHOR_UNAVAILABLE_TEXT,
  AUTHOR_UNAVAILABLE_TITLE,
} from '@/pages/author/config/author.const';

/** A user that does not exist, or an account whose profile is not shown. */
export default function AuthorUnavailable() {
  return (
    <div className="bg-surface rounded-xl p-8 flex flex-col items-center gap-3 text-center border border-line">
      <h1 className="text-fg font-bold text-2xl">{AUTHOR_UNAVAILABLE_TITLE}</h1>
      <p className="text-fg-muted text-sm">{AUTHOR_UNAVAILABLE_TEXT}</p>
      <Link
        to={AUTHOR_UNAVAILABLE_LINK.to}
        className="text-accent hover:text-accent-hover text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-500"
      >
        {AUTHOR_UNAVAILABLE_LINK.label}
      </Link>
    </div>
  );
}
