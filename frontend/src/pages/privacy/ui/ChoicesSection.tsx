import {
  CHOICES_LOADING_LABEL,
  CHOICES_TITLE,
  STORAGE_CHANGE_ID,
  STORAGE_CHANGE_LABEL,
  STORAGE_CHOICE_LABELS,
  STORAGE_CHOICE_VALUES,
  VISIBILITY_ERROR_TEXT,
  VISIBILITY_LABEL,
  VISIBILITY_LINK,
  VISIBILITY_VALUES,
} from '@/pages/privacy/config/myData.const';
import { useAnalyticsVisibility } from '@/shared/api/profile/useAnalyticsVisibility';
import QueryState from '@/shared/ui/QueryState';
import { useStore } from '@/store';
import { StorageSettingsButton } from '@/widgets/consent-banner';
import DataSection from './DataSection';
import StaleNotice from './StaleNotice';
import FactList from './FactList';
import RowsSkeleton from './RowsSkeleton';
import SectionLinks from './SectionLinks';

/**
 * Two separate choices: what is public (saved with the account) and what this browser keeps. Each
 * is changed in its own editor, which stays the only one.
 */
export default function ChoicesSection() {
  const visibility = useAnalyticsVisibility();
  const consent = useStore((state) => state.storageConsent);

  return (
    <DataSection title={CHOICES_TITLE}>
      <StaleNotice
        stale={visibility.isRefetchError}
        retrying={visibility.isFetching}
        onRetry={() => visibility.refetch()}
      />
      <QueryState
        query={visibility}
        errorText={VISIBILITY_ERROR_TEXT}
        skeleton={<RowsSkeleton label={CHOICES_LOADING_LABEL} />}
      >
        {visibility.data && (
          <FactList
            facts={[
              {
                label: VISIBILITY_LABEL,
                value: visibility.data.enabled
                  ? VISIBILITY_VALUES.public
                  : VISIBILITY_VALUES.private,
              },
            ]}
          />
        )}
      </QueryState>
      <SectionLinks links={[VISIBILITY_LINK]} />
      <FactList
        facts={(
          Object.keys(STORAGE_CHOICE_LABELS) as Array<keyof typeof STORAGE_CHOICE_LABELS>
        ).map((purpose) => ({
          label: STORAGE_CHOICE_LABELS[purpose],
          testId: `choice-${purpose}`,
          value: consent?.permissions[purpose]
            ? STORAGE_CHOICE_VALUES.allowed
            : STORAGE_CHOICE_VALUES.refused,
        }))}
      />
      <div>
        <StorageSettingsButton id={STORAGE_CHANGE_ID} label={STORAGE_CHANGE_LABEL} />
      </div>
    </DataSection>
  );
}
