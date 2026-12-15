import { SUMMARY_FIGURE_LABELS } from '@/pages/author/config/author.const';
import { CommentIcon, PostIcon } from '@/shared/ui/icons';

interface SummaryFiguresProps {
  postCount: number;
  commentCount: number;
}

/**
 * The two counts as real terms and values (a definition list), so a screen reader reads "Posts, 4":
 * the same text representation as the figures, with no chart to describe.
 */
export default function SummaryFigures({ postCount, commentCount }: SummaryFiguresProps) {
  const figures = [
    { label: SUMMARY_FIGURE_LABELS.posts, value: postCount, Icon: PostIcon },
    { label: SUMMARY_FIGURE_LABELS.comments, value: commentCount, Icon: CommentIcon },
  ];

  return (
    <dl className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3 m-0">
      {figures.map(({ label, value, Icon }) => (
        <div key={label} className="bg-raised rounded-xl border border-line px-4 py-3 min-w-0">
          <dt className="flex items-center gap-2 text-fg-muted text-sm font-semibold">
            <Icon />
            {label}
          </dt>
          <dd className="m-0 mt-1 text-fg text-3xl font-bold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
