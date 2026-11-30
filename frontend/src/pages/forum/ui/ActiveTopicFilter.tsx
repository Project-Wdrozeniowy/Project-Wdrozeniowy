import { Link } from 'react-router';

interface ActiveTopicFilterProps {
  topic: string;
  /** The feed without the topic, keeping the rest of the filters. */
  clearHref: string;
}

/**
 * Says the feed is limited to one topic and offers the way back to all topics. The topic is chosen in
 * the filters list, which is closed most of the time, so the choice has to stay in view.
 */
export default function ActiveTopicFilter({ topic, clearHref }: ActiveTopicFilterProps) {
  return (
    <div className="flex items-center gap-3 flex-wrap">
      <p className="text-fg-muted text-sm">
        Topic: <span className="font-semibold text-accent">{topic}</span>
      </p>
      <Link
        to={clearHref}
        className="text-sm font-semibold text-fg-muted hover:text-fg underline focus-visible:outline-2 focus-visible:outline-blue-500"
      >
        Show all topics
      </Link>
    </div>
  );
}
