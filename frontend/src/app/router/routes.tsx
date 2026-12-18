import { Outlet, replace } from 'react-router';
import type { RouteObject } from 'react-router';
import RootLayout from '@/app/layouts/RootLayout';
import AuthLayout from '@/app/layouts/AuthLayout';
import MainLayout from '@/app/layouts/MainLayout';
import AuthGuard from './guards/AuthGuard';
import RoleGuard from './guards/RoleGuard';
import SessionLoader from './guards/SessionLoader';
import RootIndex from './RootIndex';
import RouteErrorBoundary from './RouteErrorBoundary';
import type { RouteHandle } from './routeHandle';

export const routes: RouteObject[] = [
  {
    path: '/',
    Component: RootLayout,
    HydrateFallback: SessionLoader,
    ErrorBoundary: RouteErrorBoundary,
    children: [
      {
        Component: AuthLayout,
        children: [
          {
            path: 'login',
            handle: { title: 'Sign in' } satisfies RouteHandle,
            lazy: async () => ({ Component: (await import('@/pages/login')).LoginPage }),
          },
          {
            path: 'register',
            handle: { title: 'Sign up' } satisfies RouteHandle,
            lazy: async () => ({ Component: (await import('@/pages/register')).RegisterPage }),
          },
        ],
      },
      {
        Component: MainLayout,
        children: [
          {
            // The forum is the main page: `/` (and an old `/?sort=top` link) lead to it with the
            // same query (not a fragment: a router loader is never given one), before anything is
            // drawn. It replaces the entry: with a pushed one, Back
            // from the forum would land on `/` and be sent forward again.
            index: true,
            // A leaf that draws nothing (see `RootIndex`); the loader does the redirect.
            Component: RootIndex,
            loader: ({ request }) => replace(`/forum${new URL(request.url).search}`),
          },
          {
            path: 'forum',
            handle: { title: 'Forum' } satisfies RouteHandle,
            lazy: async () => ({ Component: (await import('@/pages/forum')).ForumPage }),
          },
          {
            path: 'forum/:slug',
            handle: { title: 'Post' } satisfies RouteHandle,
            lazy: async () => ({ Component: (await import('@/pages/post')).PostPage }),
          },
          {
            // Public: an author's profile and published posts need no session. Own editing stays
            // on `/profile` and in the settings.
            path: 'users/:username',
            handle: { title: 'Author' } satisfies RouteHandle,
            lazy: async () => ({ Component: (await import('@/pages/author')).AuthorPage }),
          },
          {
            path: 'search',
            handle: { title: 'Search' } satisfies RouteHandle,
            lazy: async () => ({ Component: (await import('@/pages/search')).SearchPage }),
          },
          {
            // Public: the general description is for everyone; own values appear with a session.
            path: 'privacy',
            handle: { wide: true, title: 'My data and privacy' } satisfies RouteHandle,
            lazy: async () => ({ Component: (await import('@/pages/privacy')).PrivacyPage }),
          },
          {
            // Public: the figures come from the public analytics endpoints; only the user's own
            // totals need a session, and the page shows them only when there is one.
            path: 'dashboard',
            handle: { sidebar: 'page', title: 'Analytics' } satisfies RouteHandle,
            lazy: async () => ({
              Component: (await import('@/pages/dashboard')).DashboardPage,
            }),
          },
          {
            element: (
              <AuthGuard>
                <Outlet />
              </AuthGuard>
            ),
            children: [
              {
                path: 'profile',
                handle: { title: 'Profile' } satisfies RouteHandle,
                lazy: async () => ({ Component: (await import('@/pages/profile')).ProfilePage }),
              },
              {
                path: 'profile/publications',
                handle: { title: 'My posts' } satisfies RouteHandle,
                lazy: async () => ({
                  Component: (await import('@/pages/publications')).PublicationsPage,
                }),
              },
              {
                path: 'subscriptions',
                handle: { title: 'Watched discussions' } satisfies RouteHandle,
                lazy: async () => ({
                  Component: (await import('@/pages/subscriptions')).SubscriptionsPage,
                }),
              },
              {
                path: 'notifications',
                handle: { title: 'Notifications' } satisfies RouteHandle,
                lazy: async () => ({
                  Component: (await import('@/pages/notifications')).NotificationsPage,
                }),
              },
              {
                // `/settings` has no section: the page sends it to the default one.
                path: 'settings/:section?',
                // As in the design, the settings use the whole width and have no sidebar.
                handle: { wide: true, title: 'Settings' } satisfies RouteHandle,
                lazy: async () => ({ Component: (await import('@/pages/settings')).SettingsPage }),
              },
              {
                element: (
                  <RoleGuard allowedRoles={['ADMIN']}>
                    <Outlet />
                  </RoleGuard>
                ),
                children: [
                  {
                    path: 'admin',
                    handle: { title: 'Admin' } satisfies RouteHandle,
                    lazy: async () => ({ Component: (await import('@/pages/admin')).AdminPage }),
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
];
