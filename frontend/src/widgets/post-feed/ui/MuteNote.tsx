import { Link } from 'react-router';
import {
  MUTE_NOTE_LINK,
  MUTE_NOTE_TEXT,
  MUTE_NOTE_TITLE,
} from '@/widgets/post-feed/config/subscriptions.const';

/** Says what a mute does before the user needs to know: the list is not the history. */
export default function MuteNote() {
  return (
    <aside className="flex flex-col gap-1 rounded-xl border border-line bg-surface px-4 py-3">
      <h3 className="text-fg font-semibold text-sm">{MUTE_NOTE_TITLE}</h3>
      <p className="text-fg-muted text-sm">{MUTE_NOTE_TEXT}</p>
      <Link
        to={MUTE_NOTE_LINK.to}
        className="self-start text-accent hover:text-accent-hover text-sm font-semibold focus-visible:outline-2 focus-visible:outline-accent"
      >
        {MUTE_NOTE_LINK.label}
      </Link>
    </aside>
  );
}
