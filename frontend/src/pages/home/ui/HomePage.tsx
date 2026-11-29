import { Link, useSearchParams } from 'react-router';
import { CreatePostButton } from '@/features/create-post/CreatePostButton';
import {
  DEFAULT_FEED_SORT,
  FEED_SORTS,
  FEED_SORT_LABEL,
  FEED_SORT_PARAM,
  FEED_SORT_UNAVAILABLE_LABEL,
} from '@/shared/constants/feedSort.const';
import { cn } from '@/shared/lib/cn';
import { feedSortHref, parseFeedSort } from '@/shared/lib/feedSort';
import HomeFeed from './HomeFeed';

/**
 * The Figma Home tabs (desktop 25:10, mobile 258:489): a 36px bar with 3px of padding and no gap,
 * tabs 29px high with 14px semibold text, and 8px at the sides plus a 1px border from 768px (the
 * bar is 139.8px wide) and 6px plus the border below it (128px wide, as the mobile frame). The
 * selected tab keeps a filled background: Figma shows it only in the light theme, and a control
 * needs a visible mark in both.
 */
const TAB_CLASS =
  'flex items-center h-7.25 px-1.5 md:px-2 rounded-xl border border-transparent text-sm font-semibold transition-colors';

/**
 * An unselected tab: the full text colour in the light theme, as the light Figma frame has it, and
 * the muted one in the dark theme, as the dark frame has it. The dark frame's own colour (#94a3b8)
 * is only 3.9:1 on the bar, below the AA target, so `fg-muted` (6.7:1) stands in for it. This is
 * the one place that needs `dark:`: the same role has two colours in the two designs.
 */
const UNSELECTED_TAB_CLASS = 'text-fg dark:text-fg-muted hover:text-fg hover:bg-raised-hover';

/**
 * The home page: the first posts of the feed in the order the user picked (new by default; hot is
 * shown and not open, see `feedSort.const.ts`). The order is in the address (`/?sort=top`), so a
 * reload and a shared link keep it; picking one replaces the entry instead of adding one, so Back
 * leaves the page and does not walk through the tabs.
 */
export default function HomePage() {
  const [searchParams] = useSearchParams();
  const sort = parseFeedSort(searchParams.get(FEED_SORT_PARAM));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label={FEED_SORT_LABEL}>
          <ul className="flex items-center h-9 p-0.75 bg-raised rounded-xl list-none m-0">
            {FEED_SORTS.map((option) => (
              <li key={option.id}>
                {option.available ? (
                  <Link
                    to={option.id === DEFAULT_FEED_SORT ? '/' : feedSortHref('/', option.id)}
                    replace
                    preventScrollReset
                    title={option.description}
                    aria-current={option.id === sort ? 'page' : undefined}
                    className={cn(
                      TAB_CLASS,
                      'focus-visible:outline-2 focus-visible:outline-blue-500',
                      option.id === sort ? 'bg-surface text-fg' : UNSELECTED_TAB_CLASS
                    )}
                  >
                    {option.label}
                  </Link>
                ) : (
                  <span
                    aria-disabled="true"
                    title={option.description}
                    className={cn(TAB_CLASS, 'text-fg-subtle opacity-70 cursor-not-allowed')}
                  >
                    {option.label}
                    <span className="sr-only"> ({FEED_SORT_UNAVAILABLE_LABEL})</span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </nav>

        <CreatePostButton />
      </div>

      <HomeFeed sort={sort} />
    </div>
  );
}
