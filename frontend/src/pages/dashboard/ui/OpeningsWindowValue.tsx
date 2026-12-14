import { NOT_COLLECTED_TEXT } from '@/pages/dashboard/config/dashboard.const';
import type { WindowOpenings } from '@/pages/dashboard/lib/openingsView';

interface OpeningsWindowValueProps {
  openings: WindowOpenings;
  /** The UTC day since when openings are counted. */
  collectedFromDay: string;
}

/**
 * The openings of one window as its coverage allows: the count, the count with the day it is counted
 * from when only part of the window was covered, or "Not collected". Never 0 for a window nothing was
 * collected for.
 */
export default function OpeningsWindowValue({
  openings,
  collectedFromDay,
}: OpeningsWindowValueProps) {
  if (openings.value === null) return <>{NOT_COLLECTED_TEXT}</>;
  const count = openings.value.toLocaleString('en-US');
  if (openings.coverage === 'PARTIAL') {
    return (
      <>
        {count}{' '}
        <span className="block text-xs font-normal text-fg-subtle">
          (counted from {collectedFromDay} UTC)
        </span>
      </>
    );
  }
  return <>{count}</>;
}
