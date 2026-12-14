import {
  ACTIVITY_ERROR_TEXT,
  ACTIVITY_LOADING_LABEL,
  ACTIVITY_LABELS,
  ACTIVITY_LAST_LABEL,
  ACTIVITY_LAST_NONE,
  ACTIVITY_LAST_UNKNOWN,
  ACTIVITY_LINKS,
  ACTIVITY_TITLE,
} from '@/pages/privacy/config/myData.const';
import { useMyActivitySummary } from '@/shared/api/analytics/useMyActivitySummary';
import { formatDate } from '@/shared/lib/formatDate';
import QueryState from '@/shared/ui/QueryState';
import DataSection from './DataSection';
import StaleNotice from './StaleNotice';
import FactList from './FactList';
import RowsSkeleton from './RowsSkeleton';
import SectionLinks from './SectionLinks';

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long' });

/** The caller's own totals; a failure shows no figures at all. */
export default function ActivitySection() {
  const query = useMyActivitySummary();
  const data = query.data;

  return (
    <DataSection title={ACTIVITY_TITLE}>
      <StaleNotice
        stale={query.isRefetchError}
        retrying={query.isFetching}
        onRetry={() => query.refetch()}
      />
      <QueryState
        query={query}
        errorText={ACTIVITY_ERROR_TEXT}
        skeleton={<RowsSkeleton label={ACTIVITY_LOADING_LABEL} />}
      >
        {data && (
          <FactList
            facts={[
              ...(Object.keys(ACTIVITY_LABELS) as Array<keyof typeof ACTIVITY_LABELS>).map(
                (field) => ({
                  label: ACTIVITY_LABELS[field],
                  value: data[field].toLocaleString('en-US'),
                })
              ),
              {
                label: ACTIVITY_LAST_LABEL,
                value:
                  formatDate(data.lastActivityAt, dateFormat) ??
                  (data.totalPosts + data.totalComments === 0
                    ? ACTIVITY_LAST_NONE
                    : ACTIVITY_LAST_UNKNOWN),
              },
            ]}
          />
        )}
      </QueryState>
      <SectionLinks links={ACTIVITY_LINKS} />
    </DataSection>
  );
}
