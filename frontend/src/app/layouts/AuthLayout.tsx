import { Outlet } from 'react-router';
import SiteCredit from '@/shared/ui/SiteCredit';
import { StorageSettingsButton } from '@/widgets/consent-banner';
export default function AuthLayout() {
  return (
    <div className="min-h-screen bg-page flex flex-col items-center justify-center py-12 px-4">
      <main className="flex w-full justify-center">
        <Outlet />
      </main>
      <footer className="mt-8 flex flex-col items-center gap-2 text-center">
        <SiteCredit />
        <StorageSettingsButton />
      </footer>
    </div>
  );
}
