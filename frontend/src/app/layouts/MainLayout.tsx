import { Outlet, useMatches } from 'react-router';
import { hasPageSidebar, isWideRoute } from '@/app/router/routeHandle';
import { cn } from '@/shared/lib/cn';
import { MAIN_CONTENT_ID } from '@/shared/constants/landmarks.const';
import SkipLink from '@/shared/ui/SkipLink';
import DataPageLink from '@/shared/ui/DataPageLink';
import SiteCredit from '@/shared/ui/SiteCredit';
import Header from '@/widgets/header/Header';
import MobileTabBar from '@/widgets/header/ui/MobileTabBar';
import { StorageSettingsButton } from '@/widgets/consent-banner';
import Sidebar from '@/widgets/sidebar/Sidebar';

export default function MainLayout() {
  const matches = useMatches();
  const wide = matches.some((match) => isWideRoute(match.handle));
  const pageSidebar = matches.some((match) => hasPageSidebar(match.handle));

  return (
    <div className="min-h-screen bg-page flex flex-col pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
      <SkipLink />
      <Header />

      <div
        className={cn(
          'mx-auto w-full flex-1 px-4 py-6 lg:px-6',
          pageSidebar ? 'max-w-320' : 'max-w-282.5'
        )}
      >
        <div className="flex gap-6 items-start">
          {/* Main content */}
          <main
            id={MAIN_CONTENT_ID}
            tabIndex={-1}
            className={cn('flex-1 min-w-0 focus:outline-none', wide && 'mx-auto max-w-5xl')}
          >
            <Outlet />
          </main>

          {/* Routes with their own layout place the shared sidebar themselves. */}
          {!wide && !pageSidebar && (
            <div className="hidden lg:block">
              <Sidebar />
            </div>
          )}
        </div>
      </div>

      <MobileTabBar />

      <footer className="border-t border-line">
        <div className="w-full max-w-282.5 mx-auto px-4 lg:px-6 py-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <SiteCredit />
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <DataPageLink />
            <StorageSettingsButton />
          </div>
        </div>
      </footer>
    </div>
  );
}
