import { Link } from 'react-router';
import {
  DATA_GUEST_LINK,
  DATA_GUEST_TEXT,
  DATA_PAGE_INTRO,
  DATA_SESSION_LOADING_LABEL,
} from '@/pages/privacy/config/myData.const';
import { useCurrentUser } from '@/shared/api/profile/currentUser';
import { DATA_PAGE_TITLE } from '@/shared/constants/dataPage.const';
import { useStore } from '@/store';
import AccountSection from './AccountSection';
import ActivitySection from './ActivitySection';
import ChoicesSection from './ChoicesSection';
import ProcessingSection from './ProcessingSection';
import RowsSkeleton from './RowsSkeleton';
import SubscriptionsSection from './SubscriptionsSection';

/**
 * What Orbita keeps and who may see it. Guests get the general description only; a signed-in user
 * also sees their own values, keyed by account so nothing carries over to another one.
 */
export default function MyDataPage() {
  const isInitialized = useStore((state) => state.isInitialized);
  const user = useCurrentUser();

  return (
    <div className="flex flex-col gap-4 min-w-0">
      <header className="flex flex-col gap-1">
        <h1 className="text-fg font-bold text-2xl">{DATA_PAGE_TITLE}</h1>
        <p className="text-fg-subtle text-sm">{DATA_PAGE_INTRO}</p>
      </header>
      {!isInitialized && <RowsSkeleton label={DATA_SESSION_LOADING_LABEL} />}
      {isInitialized && !user && (
        <p className="text-fg-subtle text-sm">
          <Link to={DATA_GUEST_LINK.to} className="text-accent hover:text-accent-hover underline">
            {DATA_GUEST_LINK.label}
          </Link>{' '}
          {DATA_GUEST_TEXT}
        </p>
      )}
      {user && (
        <div key={user.id} className="grid gap-4 md:grid-cols-2 items-start">
          <AccountSection />
          <ActivitySection />
          <ChoicesSection />
          <SubscriptionsSection userId={user.id} />
        </div>
      )}
      <ProcessingSection />
    </div>
  );
}
