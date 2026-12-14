import {
  BROWSER_STORAGE_CATEGORY,
  OPENING_POSTS_CATEGORY,
  PROCESSING_ERROR_TEXT,
  PROCESSING_HINT,
  PROCESSING_LOADING_LABEL,
  PROCESSING_SCHEMA_VERSION,
  PROCESSING_TITLE,
  PROCESSING_VERSION_TEXT,
  openingRetentionText,
} from '@/pages/privacy/config/myData.const';
import { formatDuration } from '@/pages/privacy/lib/formatDuration';
import { useDataProcessingOverview } from '@/shared/api/privacy/useDataProcessingOverview';
import { getLoadPhase } from '@/shared/lib/loadPhase';
import PanelError from '@/shared/ui/PanelError';
import BrowserStorageItems from './BrowserStorageItems';
import CategoryDetails from './CategoryDetails';
import DataSection from './DataSection';
import RowsSkeleton from './RowsSkeleton';
import StaleNotice from './StaleNotice';

/** The general description, the same for everyone. */
export default function ProcessingSection() {
  const query = useDataProcessingOverview();
  const phase = getLoadPhase(query);
  const data = query.data;
  const readable = data?.schemaVersion === PROCESSING_SCHEMA_VERSION;

  let body;
  if (phase === 'loading') {
    body = <RowsSkeleton label={PROCESSING_LOADING_LABEL} />;
  } else if (data && !readable) {
    body = (
      <p role="alert" className="text-sm text-fg-muted">
        {PROCESSING_VERSION_TEXT}
      </p>
    );
  } else if (!data) {
    body = (
      <PanelError
        message={PROCESSING_ERROR_TEXT}
        onRetry={() => query.refetch()}
        retrying={query.isFetching}
      />
    );
  } else {
    body = (
      <>
        <StaleNotice
          stale={query.isRefetchError}
          retrying={query.isFetching}
          onRetry={() => query.refetch()}
        />
        <p className="text-fg-subtle text-sm">{PROCESSING_HINT}</p>
        {data.categories.map((category) => (
          <CategoryDetails key={category.id} category={category}>
            {category.id === OPENING_POSTS_CATEGORY && (
              <p className="text-fg-muted">
                {openingRetentionText(
                  formatDuration(data.openingDetails.detailRetention),
                  data.openingDetails.scheduledCleanupEnabled
                )}
              </p>
            )}
            {category.id === BROWSER_STORAGE_CATEGORY && <BrowserStorageItems />}
          </CategoryDetails>
        ))}
      </>
    );
  }

  return <DataSection title={PROCESSING_TITLE}>{body}</DataSection>;
}
