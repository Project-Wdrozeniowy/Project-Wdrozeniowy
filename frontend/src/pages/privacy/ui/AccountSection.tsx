import {
  ACCOUNT_ERROR_TEXT,
  ACCOUNT_LOADING_LABEL,
  ACCOUNT_LABELS,
  ACCOUNT_LINKS,
  ACCOUNT_TITLE,
  PUBLIC_PROFILE_LINK_LABEL,
  VALUE_NOT_SET,
} from '@/pages/privacy/config/myData.const';
import { useMyProfile } from '@/shared/api/profile/currentUser';
import type { MyProfileDto } from '@/shared/api/generated/models/myProfileDto.dto';
import { ACCOUNT_STATUS_LABELS } from '@/shared/constants/account.const';
import { authorHref } from '@/shared/lib/authorUrl';
import { ROLE_LABELS } from '@/shared/ui/profileHeader.const';
import { formatDate } from '@/shared/lib/formatDate';
import QueryState from '@/shared/ui/QueryState';
import DataSection from './DataSection';
import StaleNotice from './StaleNotice';
import FactList from './FactList';
import RowsSkeleton from './RowsSkeleton';
import SectionLinks from './SectionLinks';

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long' });

/** One value as the reader should see it. */
function shown(profile: MyProfileDto, field: keyof typeof ACCOUNT_LABELS) {
  if (field === 'createdAt') return formatDate(profile.createdAt, dateFormat);
  if (field === 'role') return ROLE_LABELS[profile.role];
  if (field === 'status') return ACCOUNT_STATUS_LABELS[profile.status];
  return profile[field] || VALUE_NOT_SET;
}

export default function AccountSection() {
  const query = useMyProfile();
  const data = query.data;

  return (
    <DataSection title={ACCOUNT_TITLE}>
      <StaleNotice
        stale={query.isRefetchError}
        retrying={query.isFetching}
        onRetry={() => query.refetch()}
      />
      <QueryState
        query={query}
        errorText={ACCOUNT_ERROR_TEXT}
        skeleton={<RowsSkeleton label={ACCOUNT_LOADING_LABEL} />}
      >
        {data && (
          <FactList
            facts={(Object.keys(ACCOUNT_LABELS) as Array<keyof typeof ACCOUNT_LABELS>).map(
              (field) => ({ label: ACCOUNT_LABELS[field], value: shown(data, field) })
            )}
          />
        )}
        <SectionLinks
          links={[
            ...ACCOUNT_LINKS,
            ...(data ? [{ label: PUBLIC_PROFILE_LINK_LABEL, to: authorHref(data.username) }] : []),
          ]}
        />
      </QueryState>
    </DataSection>
  );
}
