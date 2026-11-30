import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { parsePublicationFilters } from '@/features/publication-drilldown';
import {
  countActiveFilters,
  searchHref,
  withTopic,
  withoutFilters,
} from '@/pages/forum/lib/forumFeed';
import { ALL_TOPICS, isTopic } from '@/shared/constants/categories.const';
import { FILTERS_LABEL, FILTERS_TOPIC_LABEL } from '@/pages/forum/config/forumFilters.const';
import { useDisclosure } from '@/shared/lib/useDisclosure';
import { FilterIcon } from '@/shared/ui/icons';
import CategoryFilter from './CategoryFilter';

/**
 * The "Filters" button and its list. Today the list holds the topics; the tag and the analytics
 * filters come from links and are shown, with a way to clear them, under the title. The button says
 * how many filters are applied, so a closed list does not hide an applied filter. Choosing a topic
 * applies it, closes the list and puts the focus back on the button.
 */
export default function FilterMenu() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const { open, toggle, closeAndFocusButton, panelId, buttonRef, containerProps } = useDisclosure();

  const count = countActiveFilters(searchParams);
  const topicParam = searchParams.get('topic');
  const publication = parsePublicationFilters(searchParams);
  // An analytics category link replaces the topic: no topic is pressed then.
  const categoryFiltered =
    publication.valid &&
    (publication.filters.categoryId !== undefined || publication.filters.uncategorized);
  const activeTopic = categoryFiltered ? null : isTopic(topicParam) ? topicParam : ALL_TOPICS;

  function selectTopic(label: string) {
    navigate(searchHref(pathname, withTopic(searchParams, label)), {
      replace: true,
      preventScrollReset: true,
    });
    closeAndFocusButton();
  }

  return (
    <div {...containerProps} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={panelId}
        // Starts with the visible text, so the name still contains the label.
        aria-label={count > 0 ? `${FILTERS_LABEL}, ${count} applied` : FILTERS_LABEL}
        className="inline-flex items-center gap-2 h-9 px-3 rounded-xl bg-raised text-fg text-sm font-semibold transition-colors hover:bg-raised-hover focus-visible:outline-2 focus-visible:outline-blue-500"
      >
        <FilterIcon />
        {FILTERS_LABEL}
        {count > 0 && (
          <span
            aria-hidden="true"
            className="min-w-5 rounded-full bg-blue-600 px-1.5 text-center text-xs text-white"
          >
            {count}
          </span>
        )}
      </button>

      {open && (
        <div
          id={panelId}
          role="group"
          aria-label={FILTERS_LABEL}
          className="absolute left-0 top-full z-30 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-surface p-3 shadow-lg"
        >
          <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-wide text-fg-subtle">
            {FILTERS_TOPIC_LABEL}
          </p>
          <CategoryFilter active={activeTopic} onSelect={selectTopic} />
          {count > 0 && (
            <Link
              to={searchHref(pathname, withoutFilters(searchParams))}
              replace
              preventScrollReset
              onClick={closeAndFocusButton}
              className="mt-2 block rounded px-3 py-1.5 text-sm font-semibold text-fg-muted underline hover:text-fg focus-visible:outline-2 focus-visible:outline-blue-500"
            >
              Clear all filters
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
