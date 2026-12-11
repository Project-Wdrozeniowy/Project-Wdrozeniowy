import { FOCUS_CLASS, PAGINATION_LABEL } from '@/pages/publications/config/publications.const';
import { cn } from '@/shared/lib/cn';

interface PublicationsPaginationProps {
  /** Counted from 1. */
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
}

const BUTTON_CLASS =
  'min-h-11 rounded-lg px-3 text-sm font-semibold text-accent hover:bg-raised aria-disabled:text-fg-subtle aria-disabled:cursor-not-allowed';

export default function PublicationsPagination({
  page,
  totalPages,
  onPage,
}: PublicationsPaginationProps) {
  const first = page <= 1;
  const last = page >= totalPages;

  return (
    <nav aria-label={PAGINATION_LABEL} className="flex items-center justify-center gap-3">
      <button
        type="button"
        aria-disabled={first}
        onClick={() => !first && onPage(page - 1)}
        className={cn(BUTTON_CLASS, FOCUS_CLASS)}
      >
        Previous
      </button>
      <span className="text-sm text-fg-subtle">{`${page} of ${totalPages}`}</span>
      <button
        type="button"
        aria-disabled={last}
        onClick={() => !last && onPage(page + 1)}
        className={cn(BUTTON_CLASS, FOCUS_CLASS)}
      >
        Next
      </button>
    </nav>
  );
}
