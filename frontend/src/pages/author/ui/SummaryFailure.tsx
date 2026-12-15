import { SUMMARY_ERROR_TEXT, SUMMARY_ERROR_TITLE } from '@/pages/author/config/author.const';
import { AlertCircleIcon } from '@/shared/ui/icons';
import RetryButton from '@/shared/ui/RetryButton';

interface SummaryFailureProps {
  onRetry: () => unknown;
  retrying: boolean;
}

/** A failed read: an icon and a title as well as the colour, fixed words, and Try again. */
export default function SummaryFailure({ onRetry, retrying }: SummaryFailureProps) {
  return (
    <div role="alert" className="rounded-lg border border-line px-4 py-3 flex flex-col gap-2">
      <p className="flex items-center gap-2 text-danger text-sm font-semibold">
        <AlertCircleIcon />
        {SUMMARY_ERROR_TITLE}
      </p>
      <p className="text-fg text-sm">{SUMMARY_ERROR_TEXT}</p>
      <div className="mt-1">
        <RetryButton onRetry={onRetry} retrying={retrying} variant="outline" />
      </div>
    </div>
  );
}
