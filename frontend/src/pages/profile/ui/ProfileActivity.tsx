import AllTimeTotalsCard from './AllTimeTotalsCard';
import DailyActivityCard from './DailyActivityCard';

/**
 * The "Activity" section: the owner's own daily series over a window (PWDRZ-209, shown as a chart
 * and a table) and, apart from it, the totals over all time (PWDRZ-145). The two cards read
 * different endpoints and fail on their own.
 */
export default function ProfileActivity() {
  return (
    <>
      <DailyActivityCard />
      <AllTimeTotalsCard />
    </>
  );
}
