import { useEffect, useLayoutEffect, useRef } from 'react';
import { Outlet, ScrollRestoration, useLocation, useMatches } from 'react-router';
import { routeTitle } from '@/app/router/routeHandle';
import { pageTitle } from '@/shared/lib/pageTitle';
import AuthProvider from '@/app/providers/AuthProvider';
import NotificationProvider from '@/app/providers/NotificationProvider';
import QueryProvider from '@/app/providers/QueryProvider';
import ThemeProvider from '@/app/providers/ThemeProvider';
import { ConsentBanner } from '@/widgets/consent-banner';
import ToastProvider from '@/app/providers/ToastProvider';
import StorageConsentProvider from '@/app/providers/StorageConsentProvider';
export default function RootLayout() {
  const { pathname } = useLocation();
  const previousPath = useRef(pathname);
  const title = routeTitle(useMatches());
  // A layout effect runs before the page's own effects, so a page can name itself more exactly.
  useLayoutEffect(() => {
    document.title = pageTitle(title);
  }, [pathname, title]);
  useEffect(() => {
    // Route changes move keyboard/screen-reader focus to the new content.
    // Query-only changes retain filter/pagination focus, as in the original UI.
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    const content = document.querySelector<HTMLElement>('main');
    content?.setAttribute('tabindex', '-1');
    content?.focus({ preventScroll: true });
  }, [pathname]);
  return (
    <QueryProvider>
      <ConsentBanner />
      <StorageConsentProvider />
      <div className="storage-page-space">
        <AuthProvider>
          <NotificationProvider />
          <Outlet />
        </AuthProvider>
      </div>
      <ThemeProvider />
      <ToastProvider />
      <ScrollRestoration />
    </QueryProvider>
  );
}
