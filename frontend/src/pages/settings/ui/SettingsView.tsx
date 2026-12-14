import { Link } from 'react-router';
import { DATA_PAGE_PATH, DATA_PAGE_TITLE } from '@/shared/constants/dataPage.const';
import { authorHref } from '@/shared/lib/authorUrl';
import ProfileLoadError from '@/shared/ui/ProfileLoadError';
import AnalyticsVisibilityForm from '@/features/analytics-visibility/AnalyticsVisibilityForm';
import ChangePasswordForm from '@/features/change-password/ChangePasswordForm';
import ProfileForm from '@/features/edit-profile/ProfileForm';
import { useMyProfile } from '@/shared/api/profile/currentUser';
import { getLoadPhase } from '@/shared/lib/loadPhase';
import {
  ACCOUNT_SECTION_FIELDS,
  ACCOUNT_SECTION_TITLE,
  PROFILE_SECTION_FIELDS,
  PROFILE_SECTION_TITLE,
  PUBLIC_PROFILE_LINK_LABEL,
} from '@/pages/settings/config/settingsView.const';
import type { OpenSettingsSectionId } from '@/pages/settings/config/settingsView.const';
import DangerZone from './DangerZone';
import SettingsSkeleton from './SettingsSkeleton';

interface SettingsViewProps {
  section: OpenSettingsSectionId;
}

/**
 * The content of one settings section. Both sections edit the profile the profile page shows:
 * one cache (`useMyProfile`) and one save path (`PATCH /users/me`), so the pages cannot disagree.
 */
export default function SettingsView({ section }: SettingsViewProps) {
  const query = useMyProfile();
  const { data, refetch } = query;
  const phase = getLoadPhase(query);

  // A failed refresh keeps the form on screen, so only "never loaded" is a full error.
  if (phase === 'failed' || phase === 'retrying') {
    return <ProfileLoadError onRetry={() => refetch()} retrying={phase === 'retrying'} />;
  }
  if (phase === 'loading' || !data) {
    return <SettingsSkeleton />;
  }

  if (section === 'privacy') {
    // Keyed by account: an unsaved choice never moves to the account that takes over.
    return (
      <>
        <AnalyticsVisibilityForm key={data.id} username={data.username} />
        <Link
          to={DATA_PAGE_PATH}
          className="self-start text-accent hover:text-accent-hover text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-500"
        >
          {DATA_PAGE_TITLE}
        </Link>
        <Link
          to={authorHref(data.username)}
          className="self-start text-accent hover:text-accent-hover text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-500"
        >
          {PUBLIC_PROFILE_LINK_LABEL}
        </Link>
      </>
    );
  }
  if (section === 'account') {
    return (
      <>
        <ProfileForm profile={data} fields={ACCOUNT_SECTION_FIELDS} title={ACCOUNT_SECTION_TITLE} />
        <ChangePasswordForm />
        <DangerZone />
      </>
    );
  }
  return (
    <ProfileForm profile={data} fields={PROFILE_SECTION_FIELDS} title={PROFILE_SECTION_TITLE} />
  );
}
