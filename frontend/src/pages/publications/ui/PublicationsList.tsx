import { FOCUS_CLASS, LIST_LABEL } from '@/pages/publications/config/publications.const';
import { useFocusAfterRetry } from '@/pages/publications/lib/useFocusAfterRetry';
import type { useOwnPostMetrics } from '@/shared/api/analytics/useOwnPostMetrics';
import type { GetMyPostsSort } from '@/shared/api/generated/models/getMyPostsSort.dto';
import PublicationsContent from './PublicationsContent';

interface PublicationsListProps {
  query: ReturnType<typeof useOwnPostMetrics>;
  sort: GetMyPostsSort;
  /** The page in the address is past the last one; the first is on its way. */
  pageIsGone: boolean;
}

export default function PublicationsList({ query, sort, pageIsGone }: PublicationsListProps) {
  const { sectionRef, retry } = useFocusAfterRetry(
    query.isSuccess && !query.isFetching,
    query.refetch
  );

  return (
    <section ref={sectionRef} tabIndex={-1} aria-label={LIST_LABEL} className={FOCUS_CLASS}>
      <PublicationsContent query={query} sort={sort} pageIsGone={pageIsGone} onRetry={retry} />
    </section>
  );
}
