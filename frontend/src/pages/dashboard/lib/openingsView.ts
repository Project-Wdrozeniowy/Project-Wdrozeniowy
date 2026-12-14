import { utcDay } from '@/pages/dashboard/lib/utcTime';
import type { PublicActivityComparisonDto } from '@/shared/api/generated/models/publicActivityComparisonDto.dto';
import type { PublicActivityDto } from '@/shared/api/generated/models/publicActivityDto.dto';
import type { PublicActivityWindowDto } from '@/shared/api/generated/models/publicActivityWindowDto.dto';

/** What one window knows about openings: how far collection covered it, and the count if any. */
export interface WindowOpenings {
  coverage: PublicActivityWindowDto['openingsCoverage'];
  /** `null` when nothing was collected: that is not 0. */
  value: number | null;
}

export interface OpeningsComparisonView {
  current: WindowOpenings;
  previous: WindowOpenings;
  /** Both windows were fully covered, so a change means something. */
  comparable: boolean;
  change: number | null;
  changePercent: number | null;
  /** The UTC day since when openings are counted. */
  collectedFromDay: string;
}

/** Why a day before the collection has no value, in the words of the chart's note. */
export function openingsNote(activity: PublicActivityDto): string {
  return `Openings are counted from ${utcDay(activity.openingsCollectedFrom)} UTC. Earlier days are not zero.`;
}

function windowOpenings(window: PublicActivityWindowDto): WindowOpenings {
  return {
    coverage: window.openingsCoverage,
    value: window.openingsCoverage === 'NONE' ? null : window.openings,
  };
}

/**
 * The openings of the comparison as the page may show them. A change and a percentage exist only
 * when both windows were fully covered (the server says so, and the coverage must agree): from any
 * partly covered window nothing is compared, whatever a number might suggest. A window nothing was
 * collected for has no count, never 0; a real 0 stays a 0.
 */
export function openingsComparison(data: PublicActivityComparisonDto): OpeningsComparisonView {
  const current = windowOpenings(data.current);
  const previous = windowOpenings(data.previous);
  // A change that is not there cannot be shown: it would have to be made up (a "+0" says "no change").
  const comparable =
    data.openings.comparable &&
    current.coverage === 'FULL' &&
    previous.coverage === 'FULL' &&
    data.openings.change !== null;
  return {
    current,
    previous,
    comparable,
    change: comparable ? data.openings.change : null,
    changePercent: comparable ? data.openings.changePercent : null,
    collectedFromDay: utcDay(data.openingsCollectedFrom),
  };
}
