import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import {
  PAGE_TITLE,
  PERIOD_CHOICES,
  PERIOD_LEGEND,
  PUBLICATIONS_PAGE_SIZE,
  PUBLICATIONS_PARAM,
} from '@/pages/publications/config/publications.const';
import {
  parsePage,
  parsePeriod,
  parseSort,
  windowLabel,
} from '@/pages/publications/lib/publicationsView';
import { useOwnPostMetrics } from '@/shared/api/analytics/useOwnPostMetrics';
import { GetMyPostsDirection } from '@/shared/api/generated/models/getMyPostsDirection.dto';
import { useCurrentUser } from '@/shared/api/profile/currentUser';
import ChoiceSwitch from '@/shared/ui/ChoiceSwitch';
import PlatformLine from './PlatformLine';
import PublicationsList from './PublicationsList';
import PublicationsPagination from './PublicationsPagination';
import SortChips from './SortChips';

/** The author's own posts side by side, with the platform's totals of the same window. */
export default function PublicationsPage() {
  const [params, setParams] = useSearchParams();
  const period = parsePeriod(params.get(PUBLICATIONS_PARAM.period));
  const sort = parseSort(params.get(PUBLICATIONS_PARAM.sort));
  const page = parsePage(params.get(PUBLICATIONS_PARAM.page));
  const accountId = useCurrentUser()?.id;
  const query = useOwnPostMetrics(
    {
      period,
      sort,
      direction: GetMyPostsDirection.desc,
      page: page - 1,
      size: PUBLICATIONS_PAGE_SIZE,
    },
    accountId
  );
  const data = query.data;
  const totalPages = data?.posts.totalPages ?? 0;
  const pageIsGone = !query.isPlaceholderData && totalPages > 0 && page > totalPages;

  /** Another window or order starts from its first page. */
  function change(key: string, value: string | null) {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete(PUBLICATIONS_PARAM.page);
        if (value !== null) next.set(key, value);
        return next;
      },
      { replace: true, preventScrollReset: true }
    );
  }

  // Posts may have been deleted since the address was made.
  useEffect(() => {
    if (!pageIsGone) return;
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete(PUBLICATIONS_PARAM.page);
        return next;
      },
      { replace: true }
    );
  }, [pageIsGone, setParams]);

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-fg font-bold text-3xl">{PAGE_TITLE}</h1>
      <div className="flex flex-wrap items-center gap-3">
        <ChoiceSwitch
          legend={PERIOD_LEGEND}
          options={PERIOD_CHOICES}
          value={period}
          onChange={(value) => change(PUBLICATIONS_PARAM.period, value)}
        />
        {data && (
          <p className="text-xs text-fg-subtle">{windowLabel(data.windowStart, data.windowEnd)}</p>
        )}
      </div>
      <SortChips value={sort} onChange={(value) => change(PUBLICATIONS_PARAM.sort, value)} />
      <PublicationsList query={query} sort={sort} pageIsGone={pageIsGone} />
      <PlatformLine period={period} />
      {totalPages > 1 && !pageIsGone && !query.isLoadingError && (
        <PublicationsPagination
          page={page}
          totalPages={totalPages}
          onPage={(next) =>
            setParams(
              (previous) => {
                const search = new URLSearchParams(previous);
                search.set(PUBLICATIONS_PARAM.page, String(next));
                return search;
              },
              { replace: true }
            )
          }
        />
      )}
    </div>
  );
}
