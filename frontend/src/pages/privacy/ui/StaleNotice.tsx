import { STALE_TEXT } from '@/pages/privacy/config/myData.const';
import RetryButton from '@/shared/ui/RetryButton';

interface StaleNoticeProps {
  /** A refresh failed and what is on screen is from before it. */
  stale: boolean;
  retrying: boolean;
  onRetry: () => unknown;
}

/** An old value must not pass for the current one. */
export default function StaleNotice({ stale, retrying, onRetry }: StaleNoticeProps) {
  if (!stale) return null;
  return (
    <div role="alert" className="flex flex-col items-start gap-2 text-sm text-warning">
      <p>{STALE_TEXT}</p>
      <RetryButton onRetry={onRetry} retrying={retrying} variant="outline" />
    </div>
  );
}
