# Frontend architecture

The adopted Vite/React Router SPA uses the ownership map below. Start at the
[root README](../../../README.md), [frontend runbook](../../../frontend/README.md)
and [session policy](../sessions.md). The [PWDRZ-160 history](../../spikes/pwdrz-160-vite-spa/README.md)
preserves the original comparison and route-organization evidence.

## Ownership

| Location                                       | Responsibility                                                                                    |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `src/main.tsx`                                 | Configure CSP-compatible validation, import global styles and mount App                           |
| `app/App.tsx`                                  | Render RouterProvider with the browser router                                                     |
| `app/router/router.ts`                         | Create one browser router outside component rendering                                             |
| `app/router/routes.tsx`                        | URL matching, lazy page imports and nested layout/guard composition                               |
| `app/router/RouteErrorBoundary.tsx`            | Global navigation/not-found error UI                                                              |
| `app/router/guards/`                           | Existing UI session/role guards and session loader                                                |
| `app/layouts/`                                 | Root provider/scroll/focus composition, auth frame, header/sidebar frame                          |
| `app/providers/`, `app/config/`, `app/styles/` | Application-wide providers, validation setup and CSS                                              |
| `pages/<screen>/`                              | Screen composition and screen-private UI, helpers and display constants                           |
| `widgets/post-feed/`                           | Reused post cards, view mapping and feed error/loading presentation                               |
| `widgets/activity-chart/`                      | Reusable daily-count chart with a matching table, metric choice and load/error states             |
| `widgets/header/`, `widgets/sidebar/`          | Existing reusable site regions                                                                    |
| `features/`                                    | Existing sign-in/up, profile/password editing, publishing, comments, voting and subscribe actions |
| `shared/api/`, `shared/auth/`                  | Existing API/Query/Orval and memory-token/session infrastructure                                  |
| `shared/ui/`                                   | Reusable presentation, including the profile-load error used by profile and settings              |

Page slices are forum, post, search, login, register, dashboard, profile,
subscriptions, author, settings, notifications and admin. The post page shows the real post
(`GET /forum/posts/{slug}`) with its comments below it, and the feed links to it; opening a post
records no "opening" (that has its own rules, PWDRZ-186). The notification
page is reached from the header bell, which shows the unread count of the notification API;
PWDRZ-104 updates these queries through the [notification stream](../realtime-notifications.md). The profile lists the user's own published posts
(`GET /forum/posts?author=`, a page at a time); its sections without an API (comments, saved,
activity) are shown as not available yet, and the sidebar card shows only counts the platform has
(no followers yet). Screen-specific code
stays in its page; dashboard charts and a page's feed are not promoted to widgets
just because they are large. The shared post-feed presentation is genuinely
consumed by the forum and the profile.

The settings page has one URL per section (`/settings/profile`, `/settings/account`);
`/settings` and any section that cannot be opened go to `/settings/profile`. The
design's other tabs (notifications, appearance, privacy, content) are shown as not
available yet until the backend has endpoints for them. Profile editing lives only
on the settings page; the profile page is read-only and links to it. Both settings
sections reuse `features/edit-profile/ProfileForm` with the fields they show.

```text
src/
  main.tsx
  app/
    App.tsx
    config/configureValidation.ts
    layouts/{RootLayout,AuthLayout,MainLayout}.tsx
    providers/
    router/
      router.ts
      routes.tsx
      RouteErrorBoundary.tsx
      guards/
      __tests__/
    styles/globals.css
  pages/
    forum/
      index.ts
      ui/
      lib/
    post/
      index.ts
      ui/PostPage.tsx
    ... other implemented screens
  widgets/
    post-feed/
      index.ts
      ui/
      lib/
      config/
    activity-chart/
      index.ts
      ui/
      lib/
      config/
    header/
    sidebar/
  features/
  shared/
  store/   # existing state ownership, not reorganized here
  utils/   # existing compatibility utilities, not reorganized here
  test/
```

Only segments with real code are created. No new entities/processes layer,
empty folder scaffold, generic base page or route-generation mechanism is added.
The signed-in user's profile has one client copy (see "Session state and the signed-in user").

## Routing

React Router **7.18.5 Data Mode** uses explicit RouteObject configuration. The
router is not configured by filenames. The former `(auth)`, `(main)`,
`(protected)`, `[slug]`, `_ui`, `_lib`, `page.tsx` and `layout.tsx` structure has
been removed from source. Components use the project's PascalCase filenames.

The root `/` route composes RootLayout. Pathless AuthLayout/MainLayout routes
select the frame without adding URL segments. The index route `/` has no page: its loader redirects to `/forum`, the main page,
keeping the query and replacing the history entry (`RootIndex`, a leaf that draws nothing, only gives
React Router the leaf it matches first: without it the router warns in the console that the matched
leaf "does not have an element or Component", although the redirect happens before it is rendered). `forum/:slug` is a dynamic segment. Pathless AuthGuard and ADMIN RoleGuard
routes use Outlet directly, replacing two redundant wrapper-only layouts.
All ten existing URLs and their redirect/initialization semantics are retained.

Each page loads through its own public entry, for example:

```tsx
{
  path: 'forum',
  lazy: async () => ({ Component: (await import('@/pages/forum')).ForumPage }),
}
```

The exported routes are also consumed by createMemoryRouter in integration
tests. Test code does not import the live browser-router singleton. There is
no React Router Framework Mode plugin, automatic filesystem routing or server
rendering. Loaders/actions are not introduced: TanStack Query and the existing
Orval transport continue to own server-cache access and mutation behavior.

RootLayout keeps the current Query/Auth/Toast providers, scroll restoration
and path-change focus behavior. Providers are not recreated per page. Query-only
navigation keeps filter/pagination focus. The global route error boundary
retains the existing not-found and failure UI. API authorization remains in
Spring; Spring owns JDBC sessions and CSRF; Express transparently forwards HTTP (PWDRZ-99).

## Feed cards and the way to a post (PWDRZ-81)

Each card in the feed opens its own post: the title links to `/forum/<slug>` and the "N Comments"
link to `/forum/<slug>#comments` (the post page scrolls to the discussion once it has loaded). Both
are real links, so keyboard, middle-click and a copied address work, and the comments link is named
"3 Comments on <title>" so a list of links is not the same words once per card. Save has no API and
stays disabled with "Not available yet"; it is not described as an action.

**Share** (PWDRZ-216, `features/post-interactions/ShareButton`, on the cards and the post page)
copies `<origin>/forum/<slug>`, built from the slug so no query or fragment travels with it. "Link
copied" is said only when the clipboard took it; where it is denied or does not exist (an insecure
origin), the link is shown selected to copy by hand. The link grants nothing: the server still
decides who may read the post. A draft cannot be shared, and no share event is recorded.

The feed keeps the topic, tag and page in the URL (`?topic=`, `?tag=`, `?page=`), so Back from a
post returns to the same page of the same filter, and the browser restores the scroll position. The
e2e test `forum-navigation.spec.ts` follows this on the real stack: card, post, Back, the keyboard
path, a reload and a direct address, as a guest and a member, on a desktop and a phone width.

## Tag browsing (PWDRZ-107)

A post's tags come with the feed itself: every `PostSummaryDto` of `GET /forum/posts` carries a
compact `tags` list (name and slug, at most five, A to Z; PWDRZ-183), so a card never fetches its
post just to show tags. `toPostCardData` maps them, `PostTagLinks` renders each as a link to
`/forum?tag=<slug>` (`tagHref`, the slug is encoded), and the same card is used on the forum and the
profile.

- **The feed of a tag** is `GET /forum/posts?tag=<slug>`; the tag, the topic and the page live in the
  URL, so it survives a reload and works with Back and Forward. A tag on top of a topic shows the
  posts of both; clearing the tag keeps the topic.
- **Unknown or empty tags** are not errors: the feed says "No posts with the tag #x yet." and shows
  no other posts. Errors and loading follow the feed's fixed texts and retry.
- **Not used:** the 501 tag-specific posts endpoint (dropped by PWDRZ-143). A tag index or sidebar
  (`GET /forum/tags`) is optional and not built.
- **Tests:** `ForumFeed.test.tsx` and `postCard.test.ts` use the real feed shape (a listed post with
  tags), not a full post. `tag-browsing.spec.ts` starts from a tag on a real feed card and follows
  it through paging, Back and Forward, a category, an unknown tag and "Show all posts"; it also
  checks that no single post is read for its tags.

## The forum is the main page: filters and order (PWDRZ-111, merged with the home page)

There is one page for the feed: the forum, `/forum`. The old home page is gone, and `/` (also an old
`/?sort=top` link) redirects to `/forum` with the same query before anything is drawn, so bookmarks and
shared links keep working. The menu has one entry, "Forum", with the home icon, and no separate Home.

The page has the title with "Create Post", then under it the **Filters** button and the **Hot / New /
Top** tabs, then the posts of the real feed (`GET /forum/posts`, mapped by `toPostCardData`) with their
pages.

- **Filters** (`FilterMenu`, `useDisclosure`) is a button that shows a list: today the topics. The button
  says how many filters are applied (topic, tag, analytics dates, analytics category; the order and the
  page are not filters) so a closed list does not hide one. It opens and closes with Enter or Space, closes
  with Escape (the focus goes back to the button), on a tap outside and when the focus leaves it.
  Choosing a topic applies it, closes the list and puts the focus back on the button; the page resets. The
  chosen topic stays in view under the filters ("Topic: Gaming", "Show all topics"), like the tag and the
  analytics filters, each with its way to clear it, and "Clear all filters" clears all of them and keeps
  the order. An analytics category replaces the topic (they are one choice).
- **The tabs are server orders**, never a re-sort of the loaded posts:
  - **New** (the default, no `?sort=`) asks `sort=createdAt`: the newest post first. The forum used to open on
    the most recent activity; it opens on New now, as the home page did.
  - **Top** (`?sort=top`) asks `sort=voteScore`: the highest score first, of all time (there is no time
    window in the contract).
  - **Hot** is shown as "Not available yet" and cannot be opened. A hot order needs a ranking contract that
    does not exist: `lastActivityAt` moves only when a post is created or edited (comments and votes do
    not touch it), so it would be "new" under another name, and `GET /analytics/trending-posts` ranks by
    views, votes and comments but has no paging and none of the card data. It is a backend and product
    decision with no ticket yet; the dependency is written in `shared/constants/feedSort.const.ts`.
- **Address, refresh and history.** The topic, tag, order and page are in the address, so a reload and a
  shared link keep them. Picking a tab or a topic replaces the history entry, so Back leaves the page and
  does not walk through the choices; a tab keeps every filter and drops the page. An unknown or
  unavailable `?sort=` is New.
- **Loading.** While another order or topic loads, the posts of the previous one are not shown (they would
  look like the new choice): the feed query keeps its previous result only for the same topic, tag and
  order.

## Post page and Markdown (PWDRZ-164)

`/forum/:slug` shows one post from `GET /forum/posts/{slug}` (public) and its discussion
(`CommentSection`). The API answers 404 for a missing post, a deleted one, and a draft the reader
may not see, so the page has one truthful "Post not found" state (nothing of a draft leaks); a
failed load shows a fixed message with Retry. Feed cards, search results and a direct address all
open the same page and the same persisted body. The author sees their own draft, named as one.

- **Markdown.** The API defines post and comment content as Markdown. The post body is shown by
  `shared/ui/Markdown` (`react-markdown` with `remark-gfm`: tables, task lists, strikethrough). It
  builds React elements and never an HTML string, so nothing is injected.
- **What user text may do:** no raw HTML (`skipHtml`: script, iframe, handlers and style are
  dropped); links only to absolute http(s) and mailto addresses, plus the footnote anchors the
  renderer makes (`#user-content-…`, so text cannot point at other elements of the page). A web
  link opens in a new tab with `rel="noopener noreferrer nofollow ugc"`; a mail or footnote link
  stays in the tab. A `javascript:`, `data:`, relative or other fragment link is plain text.
  **HTTPS images are shown** (PWDRZ-231), loaded by the browser from their host with no referrer;
  the host still sees the reader's address. One that fails says "Image unavailable: alt" and offers
  the address. Any other image is a link named by its alt text ("Image: alt"), or plain text inside
  another link. Nothing is uploaded: the text holds only the address and the description. Headings start at h2, so the page keeps one h1 (HTML has no level below h6, so h5 and h6
  are both h6). A single line break stays a line break, as these posts were shown before Markdown.
  Code and tables scroll inside their own box, which is named ("Code", "Table") and focusable, so
  a long line never widens the page.
- **Tests.** `Markdown.test.tsx` runs about 50 real attack and mistake cases, each of which must
  come out inert; `post-detail.spec.ts` runs a hostile and rich post on the real stack (nothing
  executes, nothing reaches a tracker, no sideways scroll at 390 and 320 px), a member commenting,
  search to post, and the draft and missing states.
- **Comments** (PWDRZ-231) use the same component. They were plain text before, so anything written
  like HTML, and definition lines, are shown as typed (`keepTypedText`) instead of being dropped. Other Markdown signs in
  old comments (`#`, `*`, `1.`) now format. "My comments" excerpts still show the source text.
- **Toolbar** (PWDRZ-231): `shared/ui/MarkdownToolbar` above the post body and both comment boxes
  (bold, italic, strikethrough, heading, list, link, image link). It changes the selected text of
  the textarea as typing would. One Tab stop; arrows, Home and End move between the buttons.
- **Preview** (PWDRZ-231): `shared/ui/MarkdownEditor` adds Write and Preview above each of these
  boxes. The preview uses the same renderer (loaded on first use); the textarea stays mounted, and
  sending the form returns to it.
- **New dependencies:** `react-markdown` and `remark-gfm` (and their unified/remark packages), only
  in the lazy post-page chunk.

## GIF picker (PWDRZ-232)

A **GIF** button at the end of the Markdown toolbar opens a panel under it (search, a grid of stills,
a larger preview with a description for the alt text, Insert and Cancel; "Powered by GIPHY" in its
footer, as decided; nothing is added beside a published GIF). The GIF is written into the text as
`![description](https://media….giphy.com/…)`: Orbita stores only that reference and the description,
never the file, and the existing image renderer (PWDRZ-231) shows it after saving. Only `https`
addresses on GIPHY's media hosts are ever written (checked in the gateway and again in the page).

- **Through the gateway (decision of PWDRZ-232).** The browser never talks to GIPHY: it asks
  `GET /api/gifs/search?q=` and `GET /api/gifs/config` of our gateway (`gateway/src/routes/gifs.ts`),
  which asks GIPHY with its own key. So no key is in the page, and GIPHY sees the gateway, not the
  reader's address, cookies or referrer; only the typed words leave. The search asks for the family
  rating `g` and answers 404 while no key is set, 503 when GIPHY refuses the key or quota (the picker
  says it is unavailable, without Retry), 502 for any other failure (with Retry).
- **Switched on by the gateway.** `GIPHY_API_KEY` in the gateway environment (see
  `gateway/.env.example`; the project is educational, so a development key). Without it `config` says
  `enabled: false` and the toolbar has no GIF button, exactly as before. The page asks once, when
  the first editor shows its toolbar. The search has its own rate limit (`GIF_RATE_LIMIT_MAX`, 30 a
  minute per address) because it spends the provider's quota; it needs no session, as the gateway
  does not know one.
- **Keyboard and focus.** The button is the last stop of the toolbar. Opening puts the focus in the
  search box; the results are one list box (arrows move, Home and End go to the ends of the row,
  Enter or Space chooses). Escape closes only the panel. Cancel and Escape return to the GIF button;
  Insert returns to the text, after the inserted GIF, and never replaces selected text. A failed or
  refused provider is said in the panel and never touches the draft.
- **Motion.** The grid shows stills. The chosen GIF moves unless the person asked for less motion,
  and has a Pause or Play button either way. A GIF in a published post or comment is not paused
  yet (the renderer has no such control): a follow-up.
- **Still open:** the adapter is not verified against the live GIPHY API or its terms; a privacy
  notice (the typed words reach GIPHY through the gateway, and a reader's browser loads the GIF
  from GIPHY's servers) is not written on the data page.

## Own profile: comparison entry (PWDRZ-233)

"Compare my posts" (`/profile/publications`) is the first action of the own profile card, in every
section (Posts, Comments, Activity, Subscriptions), as a primary button (full width on a phone). It
is owner-only by place: the card exists only on `/profile` (a guest is sent to sign in), and the public
author page has no such action. It needs no profile data, so it is also offered under the error
card while the profile fails to load. The earlier small entry below the tabs on Posts is gone. The tabs,
including Activity, are unchanged. The layout is the assignee's own, as no frame for it was supplied;
the reviewer confirms it against the agreed Figma variant.

## Imports and public entries

Production dependencies flow `app → pages → widgets → features → shared`;
layers may be skipped. Page, widget and feature slices do not import peers on
the same layer. App and Shared are not partitioned into business slices.

Every new page slice has one small `index.ts` exporting its page component.
The new post-feed slice exposes only its supported components, view-data type
and mapper. These entries provide a concrete stable contract for router/page
consumers; they are not global barrels or a requirement to wrap every existing
feature in an index. Internal modules import their own concrete files, never
their own public barrel. No export-star surface or aggregate `pages/index.ts`
is introduced, so route lazy loading remains separated by page.

Existing feature/shared public files retain their explicit import conventions.
Use `@/` for cross-module imports and relative paths within the same directory.
Keep API DTO, constant, schema and extracted type suffixes from the naming guide.
No transitional aliases or forwarding files point to the removed Next folders.

Pure ProfileLoadError presentation moved to shared UI because both profile and
settings consume it. Settings does not depend on the profile page. Business
requests and cache/session ownership were not moved into the error component.

## Application shell (PWDRZ-28, reworked under PWDRZ-55)

The shell is compared with the design at 1440, 1024, 768, 390 and 320px, for a guest and for a
member with a very long name and a focused search; `e2e/tests/shell.spec.ts` holds that check
(every page link reachable by pointer and keyboard, "Create Post" whole on screen, the logo link
named "Orbita", and no horizontal scroll). Decisions:

- **Page links.** From 768px they are in the top bar with an icon each (Forum, which has the home icon, and Analytics);
  below 768px they are the bottom bar, with the profile for a member. The logo link is named by
  its visible text at every width.
- **User actions.** A member has the theme toggle, the notification bell and one account menu
  behind the user icon (name, Profile, Settings, Sign out), at every width, as in the design. Text
  links for the name, "Settings" and "Sign out" did not fit next to the page links and the search
  field between 768px and 1000px. A guest has the same menu on a phone and the Sign in and Sign up
  buttons from 768px. The search field is narrower from 768px to 1023px.
- **Analytics is public.** The dashboard route needs no session: its figures are the public
  analytics, and only the user's own totals need one (they are shown to a member only).
- **Unsupported actions.** An entry or action whose feature does not exist is left out of a menu
  (Messages, Saved posts, Your stats, Achievements, followers), or, where the design shows it
  inside a control we do have, shown disabled with "Not available yet" (Save, the profile
  and settings tabs). No counter, badge or trend is invented to imitate the design.
- **Sidebar.** The user card links only pages the app has (Profile, Notifications with its real
  unread count, Settings) with an icon each, and shows real post and comment counts. Community
  activity shows the platform's posts and comments of the last 7 days with an icon each; Trending
  Topics shows the categories with the most posts (no per-topic trend arrows: there is no trend per
  topic).
- **Guest card (PWDRZ-236).** A guest sees "Join the community" with Sign in and Sign up and one
  sentence, `GUEST_CARD_TEXT` (`sidebar.const.ts`): sign in to publish posts, comment, vote and subscribe
  to discussions. It names only what a member can do today (each leads a guest to sign in). It no
  longer promises saving posts (the member's Save is disabled, "Not available yet") or a personalized
  feed (the sign-up page says there is none); add an action to the sentence only when it works. There
  is no Figma frame for the guest card (the frames only have the member's), so the wording is an
  approved deviation. The sidebar is shown from 1024px; below that, Sign in and Sign up are in the
  header and its account menu.

PWDRZ-55 re-checked the shell on every route, not only three. `e2e/tests/shell-routes.spec.ts`
visits each public route as a guest and each member route as a member with a 100-character name, at
1440, 1024, 768, 640, 390 and 320px (640px is where the search field first appears), and checks that
the page never scrolls sideways, that every control of the top bar and of the bottom bar lies inside
the viewport and is at least 24 x 24px (WCAG 2.2 target size), and that on a phone the bottom bar does
not cover the end of the page. At 1440 and 390px, Tab also walks the top bar (and, at 390px, the bottom
bar) from its first control and every control must show an outline (the search field a ring).
The sign-in and sign-up pages are a standalone layout with no top or bottom bar, so only the overflow
check applies to them. Nothing needed fixing; the mobile Figma frame (232:5510: icon-only
bottom bar with Messages and Search, a menu button) was deliberately not copied: Messages has no
feature, and the labelled bar and the account menu already give every destination a name.

## Sign-in and sign-up pages (PWDRZ-29)

Every action on these pages has an outcome. What the backend cannot do yet is shown as unavailable,
with the reason on the page, and is not a control that does nothing or a link that ends in a 404:

- **Password recovery.** There is no recovery contract (no reset endpoint, no email delivery), so
  the "Forgot password?" link is gone and the password field says "Password recovery is not
  available yet." (`PASSWORD_RECOVERY_UNAVAILABLE_TEXT`).
- **Google, GitHub and Discord.** There is no social sign-in contract. `SocialSignInNotice` shows the
  providers as a plain list under a "Coming soon" badge, with a sentence that says to use the form.
  They are not buttons. It is the same pattern as the interests on the sign-up page (PWDRZ-154).

Both are provisional: the constants files (`login.const.ts`, `socialSignIn.const.ts`) name what is
missing and what to do when it exists. Building recovery or OAuth is new authentication work, not a
fix on these pages. A test lists every link on both pages and checks each one has a route.

## Profile page (PWDRZ-60)

`/profile` shows the signed-in user and is read-only. Editing lives under `/settings` (PWDRZ-108),
reached by "Edit profile" and by the "Settings" entry of the section bar. Both read the same cached
profile (`useMyProfile`), and a save updates that cache and the store, so the profile, the account
menu and the sidebar card show the same name.

- **Sections** are links (`/profile?tab=activity`), so a reload, the back button and a shared link
  keep the open one. A missing, unknown or unavailable value opens the posts (`parseProfileTab`).
- **Posts**, **Comments** and **Activity** have data. Each state is truthful: loading, an empty
  text, or a fixed error with a retry. A section that is not open does not request anything.
- **Saved** is shown as "Not available yet": the API has no bookmarks, and there is no ticket for
  them yet (see `PROFILE_TABS`).
- **Comments** (PWDRZ-214) lists the owner's visible comments from `GET /users/me/comments`, newest
  first, 10 per page (`useOwnComments`, keyed by the account). An available destination links to
  `/forum/{slug}#comment-{id}`; otherwise the row says why and names nothing of the post. Creating
  and deleting a comment refresh the list and the comment totals. Editing (PWDRZ-193) happens in the
  thread only, and refreshes this list because it shows the text.
- **A link to one comment** (`#comment-{id}`, `shared/lib/commentAnchor.ts`): the thread is paged,
  oldest first, and the API cannot say which page holds a comment, so `CommentSection` loads pages
  until it finds it, then marks, focuses and scrolls to it. A deleted or missing one is said so.
- **Activity** (PWDRZ-153) has two cards that read different endpoints and fail on their own. Where
  a screen is not in Figma, the ticket's frames (Profile / Activity, desktop 1440 and mobile 390/320,
  light theme) are the reference.
  - **Daily activity** ("Only you") draws the owner's own posts and comments per UTC day from
    `GET /analytics/me/activity?period=7d|30d` (PWDRZ-209; `useMyActivityTrend`, one cache entry per
    window, nothing requested for a guest, the cache cleared at sign-out with the rest). It reuses the
    activity-chart widget (a bar per day, the table of the same days written `YYYY-MM-DD`, the
    marks legend). The window, the metric and the open table live in the address
    (`?tab=activity&period=30d&metric=comments&activityTable=1`; an unknown value is the week and
    posts), so a reload and a shared link show the same view.
  - **Counts as the API gives them:** a measured quiet day is `0`; a day before the account's
    history (`collectedFrom`) has no value and is "Not measured" in the chart, the table and the text
    alternative, with the note "Your history starts on ... UTC. Earlier days are not zero." The last
    day is today and is marked partial; the window line ("Nov 20 – Nov 26, 2026 · UTC. Today is
    partial, counted up to 14:30 UTC.") is built from the response's window (its end is exclusive) and
    read time. "Posts/Comments in this period" are the response's `postsInWindow` and
    `commentsInWindow`, not a sum of the drawn days. No six-month history is invented, and the
    series is the owner's whatever their public-summary setting says (PWDRZ-210/212 own that).
  - **States:** two skeletons while loading; a window with only zeros keeps the chart and says
    "No posts recorded in this period."; a failed load is a fixed message with a retry (never the
    server's text); a failed refresh keeps the figures with "We could not refresh your activity..."
    and a retry.
  - **All-time totals** (PWDRZ-145, `GET /analytics/me`) are not the window's: posts, comments,
    upvotes and downvotes received, votes cast and the last activity date. While this section is
    open the profile card hides its own copy of the vote totals, so a failure is shown once.
  - **Gateway-backed check:** `e2e/tests/profile-activity.spec.ts` compares the page with the API's
    own answer for both windows (payload attached as `own-activity-7d.json`), covers a deleted
    comment, another account and sign-out, failures, narrow screens in both themes and the keyboard.
    The real stack cannot back-date posts, so multi-day shapes are checked in the component tests
    with the contract's own example; the e2e account is new, so its earlier days are "Not measured".
- **Left out of the design on purpose:** karma, badges, recent activity, followers, location, website
  and Follow. There is no data for them, and the numbers would be invented. The profile card shows
  the real vote totals (upvotes received, downvotes received, votes cast) instead. Reviewers should
  confirm this.

## Post voting (PWDRZ-97)

The post page also composes public/author engagement under PWDRZ-169. Its query
ownership, account isolation, refresh/error behavior and precise metric labels are
documented in [post engagement](../post-engagement.md#post-page-insights-pwdrz-169).
Analytics opens the initially hidden card from the post action row; unavailable
analytics keep a disabled-looking button with an accessible explanation. The outer
toggle is independent of the card's compact/expanded state. Retry also reads the
article; there is no separate Refresh insights button. Accepted votes and comment changes
invalidate the affected post's summaries. The author's daily openings (PWDRZ-171) sit in the
same card; see [post engagement](../post-engagement.md#author-daily-openings-pwdrz-171).

A vote is the server's. The screen changes only when the API has answered (`useVotePost`), so a
rejected or failed request leaves the post as it was and shows a fixed message; there is nothing to
roll back. This was chosen over optimistic updates on purpose: a vote the server did not accept is
never shown. The buttons show a busy state while a request runs.

- **Cast, switch, retract.** The same direction again retracts (`DELETE /forum/votes/{id}`), anything
  else casts (the server switches an existing vote). A cast answers with the new score. A retract
  answers 204, so the score is computed and then confirmed by a reload of the lists.
- **One cache answer for every copy.** The feed, the profile's list of posts and
  the post page all get the same outcome, so they agree without a reload.
- **One request at a time per post.** A column asks the mutation cache at the click
  (`queryClient.isMutating` with `votePostMutationKey`), not the last render: a double click
  delivers its second click before the screen has caught up, and a vote started on another screen a
  moment ago also counts. The busy look comes from `useIsMutating`.
- **Guests** are sent to `/login` and nothing is requested. A 401 is silent: the session handling
  already sends the user to sign in.
- **Tests.** The unit tests cover each rule above. `vote-consistency.spec.ts` runs the real stack:
  cast with a double click (one request), the post page and the feed agree, switch, reload, retract.

## Editing an own publication (PWDRZ-190)

The post page offers **Edit post** to the current author when the existing
backend permits editing: published posts and own drafts, plus locked own posts
for staff. It does not add moderation controls for other authors. The modal
shares its presentation with creation, but has only title/body and Save/Cancel.

- Title/body limits are 120/5000. Only changed fields are validated and sent to
  the generated `PATCH /forum/posts/{slug}`; an unchanged longer historical
  value does not prevent correcting another field. Text is not silently
  truncated or trimmed, preserving Markdown whitespace.
- Cancel, Escape, Close and a backdrop click discard this edit; reopening starts
  from the latest loaded post. Pending saves cannot be closed or submitted
  twice. A background refresh does not replace the open draft.
- Ordinary failed saves keep input in the open form. Validation errors are
  associated with fields; other failures use fixed messages. A 403/404 refreshes
  the post's availability. Session/account transitions retain the existing
  cache isolation; no persistent draft recovery or automatic mutation replay is
  introduced.
- Confirmed text updates detail/feed/profile/search/trending caches without
  replacing newer engagement. Lists refetch their ordering and membership.
  Editing updates the backend's last activity time and may move a post in an
  activity-sorted feed. The current API does not detect two editors changing
  the same field concurrently.
- Editing sends no opening event. Opening delivery belongs to PWDRZ-166; the
  E2E measurement separates the edit/save/cancel sequence from navigation and
  deliberate reload.

The tests cover partial PATCHes, limits, errors, background refresh, pending
requests, account changes, cache races and real persistence/security/opening
counts on the managed stack. Actual results and limitations are recorded in
[PWDRZ-190 evidence](../../agent-task-backlog/pwdrz-190-execution.md).

The adjacent comment header wraps author/date on narrow screens and breaks
long unbroken names without truncation. The real-stack regression includes a
100-character display name in root and nested comments at 320px.

## Withdrawing and restoring an own publication (PWDRZ-215, QA-02)

The author can take a published post out of public view and put it back, from the post page and from
the own list of publications. It uses only what the backend allows (`PATCH /forum/posts/{slug}` with
`{status}`, `PostService.update`): PUBLISHED -> DRAFT (withdraw) and DRAFT -> PUBLISHED (restore).
LOCKED is the moderators' (a locked post refuses its author everything) and DELETED is gone, so those
offer nothing, and **deleting** is another operation (content-deletion policy) that is not offered.
There is no Figma frame for any of this (the frames only have the Draft/Published/Locked labels in
Compare my posts): it is built from the existing components and tokens, and the reviewer confirms it.

- **Where.** `features/publication-visibility`: `PublicationVisibilityControl` (the button and the
  question; `visibilityAction(status)` decides what is offered), `OwnPostVisibility` (the post page's
  version, shown to the post's own author only, beside "Edit post") and `WithdrawnNotice` (to the
  author of a draft: "This post is withdrawn ..."). `PublicationDetails` in Compare my posts holds the
  same control in a row's details: that list has the author's drafts, and a withdrawn post is not in
  the profile's Posts tab (which lists public posts only), so this is where it is restored.
- **The question comes first**, for both directions: an inline `alertdialog` that says what the change
  does, from the verified behaviour. Withdraw: only you can see it, everyone else gets "not found";
  it leaves the feed, search, tags and recommendations; public statistics and the public profile
  summary stop counting it and its comments; its comments, votes and openings are kept and your own
  analytics still show them; comments and votes are closed meanwhile; restore any time. Restore:
  readable again at the same link with its comments and votes, back in the lists, counted again by its
  original date. "Keep ..." has the focus, Escape keeps the post and returns focus to the button.
  Nothing is sent before the confirmation.
- **Outcome.** Server-confirmed (`useSetPublicationStatus`): nothing changes until the server says so.
  One request however often the button is activated (`aria-disabled`, focus kept), and the question
  cannot be closed while it runs, so a failure is said where the user is looking. Success: a toast
  ("Post withdrawn. Only you can see it now." / "Post published again. Everyone can read it."), the
  button now offers the opposite change and has the focus. It is announced even if the user left the
  page meanwhile (the post really changed), and never to another account if the session changed.
  Failure: fixed words in the question (a refusal, a post that is gone, or "Nothing was changed. Please
  try again."), focus on the message, Try again from the same place; a 403/404 also reads the post
  again. The server's text is never shown.
- **Caches** (`publicationCache.const.ts`): the post on screen takes the server's status (its newer
  engagement is kept), the own list shows the new status, and every query that depends on what is
  public is marked out of date and read again where it is shown: all post lists and the feed, the
  author lists, search, tags, categories, recommendations, all public and own analytics, the public
  profile summary, the public profile and the signed-in user's own counts, and the subscriptions. An
  answer for a session that ended or was replaced is dropped without touching the next account's reads.
- **Another viewer with the old URL.** A fresh visit is a 404 (the API's rule), shown as "Post not
  found". A page that was left open asks again when the tab comes back (`usePost` refetches on focus
  even within the minute reads are kept fresh) and then shows "Post not found" instead of the old text.
- **Checks.** Component tests through the real ApiClient (`PublicationVisibilityControl`, the post
  page, the list), the cache hook and the rules; and `e2e/tests/publication-visibility.spec.ts` on the
  real stack: owner A, a separate member B and a guest compared with the API before the withdrawal,
  while withdrawn (404 for B and the guest, the feed, tags, public totals -1 post and -2 comments, the
  public summary 0 and 0, B's open page "not found", the owner keeps access and the list says Draft)
  and after the restoration from the list (everything back); a refused change; and 1280/390/320 px in
  both themes with the text at 4.5:1 or more and a visible focus ring.

## Settings page (PWDRZ-108)

`/settings` is its own screen, separate from `/profile` (which only shows the profile). It uses the
whole width with no sidebar, as in the design: a route says so with `handle: { wide: true }` and
`MainLayout` reads it. The way back is "View profile", and the profile has "Edit profile".

- **Sections** are links (`/settings/profile`, `/settings/account`), each with its icon. Leaving a
  section with unsaved edits asks first (Keep editing / Leave and discard changes).
- **Profile** and **Account** share one form (`ProfileForm`): one validation, one save path
  (`PATCH /users/me`), one cache (`useMyProfile`) that the profile, the account menu and the sidebar
  read, so a saved change shows everywhere. Each section sends only the fields it shows, and only
  the ones that changed. Save is off until something changed; Discard throws the draft away. A
  rejected value is said next to its field; a failed save shows a fixed message with Retry (the
  draft is kept). The username is shown read-only and is never sent.
- **Avatar** is a link to an image (`avatarUrl`, validated as http or https), not an upload. The
  design's upload is shown as "not available yet" text, with no control.
- **Change password** is a separate form (`POST /users/me/password`). It confirms first, because it
  signs the user out everywhere; a wrong current password is said and nothing changes.
- **Privacy** ([PWDRZ-211](https://project-wdrz.atlassian.net/browse/PWDRZ-211)) holds one choice:
  whether the limited public analytics summary (the number of public posts and of visible comments
  for 7 or 30 UTC days) is public. The server is the only source of the state
  (`GET/PUT /users/me/analytics-visibility`, private by default); the box is applied only by Save,
  a failed save is never reported as saved and keeps the draft with Retry, and the page says before
  enabling who can see it, which two numbers become public, what stays private and how to turn it
  off. When it is on, the preview is the real public summary; when it is off, the cached public
  summary of the account is removed from the application as the change is observed. Copies a
  visitor already made cannot be recalled, and the text says so. The section links to "My data and
  privacy" (PWDRZ-218) and to the public profile (PWDRZ-189).
- **Not available yet:** Notifications, Appearance and Content are shown, cannot be opened,
  and are never sent to `PATCH /users/me`; Delete account has no working button. Location, website,
  e-mail preferences and upload have no API. The dependency of each is written in
  `settingsView.const.ts`. None has a ticket yet.
- **Toasts** are at the bottom right (they covered the header's bell and account button at the
  top), above the bottom bar on a phone.
- **Tests.** Unit tests cover each rule above; `settings.spec.ts` runs them on the real stack: save
  and reload, validation then correction, discard, leaving with a draft, the way back to the
  profile, a wrong current password, the password change and signing in again.

## My data and privacy (PWDRZ-218)

`/privacy` (`pages/privacy`) is public. It renders the categories of
`GET /api/privacy/data-processing` (PWDRZ-217) with the server's own words for purpose, fields,
audiences, retention and controls; the opening retention is read from `openingDetails`, never
written by hand. A `schemaVersion` other than 1 is not rendered. The browser storage topic reuses
the items of the storage dialog, so the two cannot disagree. It is not a privacy policy and makes
no compliance claim.

A signed-in user also sees their own values, keyed by account: the profile (`GET /users/me`), the
totals (`GET /analytics/me`), the ten most recent followed posts (with a link to
`/subscriptions`, PWDRZ-188), the analytics visibility and the two optional storage choices. Each
section loads and fails on its own. Editing stays in the settings and the storage dialog. A guest
causes no private request. It is linked from the main footer, registration (new tab), the profile card
and the Privacy settings.

## Session state and the signed-in user (PWDRZ-150)

The signed-in user's profile has one client copy, the TanStack Query entry of `GET /users/me`
(`shared/api/profile/currentUser.ts`). The header, the sidebar, the guards, the comment form and the
profile and settings pages read it (`useCurrentUser`, `useMyProfile`), so a save or a refetch shows
everywhere. The Zustand `authSlice` keeps only the session lifecycle (`sessionStatus`,
`isAuthenticated`, `isInitialized`), documented in the slice. Tests that need a signed-in user use
`@/test/session` (`signInUser(client, user)`), which marks the session and seeds that client's
cache. Details and the account-isolation rules are in [sessions.md](../sessions.md).

## Theming

The app has a light theme (the default) and a dark theme, as in the Figma design. Components
never name a theme colour such as `slate-800` or `gray-50`: they use the semantic tokens of
`app/styles/globals.css` (`bg-page`, `bg-surface`, `bg-raised`, `border-line`, `text-fg`,
`text-fg-soft`, `text-fg-muted`, `text-fg-subtle`, `text-accent`, `text-danger`, `text-warning`,
`cat-*` for categories). A colour with no token (an error box, a brand colour) uses the `dark:`
variant, for example `bg-red-50 dark:bg-red-500/10`. Text on a coloured button stays `text-white`.

The theme is `data-theme` on `<html>`. `public/theme-init.js` sets it before the first paint
(stored choice, else the system preference; it is an external file because the gateway's CSP
allows no inline scripts). `ThemeProvider` keeps it in step with the system and with other tabs,
and the header's `ThemeToggle` switches it. Add a token, not a hard-coded colour, when a new role
is needed.

## Browser storage and consent

Storage preferences are local to this browser/origin, independent of the account and server-side
authorization. Spring still owns SESSION/CSRF. There is no consent HTTP endpoint, database
journal or cross-device synchronization for these two browser features.

The compact fixed bottom panel offers equally weighted **Accept all** / **Reject all** and
**Customize**. The latter opens a native modal with independent theme/history switches.
First-time switches are off. Footer **Storage settings** opens the modal directly on main,
login and registration layouts. Close/Escape discard the draft; scrolling is never consent.
The panel does not take focus. Its measured height reserves page space and scroll padding;
mobile navigation and toast offsets use the same measurements. The modal contains keyboard
focus and restores its opener, or main content when that opener disappeared.

### Inventory and retention

| Mechanism / key                                | Purpose and retention                                                                                                                                                                                                                                                                         | Classification for this implementation           |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Spring `SESSION` cookie                        | Sign-in and CSRF/session protection. Host-only, HttpOnly, SameSite=Strict; Secure outside explicit HTTP development; no normal Max-Age/Expires. Server idle 60 minutes and absolute 12 hours are validity limits, not a guarantee of browser cookie deletion. See [sessions](../sessions.md). | Necessary; never controlled by optional switches |
| localStorage `orbita.consent`                  | Versioned decision with a fixed 180-day lifetime from explicit Save/Accept/Reject                                                                                                                                                                                                             | Necessary to remember choices                    |
| localStorage `orbita-session-change`           | Fallback when BroadcastChannel is unavailable: latest session-change notification, no credentials; retained until overwritten or browser storage is cleared                                                                                                                                   | Necessary to reconcile sign-in across tabs       |
| sessionStorage `react-router-scroll-positions` | React Router navigation restoration within the tab session                                                                                                                                                                                                                                    | Necessary navigation state                       |
| sessionStorage `orbita.dashboard.positions`    | Dashboard scroll restoration, at most 20 entries, within the tab session                                                                                                                                                                                                                      | Necessary navigation state                       |
| localStorage `orbita.theme`                    | Explicit light/dark choice until revoked, expired, replaced or browser storage is cleared                                                                                                                                                                                                     | Optional: `theme`                                |
| localStorage `orbita.recentSearches`           | Last five search terms until removed, revoked, expired, replaced or browser storage is cleared                                                                                                                                                                                                | Optional: `recentSearches`                       |

Necessary mechanisms are grouped under plain-language “Secure session”, “Your choices” and
“Navigation position” in the UI. Technical identifiers stay in source/developer documentation.
Search terms can contain personal information; never describe them as inherently anonymous.
Do not add credentials or tokens to browser storage.

### Local contract and migration

`shared/lib/storageConsent.ts` owns this record:

```json
{
  "version": 2,
  "decidedAt": 1795680000000,
  "permissions": { "theme": true, "recentSearches": false }
}
```

`decidedAt` is an integer UTC epoch timestamp in milliseconds. The agreed 180 days is a product
decision, not a statutory default. Reads and visits never refresh it. Only an explicit saved
decision creates a new date. Missing, malformed, future-dated, unsupported or expired records
enable neither purpose and trigger the panel. Old `granted`/`denied` answers have no date or
independent choices: discard them, remove optional data and request a new decision.

Every optional read/write checks `hasStorageConsent('theme' | 'recentSearches')`, including the
blocking CSP-compatible `public/theme-init.js` before first paint. Without permission, theme
changes affect the current visit only and search history is neither read nor retained.
An explicit theme chosen before answering is saved if permitted; the system default alone
is not pinned. Revoking theme restores the system preference and deletes only that key.
Revoking history clears its key and mounted suggestions without affecting an allowed theme.

`StorageConsentProvider` revalidates at startup, native cross-tab storage events, focus,
pageshow, visibility restoration and active-page expiry. Timers are bounded to the browser's
32-bit delay limit. Closed/suspended pages clean expired data on their next execution; a web
page cannot delete browser data while it is not running. An open draft resets to an externally
changed answer with a visible notice.

A failed save/cleanup is shown as an error with retry. Optional I/O is disabled for that
document until a successful explicit save; this local safety lock does not erase a valid
shared answer in other tabs. Cleanup is best effort when browser access is blocked, so do
not claim data was deleted in that case. Ordinary theme/history value-write failures still
leave the feature usable for the current visit, without promising persistence.

For a new optional purpose, update the permission schema/policy version as appropriate,
`OPTIONAL_STORAGE_KEYS`, `OPTIONAL_STORAGE_PURPOSES`, guarded consumers, early bootstrap,
panel/dialog purpose descriptions, this inventory and migration/parity tests. A new key must
not silently broaden a previous grant.

### Boundaries and unverified classifications

This UI controls browser persistence only. Reject all does **not** disable existing server-side
post-opening recording or analytics; there is no analytics switch. Authentication/session
policy and server collection/retention remain separate concerns. No external CMP is installed.

The necessary/optional classification and copy are engineering decisions for the agreed
local scope, not reviewed legal text or a compliance claim. Legal applicability, any wider
privacy notice and deployment-specific review remain team decisions; no public launch is
assumed by this implementation.

## Analytics figures

The sidebar ("Community activity", "Trending Topics") and the dashboard show only what the
platform counts, read through `shared/api/analytics/` from the public analytics endpoints
(`/analytics/public/comparison`, `/public/activity`, `/public/categories`, `/trending-posts`) and
the signed-in user's own totals (`/analytics/me`). The admin-only `/analytics/summary` and
`/analytics/trends` are not used by these pages. Never put a fixed or invented number on a page:
if the platform cannot know a figure (online users, posts per minute, hourly activity), the page
does not show it. A card that reads a query uses `shared/ui/QueryState`, so loading, a fixed
failure message with a retry, and "nothing yet" look the same everywhere. Charts carry their
values as a text alternative.

`/analytics/public/activity` and `/analytics/public/comparison` take `period=7d|30d` and either
`categoryId` or `uncategorized=true` (PWDRZ-207). Without a filter they cover all categories.

| Request              | Posts, comments         | Openings                                  | Scope                              |
| -------------------- | ----------------------- | ----------------------------------------- | ---------------------------------- |
| `/public/activity`   | per day and total       | per day and total                         | all, one category or uncategorized |
| `/public/comparison` | both windows and change | both windows; change only when comparable | all, one category or uncategorized |
| `/public/categories` | posts only              | none                                      | always all categories              |
| `/trending-posts`    | ranking only            | part of the ranking                       | always all categories              |

- Both filters together or a malformed value give 400. A category readers cannot see gives 404:
  an unknown one, or a hidden one without public posts. The response repeats the applied filter.
- Comments and openings belong to the current category of their post. Hiding or moving a post
  changes past figures too.
- A day with `openingsMeasured: false` has `openings: null`, not 0. In the comparison
  `openingsCoverage` is `FULL`, `PARTIAL` or `NONE`. `openings.change` and `changePercent` are null
  unless `openings.comparable` is true, and `changePercent` is also null for a previous value of 0.
- Openings count intentional openings, not readers.

## Tests and scope

Tests move with their UI/helper modules. Page/form and session/provider
integration tests live under app/router or app/providers, where assembling the
participating layers is intentional. Existing behavioral assertions and all
service coverage thresholds remain. New source-boundary checks cover downward
imports, peer-slice isolation, public page/widget integration and self-barrel
cycles. They do not claim that existing store/utils have been redesigned.

Run root check, frontend coverage/build and managed real-stack E2E after a
routing refactor. Never replace actual backend/browser acceptance with mocked
planned feature success. Product placeholders and their owners stay unchanged.

## Dashboard category distribution (PWDRZ-179)

The screen-private `CategoryDistributionCard` reads the existing generated public category operation
through `usePublicCategoryDistribution`, using the dashboard's shared 7d/30d selection. Its horizontal
bars follow Figma Dashboard `25:1715`, card `143:1931`; category colours reuse the forum's theme tokens.
Every API row is preserved in server order, including zero categories, returned hidden categories and
the final `category: null` row ("No category", also including deleted associations). Nothing is grouped
into "Other" or filled from the static topic list. Bars compare counts against the largest count;
the expandable semantic table shows each row's API count and share of `totalPosts`.

An empty window has a truthful message, zero counts and "Not applicable" shares. Other shares are
formatted as percentages with up to two decimals; rounding is not redistributed to force 100%.
Window bounds and update time come from the category response in UTC; the end is explicitly exclusive.
Initial failure uses the shared retry presentation. A failed background refresh retains the last
values and timestamp with a recoverable notice. Another period never borrows the previous period's
values. Separately fetched activity and category responses need not be the same database snapshot.

`CategoryRow` retains the API category object/ID and the distinct uncategorized identity used by
publication links. Dashboard-wide metadata and refresh feedback are described below.

## Open publications from public analytics (PWDRZ-185)

The dashboard's post bars and category rows, and the equivalent semantic tables, link to `/forum`.
Comments remain informational. Links preserve an explicit creation-time range: `createdFrom` is
inclusive, `createdTo` exclusive. Day links use UTC midnights; category links copy the **displayed
response's** `windowStart`/`windowEnd`, plus `categoryId` or `uncategorized=true`. Zero remains
inspectable; missing measurements have no link. These are current public records (PUBLISHED/LOCKED),
not a historical snapshot; new posts, visibility or category changes can change the count later.

The small `features/publication-drilldown` module builds, parses and clears these URLs. Wire fields
reuse generated types. Malformed dates, reversed/equal ranges, duplicate filter parameters or
conflicting category selectors show an invalid-filter state without querying the unfiltered feed.
Open bounds are supported. A correct but unknown category ID returns the real empty selection.
Raw `status`/author/search API parameters are not exposed by this forum URL parser.

Existing `topic`, `tag`, `sort` and 1-based `page` links retain their meanings. Selecting a topic
replaces an ID/uncategorized selector and resets the page while keeping dates/tag/order. An ID is
shown as an explicit filter rather than falsely selecting All in the static topic buttons.
Clear dates/category/all resets the page, preserving independent tag/order filters. Pagination
retains every bound. The generated query key and placeholder compatibility include all filters;
only a page change in the same selection can keep placeholder data, never visible old posts.
Analytics selections use zero stale time so reopening a cached link revalidates current visibility,
including inside the application's normal 60-second freshness window.

`categoryName` is optional source-label text, never a filter. Prefer a name from the category list
or matching returned post. For an unlisted/missing category, display the source name explicitly as
"name from analytics", or the numeric ID if no name is available. A failed category-name lookup
does not block the feed or toast server text. The active filter says the actual UTC bounds and
current-visibility semantics; empty results do not claim the platform has no posts.

Dashboard settings live in its URL: `period=7d|30d`, `metric=posts|comments|openings`, the category
selection `categoryId=<id>` or `uncategorized=true` (PWDRZ-208), `activityTable=1` and `categoryTable=1`
(0/missing closes a table). Defaults are 7d/posts/all categories/closed. Setting changes replace
the history entry with `preventScrollReset`; publication links push a new entry. Reload, copied
dashboard URLs and Back restore the settings. RootLayout still owns ordinary scroll restoration;
`useDashboardScroll` completes a POP/reload restore when initial loading placeholders have cleared
and the dashboard is tall enough. Loading skeletons can temporarily add more height than the result.
Its listener teardown and position persistence run during layout cleanup, before Router resets
scroll for the next route; passive cleanup can observe that reset and overwrite the departure Y.
It keeps at most 20 entry-keyed Y positions in session storage, stores no figures or account data,
stops after five seconds or on user input, and tolerates blocked storage. Data can refresh under
the normal Query policy. No analytics snapshots or account data
are stored in these settings.

`ActivityChart` accepts optional per-day destinations and controlled table disclosure. Without
them, author charts retain their original behaviour. Interactive charts use group semantics with
named links instead of hiding controls inside `role="img"`/`aria-hidden`. Category rows have full
hit areas. The daily chart can scroll inside its own container to keep 30-day targets at least
24 CSS pixels wide; the whole page stays within the viewport. The table offers the same links.

Verification lives in the adjacent helper/component/transport/router tests and
`e2e/tests/analytics-drilldown.spec.ts` on the managed migrated stack. Execution evidence and source
revisions are recorded in `docs/agent-task-backlog/pwdrz-185-execution.md`.

## Sort tabs: the size of the design

The Hot/New/Top bar follows Figma Home: desktop (dark, node `25:10`) and mobile (light, `258:489`). A 36px
bar with 3px of padding and no gap, tabs 29px high, 14px semibold text; the tabs have 8px at the sides plus
a 1px border from 768px (the bar is 139.8px wide, Hot, New and Top 41.9, 48.5 and 43.4px) and 6px plus the
border below it (128px wide, 38.2, 44.2 and 39.6px). An unselected tab is `text-fg` in the light theme (the
light frame) and `text-fg-muted` in the dark theme (the dark frame shows `#94a3b8`, which is 3.9:1 on the
bar, below the AA target of 4.5:1; `fg-muted` is 6.7:1). This is the one place with `dark:`, because the
two designs give the same role two colours. Hot stays shown as not available (`feedSort.const.ts`); a
disabled control is exempt from the contrast target, and it is named for assistive technology.

**Deviations from the design** (to be approved, not a 1:1 match): in the dark theme the selected tab has a
filled background where Figma shows only a brighter label (a control needs a visible mark in both themes),
and the unselected dark label is `fg-muted`, not `#94a3b8`. `e2e/tests/forum-sort-filters.spec.ts` reads the sizes
and colours from the real layout at both widths and in both themes.

## Dashboard: the most active posts (PWDRZ-175)

The "Most active posts" card follows the charts in the dashboard comparison layout. It lists what
`GET /analytics/trending-posts` returns for the shared 7/30-day window with
`limit=5` (the contract allows 1-50), in the server's order; every title links to its post by slug
(`postHref`), with its category chip and its totals. Another window shows its own loading state, never
the previous window's posts. Empty, failed and failed-refresh states use fixed words and a retry, and
never a sample post.

What the card says is the contract's, kept in `dashboard.const.ts`:

- the score is openings + 2 x votes cast (up or down) + 3 x visible comments made inside the window;
- the window is the span of 168 or 720 hours before the request, **not** whole UTC days like the
  charts and the key figures;
- ties go to the higher vote score, then the more recent activity, then the newer post;
- only published or locked posts with some activity are listed, so fewer than the five asked for can appear;
- the response carries no score and no read time, so none is shown. The numbers under a title
  (views, vote score, comments) are the post's totals **over all time** and are said to be (also to
  assistive technology); they are not the ranking score. Figma's "engagement %" would be invented, so
  it is not drawn.

The rules are a native `<details>` ("How posts are ranked"), which the keyboard and screen readers
operate without script. `e2e/tests/dashboard-top-posts.spec.ts` compares the list with the API's own
answer on the real stack, opens a title by keyboard, and fails the endpoint.

## Publishing a post: the dialog closes and a notice follows (PWDRZ-101 follow-up)

Once the post is published (`POST /forum/posts` answers 201) the create-post dialog **closes by itself**
and the form is dropped, so the next opening starts empty. A toast outside the dialog says
"Post published!" with "Your post is now live and visible to the community.", a **View post** button
(`/forum/<slug>`, the slug encoded) and the toaster's close cross. It stays five seconds
(`POST_PUBLISHED_TOAST.durationMs`; other toasts keep the toaster's four) and leaves with the toaster's
exit animation; the cross closes it at once. The feed query is refreshed, so the post is in the list.
A failed publication changes none of this: the dialog stays open with its error and the draft.

- The success banner inside the dialog (Figma `346:1333`) is gone by the user's decision. The notice has
  no Figma frame: it uses the app's own toast style; the nearest design is the UI Kit "Alert / success"
  (`18:254`), which is not applied.
- **Known limit (WCAG 2.2.1):** the notice waits while the pointer is over it, and while the toaster
  is expanded with its hotkey (Alt+T), but it is **not** kept while only the keyboard focus is on its
  button: it goes after five seconds. The same post is in the feed, which the keyboard can reach, and the
  notice is announced politely when it appears. Keeping it open on focus needs more than the toast
  library offers (an own timer), and is left to a product decision.
- `e2e/tests/post-published-notice.spec.ts` checks the automatic close, the focus returning to "Create
  Post", the five seconds, the cross, "View post" and the pointer hold on the real stack.

## Post openings (PWDRZ-166)

The SPA tells the platform when a reader opens a post (`POST /forum/posts/{slug}/openings`); reading
the post or its statistics counts nothing by itself. `PostPage` calls `useRecordPostOpening(slug,
shown)` (in `shared/api/forum`), and every way to a post (feed, search, tags, a typed address) ends
there, so this is the only place that records.

- **What counts as an opening:** the post is on screen for a slug the page was not showing before. A
  direct entry, an explicit reload, a navigation from any list, and Back or Forward onto the post each
  mount the page (or change its slug) and are one opening. Re-renders, the window's focus, a
  background refetch of the post, a failed or missing post (404), the statistics and their refresh,
  and a `#comments` link on the same page record nothing. The author's own openings count too, as the
  backend accepts them.
- **The id:** a new random UUID for each opening (`newOpeningId`), kept only in the hook and never
  stored (not in storage, not between openings), so it names the opening and not the reader. A retry
  reuses it, so a repeated delivery is counted once by the backend.
- **Retry and failure:** a TanStack mutation with `networkMode: 'always'`, at most two retries (waits
  of 1 s and 3 s), only for a lost connection, a 5xx or a 429, and for a first 403 (the client then fetches a new CSRF
  token, and an opening is safe to repeat by its id); a second 403, a 400, a 404 or a request the
  client cancelled because the session changed is not repeated. It is
  silent (no toast, no unauthorized redirect, no state on the page) and a failed recording never
  stops the post from being read or shows a message.
- **Tests:** unit tests for the hook and the id, `PostOpening.integration.test.tsx` through the real
  `ApiClient`, and `e2e/tests/post-opening-recording.spec.ts` on the real stack as a guest and a member
  (the count is read from the API's `viewCount`).

## Post page: the comments link keeps its place (PWDRZ-174)

A "N Comments" link opens the post at `#comments`. The post, then its insights card, load after the
first paint, and the card grows when its figures and chart arrive, which used to push the comments
out of view after the one scroll. `useScrollToComments` scrolls to the comments when the post is
shown and again when the comments themselves have moved (only then: their own growth never pulls the
reader back). It lets go as soon as the page is not where it left it (a scrollbar drag, find in
page), at the reader's first scroll, tap, click or key, and after five seconds, so it never fights the
reader. Another post runs it again.

## Dashboard for guests: window, read time and failed refresh (PWDRZ-174)

`/dashboard` is public and a reload on it works for a guest. The /admin route keeps its role guard.
The activity and category cards show the UTC dates, read time, and partial-day note from their own
responses using `WindowMeta`. The activity chart shows its total posts and comments. Each card
keeps its own read time because the endpoints are queried independently.

A failed background refresh keeps the last values with a fixed message and Try again
(`RefreshFailedNotice` in the activity and category cards). An initial failure has its own panel
and retry. `ActivityChart` renders its notes through the `meta` slot when it has figures.

The activity card follows Figma Dashboard `25:1715`: one bar per UTC day ("Posts and comments by
day"; the data table and the metric switch stay), and each key figure has its own picture (posts,
comments). Figma's other blocks (active users, views, quick stats, hourly activity, engagement
breakdown) are sample data the platform cannot count, so they are not drawn.

Checks: `e2e/tests/dashboard-guest.spec.ts` opens the dashboard as a guest on the real stack (direct,
reload, 30 days by keyboard), compares totals, table rows and read times with the API's own answers,
checks that a draft and the author's identity are not in the public responses, and fails the
analytics endpoints to see the fixed failure states. Ranking of the top posts has its own owner.

## Comparing own posts (PWDRZ-206)

`/profile/publications` (signed-in only, linked from the profile's posts) lists the author's posts
with the response to each, from `GET /analytics/me/posts`; one line below gives the platform's totals
of the same window from `GET /analytics/public/comparison`. The two queries fail and retry on their
own.

- The window, order and page live in the address. Orders are server orders, always descending:
  openings (the default), comments, current vote score, newest. Nothing is re-sorted in the browser.
- A row shows one number and a bar relative to the largest on the page; its details name every value
  with what it counts over (the window, now, all time).
- Unknown openings (`null`, or coverage `NONE`) read "Not collected", never 0.
- The account is part of the query key, and earlier values stay on screen while another page or
  window loads only for the same account. Their labels follow the window of the data, not the switch.
- `/forum/<slug>#insights` opens the post with its analytics shown.

## Discussion notifications: watching and muting (PWDRZ-188, reworked by PWDRZ-230)

The user controls the notifications of a discussion from the thread. The model is the backend's
(PWDRZ-229): a discussion is `NOT_WATCHING`, `WATCHING` or `MUTED` (`GET /forum/posts/{slug}/subscription`,
signed-in only). The first **comment, reply or upvote** starts watching (a downvote does not); a
**mute** (`DELETE`, 204) stays until the user turns notifications on (`PUT`, 204, also after a mute),
whatever they later comment or vote; a direct reply to someone's comment notifies them unless they muted
it. There is no way back to "not watching". The design is the Figma page "Discussion watching" (555:51253:
1280 light and dark, 390 and 320, every state, with a keyboard and API handoff). Wording: **Watch /
Watching / Muted** for discussions, Follow / Following only for authors.

- **The thread** (`features/post-subscription`, `WatchButton`, between Share and Analytics): one
  button, one Tab stop, named by its state ("Watch discussion", "Watching, press to mute", "Muted, press
  to turn notifications on"), with a line under it that says what the state means and what pressing
  does. Enter or Space moves Not watching to Watching and toggles Watching and Muted; the focus stays on
  the button. While a request runs the button keeps its label and focus (`aria-disabled`, `aria-busy`, a
  spinner that turns only for people who accept motion) and a second press sends nothing. The change is
  the server's: the PUT or DELETE answer has no body (the handoff says it "returns the new state"; it
  does not), so the new state is shown at once and read again, and what the server holds has the last
  word. A persistent live region says "Notifications are on / off for this discussion"; a failure is an
  alert in fixed words with Retry and the state untouched; a 401 says to sign in again; a discussion the
  state cannot be read for (404) shows "Notifications are not available for this discussion." and no
  control; a state that cannot be read says so with Retry. A guest sees "Watch discussion" and why it needs
  a sign-in; pressing it shows "Sign in to watch discussions" with a Sign in link; nothing is requested.
- **Automatic watching:** `useComments` (a comment or reply) and `useVotePost` (an upvote, not a downvote or a taken-back vote) read the state again
  (`invalidateDiscussionState`) and the server decides. When it moved from Not watching to Watching and
  the user had not pressed the control, the thread says "You are now watching this discussion. Press
  Watching to mute." (the design's open question, answered yes for a comment, a reply and an upvote,
  once, and only for that move). A muted discussion stays muted and says nothing.
- **Reload, account changes, sessions:** the state entry belongs to the discussion and the viewer, is never
  kept as fresh (`staleTime` and `gcTime` 0), and is not asked for a guest or before the session is
  restored. Another account reads its own; the control is one instance per discussion and account, so
  the last account's status line never survives. An answer to a PUT or DELETE for a session that ended or
  was replaced meanwhile is dropped (`useSetSubscription`) and the caller is told so (`StaleAnswerError`, or
  the request's own cancellation), not given a success: nothing is announced and no failure is worded.
- **Own list:** the profile tab is **Watching** ("Discussions you're watching", `?tab=subscriptions`): the 10
  most recent, with "View all watched discussions" to `/subscriptions` (20 at a time, "Load more"). A row
  has the title, the category, the comments and a **Mute** button (`Mute notifications for {title}`); after
  a mute the row leaves, "Muted {title}. Undo" says so (Undo turns notifications on again; one banner
  for each of the last three mutes) and the focus goes to the list. A note says what a mute does ("A muted discussion is not in the Watching list.
  Earlier notifications stay in the notification history", with a link to the notifications). The list
  has only watched discussions (the API leaves muted ones out), so a muted one is found in its thread.
  The count line and the post cards of PWDRZ-188 are gone (the design has rows and no count).
- **Explanations (with PWDRZ-218's My data):** the My data section is "Discussions you're watching" with the
  same note, "Manage watched discussions" and "You are not watching any discussions yet."; the page of all
  says how a discussion gets there. The reviewer of PWDRZ-218 should confirm the wording.
- **Notifications:** the backend creates `COMMENT_ON_POST` and `REPLY_TO_COMMENT` for the watchers and the
  parent author (never the actor, never a muted user), each with a destination (`postSlug`, `commentId`)
  that opens the discussion at the comment; the notification center already leads there.
- **Checks:** component and integration tests through the real ApiClient (`WatchButton`, the post page, the
  hooks, `SubscriptionList`, the profile, the page, My data), and on the real stack
  `e2e/tests/discussion-watching.spec.ts`: reader B and author A watch (an upvote does it, the page says
  so), mute from the list with Undo, receive a real comment and open it from the notifications, mute by
  keyboard, stay muted through a reload, a comment and a direct reply (no notification), turn it on again
  (a real reply reaches B and opens), a guest, an account change in one tab, a failing gateway with Retry,
  and 1280/390/320 px in both themes with every word at 4.5:1 or more and a visible focus ring;
  `post-subscriptions.spec.ts` covers the list (10 and 22) and the notifications. Not covered on the real
  stack: a real 401 (the API client ends the session at once); the unit tests cover the message.

## Public author profile (PWDRZ-189)

`/users/:username` is the public page of an author, open to everyone, a guest included. It reads
the public profile (`GET /users/{username}`, `usePublicAuthor`) and the author's published posts
(`GET /forum/posts?author=`). Editing stays where it was: the own profile (`/profile`, PWDRZ-60) and
the settings (PWDRZ-108). There is no Figma frame for it apart from the profile frame, so the page
is the card and the Posts section of the own profile; the reviewer confirms that.

- **Public fields only:** `ProfileHeaderCard` (`shared/ui`, shared with the own profile) reads avatar,
  name, @username, role, joined month, the two counts and the bio, and nothing else: the contract
  carries no email, and the account status is never shown. The tabs of the own profile (comments,
  saved, activity, subscriptions) are not here: there is no API for another user's comments, and
  the rest is private. The owner's published analytics summary is the card below (PWDRZ-212).
- **Posts:** `AuthorPostList` (`widgets/post-feed`, shared with the own profile) lists the published
  posts, newest first, 10 at a time with "Load more", each post once, with loading, empty, failed and
  refresh-failed states in the words of the screen. It asks for posts by the username the API
  answered, never before the profile is known.
- **A missing user and an inactive account look the same:** a 404, and a profile whose `status` is
  BANNED or DEACTIVATED, both show "This profile is not available", with no data and no posts
  requested, so the page never tells which one it is. Any other failure is a fixed message with a
  retry (never the server's text).
- **The own username** shows the same read-only view with "This is how others see your profile." and
  a link to `/profile`; it has no editor.
- **Links** (`authorHref`, one encoded path segment): the "Users" results of the search, the author
  name on the post page and on every post card. The name is a link by the username, not by the
  display name. Comment authors and the `@username` in the search's post results are not linked yet.
- **Gateway-backed check:** `e2e/tests/author-profile.spec.ts` covers a guest reaching an author from
  the search by keyboard, from a post and from a card; the public fields against the API; 12 posts in
  two pages without the draft; Back, direct URL and reload; a missing user; no posts; a failing
  gateway; the own username; another member; and narrow screens in both themes. A banned or
  deactivated account cannot be made through the API, so that case is covered by the component tests.

### The owner's published activity summary (PWDRZ-212)

Between the profile card and the posts, `ActivitySummary` shows two numbers the owner chose to publish
(`GET /analytics/public/profiles/{username}/summary`, `usePublicProfileSummary`): public posts and
visible comments of the last 7 or 30 UTC days. The design is the Figma page "Profile analytics
visibility", Screen B (desktop, mobile, compact, dark; default, 30 days, loading, zero, unavailable,
error). The owner's switch is PWDRZ-211.

- **A visitor cannot tell private from missing.** The API answers a private, a missing and an
  inactive profile with the same 404, so the page asks the PUBLIC endpoint (also on the owner's own
  page) and every 404 is one neutral message, "Activity summary is not available for this profile."
  Nothing is inferred from the owner-only endpoints. A 404 that follows a successful read (the owner
  revoked) replaces the figures: revocation shows when the page next asks (opening, a period change,
  the tab coming back, Try again).
- **No stale data.** The entry is keyed by profile, period and viewer, with `staleTime: 0` and
  `gcTime: 0`: a new session or account reads its own answer, a profile never shows another's
  figures, and nothing is kept once the card is gone. While the other period of the same profile loads,
  the figures stay on screen (so the period control does not vanish under the keyboard). The card is
  keyed by the profile on the page, so its state (a running Try again) never reaches the next author.
- **States.** Loading is a stable skeleton with one polite status. A measured zero shows 0 and 0 with
  "No public posts or comments in this period." (one zero beside a count is just a count). A failed
  read is an alert with an icon, a title and Try again, in fixed words; after a successful retry
  focus moves to the loaded period control. A failed refresh with figures on screen keeps them and says
  they may be out of date. The ordinary posts stay whatever the summary says.
- **Text representation.** Posts and Comments are a real term/value list (`dt`/`dd`), the window is
  said in words (first and last UTC day, "Today is partial, counted up to 14:30 UTC", or "The end,
  00:00 UTC, is not included" for a window that ends at midnight), the period is a radio group named
  "Period" and the period is in the address (`?period=30d`, replacing the history entry like the
  dashboard filters; the default leaves no parameter).
- **Approved deviations from the frames (reviewer to confirm):** the badge "Public" is shown only for
  an answer the API gave (the frames also show it on the unavailable, loading and error cards, which
  would say "Public" beside "not available"); one extra sentence says the counts follow what is public
  now (the ticket asks for it; the frame's note does not); on the owner's own page a private summary
  has a link to Settings > Privacy (the frames have none); the window ends "to the minute", as the
  frames do, though the API's instant is exact.
- **Checks.** Component tests through the real router and ApiClient
  (`ActivitySummary.integration.test.tsx`, `usePublicProfileSummary.test.tsx`,
  `summaryView.test.ts`) and `e2e/tests/author-public-summary.spec.ts` on the real stack: owner A,
  another user B and a guest see 404, then 200, then 404 again (before opt-in, after it, after
  revocation) with the figures and the window compared with the API's own answers; the thirty-day
  period by keyboard, in the address and after a reload; the owner's page with the Settings link; a
  session change in the same tab; a measured zero; a failing gateway and Try again; 1280/390/320 px in
  both themes.

## CSV export of the dashboard tables (PWDRZ-192)

The two tables of the public dashboard, the daily activity and the posts by category, can be
downloaded as CSV. The file is made in the browser from the response the table shows: no new
endpoint, no request, and nothing that is not displayed (no raw events, no reader or author data).
There is no Figma frame for the control (PWDRZ-220 is not in the file yet): it is an outline button
like "Data table", beside it, and the design review confirms that as an approved deviation.

- **Where:** `CsvDownloadButton` (`shared/ui`) in each card, next to its table toggle (the chart
  widget has a `tableActions` slot for it). It exists only where there is a table: while a card is
  loading, has failed, or has no days, there is no control, so no file can be made from nothing.
- **Not while the figures are unsettled:** during a refresh, and after a failed refresh (the table
  then shows the old figures), the button stays focusable with `aria-disabled` and a visible reason it
  is described by, and a press does nothing (`exportBlockedReason`). The file is built at the press,
  from what is on screen then, so it can never be older than the page. A press says "Download
  started: <file>" in a status. A change of window loads that window and exports it.
- **The activity file** has one row per UTC day of the response, in its order, with the posts the
  figures cover ("Category selection": All categories, Category: <name> or Uncategorized, PWDRZ-208),
  Posts, Comments and Openings (the page shows one at a time; the file has all three from the same
  response; a day before openings were collected says "Not measured", never 0) and a day status: the
  last day is "Partial (counted up to the read time)". **The category file** has one row per table row,
  "No category" last, with the slug and the share as a fraction (0 to 1); a share the API does not
  give stays "Not applicable", never 0. Every row repeats Period, Window start (UTC), Window end (UTC,
  exclusive) and Read at (UTC) as the response writes them, so a row stands alone and there are no
  comment lines for a parser to trip on. Dates are ISO days, which a spreadsheet reads as dates. The
  file name is `orbita-activity-7d-all-2026-11-18.csv` (the posts it covers, from the response: `all`,
  `category-<id>` or `uncategorized`, so two selections of one day never share a name) /
  `orbita-categories-30d-...csv`.
- **Format** (`shared/lib/csv.ts`): UTF-8 with a byte order mark (so a spreadsheet reads accents and
  scripts right), CRLF line ends, every text quoted with its quotes doubled, numbers as they are. A
  text that starts with `=`, `+`, `-`, `@`, tab or carriage return gets a leading apostrophe, so a
  category named `=HYPERLINK(...)` is shown as text and never run; numbers (also negative ones) are
  not touched. `downloadFile` offers the Blob through a temporary link and frees its address.
- **Filters and metrics of PWDRZ-208:** the builders take the response, so when the dashboard shows
  another filter or metric the file follows it by the same route: pass the displayed response.
- **Gateway-backed check:** `e2e/tests/dashboard-csv-export.spec.ts` downloads both files by keyboard,
  reads them back as a spreadsheet would (BOM, columns, rows, sums) and compares them with the page's
  own answers and with the rows on screen, for both windows; it checks that exporting sends no
  request, that nothing is offered while a table is loading or has failed, and the layout at 320, 390
  and 1280 px in both themes. Special characters and formula protection are proved in the unit tests
  with a real CSV reader, because the managed database has no category with such a name.

## Editing an own comment (PWDRZ-193)

A member corrects their own comment in its thread (`PATCH /forum/comments/{id}`, body `{content}`).
There is no Figma frame for it: the editor reuses the look of the comment form, and the design
review confirms that as an approved deviation.

- **Who and when:** `canEditComment`: only the author, only a visible comment, never on a locked post.
  The server also lets staff edit another's comment and refuses everyone but staff on a locked post;
  the page offers neither (a moderator edits nothing here; a locked post has no Edit, and a post that
  locks while the page is open ends in the 403 message). A guest, another member and a deleted
  comment have no Edit.
- **The editor** (`CommentEditForm`) replaces the text in place, on the original, with the focus in
  the box at the end of the text, a label for assistive technology, the 10,000-character limit, Save
  and Cancel. The other actions of that comment are hidden while it is open; a reply form of the same
  comment stays independent. **Save** is for a changed, non-blank text (compared trimmed, as the
  server strips it). While it saves, Save looks busy but keeps the keyboard focus and a second press
  sends nothing. **Cancel** drops the changes; opening again starts from the saved text. Escape does
  nothing, so typed text is never lost by accident. After Save or Cancel the focus goes back to that
  comment's Edit button.
- **Position:** the server's answer is written into the loaded thread in place (`replaceEdited`): only
  the text and the update time are taken, so the comment keeps its place, replies, votes and author, and
  the thread is not read again. Only the profile's own comments list is marked old, because it shows the
  text; an edit changes no count, so the totals, the post and the analytics are left alone.
- **Failures** (`editErrorMessage`): the typed text and the open editor stay, with the message under the
  box tied to it (`aria-invalid`, `aria-describedby`, an alert). A 400 shows what the server says about
  the text; a 403 says the comment can no longer be edited; a 404 says it is gone and the thread (and the
  own list) is read again, which then shows it deleted; a 401 says the session has ended and that the user can sign in again to save, with the text kept (the
  API client may send the user to sign in, but when it does not, a silent form would be worse); a server or
  network failure gets a fixed message, never its text, and the API client's own toast, which prints the
  server's detail, is off for this call. A 404 also says so in a toast, because the editor goes with the
  comment and its message with it.
- **No side effects:** an edit creates no comment, no notification and no opening: the only request is
  the PATCH (the e2e watches every write).
- **Gateway-backed check:** `e2e/tests/comment-edit.spec.ts` edits by keyboard (Enter on Edit, Tab to
  Save), checks the PATCH body, the in-place result, the focus, that nothing but the PATCH is sent, that
  the follower's REST notifications, the comment count and the view count do not change, and that the
  saved text and the replies are in the same place after a reload; a cancel; a failing gateway; another
  member (also refused with 403 by the API) and a deleted comment (404); a guest; and narrow screens in
  both themes. A locked post cannot be made without a moderator account, so that rule is proved in the
  component tests.

## Dashboard: category selection and openings (PWDRZ-208)

The dashboard reads the public analytics for all categories, for one category, or for the posts
without a category, and adds the intentional openings of public posts. It extends the existing
dashboard and its URL (PWDRZ-173/174/179/181/185/192); there is no second analytics screen. The
category selector and the openings metric have no Figma frame (PWDRZ-220 does not draw them): a
native select beside the window choice and a third metric in the existing switch, as an approved
deviation for the design review.

- **Selection in the address** (`parseDashboardFilters`): `period`, `metric` and `categoryId` or
  `uncategorized=true`, the names the API and the forum's publication filter use, so a reload, a
  copied link and Back from a list the figures opened show the same view. A change **replaces** the
  history entry (as the window and metric did before): Back leaves for where the reader came from
  instead of stepping through every choice. An address that makes no sense (both a category and
  uncategorized, a category that is not a positive whole number, two values) shows all categories and
  says so; a category the list of categories does not have (`resolveScope`) does too. The category of
  an address is checked against the list first: nothing is asked for it before the list has loaded, so
  the API never answers 404 for a category the page then drops; if the list itself cannot be loaded,
  the selection stays and the API decides.
- **What follows the selection:** the daily chart and its table, the key figures, the comparison table
  with its exact windows, and the dashboard's own "Community activity" summary (the same card on other
  pages stays platform-wide). Each says what it covers ("All categories", "Category: Gaming",
  "Uncategorized"), and the chart's name for assistive technology includes it. The category shares and
  the most active posts have no category filter in their contract: they stay platform-wide and say
  "Not filtered by category: this block covers all categories." whenever a category is selected.
- **Openings and their coverage:** each day has `openings`, `null` (not collected yet, "Not measured")
  or a count (a measured quiet day is `0`); the note says since when they are counted and that earlier
  days are not zero. In the comparison a window is FULL, PARTIAL or NONE: only two fully covered windows
  are compared (value, change, percentage; a real 0 baseline shows the change and no percentage, as for
  posts and comments). Anything else shows the counts that exist ("counted from <day> UTC") and says
  "Not comparable"; a window with no collection is "Not collected", never 0. `openingsComparison`
  decides, from the coverage and the server's flag together, so no change is ever shown that the contract
  does not give. Counts of openings are never links: they are not posts, and nobody is named.
- **Drilldown (PWDRZ-185):** the day links of the Posts metric carry the selected category
  (`dayPublicationsHref(date, scope)`), so the forum list matches the day and the category; their name
  says so ("Open 10 posts in Science on Nov 17, 2026, UTC"). The chart states what the figures count: the
  records that are public now, by each post's current category, so hiding or moving a post changes past
  figures.
- **Narrow screens and keyboard:** the select is a native control that follows the window choice in
  the tab order and takes the phone's own picker; the comparison has its cards for narrow screens with
  the same openings values; the complete numeric table of the chart can be opened at every width.
- **Failures and transitions:** a failed block shows its fixed message and no figure; while another
  selection loads, the figures of the previous one are not shown as if they were its own; a failure of
  the category list is the selector's own message with a retry, and keeps a selection from a link.
- **CSV (PWDRZ-192):** the activity file names the selection and has the Openings column.
- **Gateway-backed check:** `e2e/tests/dashboard-category-openings.spec.ts` makes real posts in two
  categories, comments and real openings through the API, then compares the page with the API's own
  answers for the same selection: key figures, comparison, chart table, the openings and their coverage,
  reload, the day link and Back, an unknown or invalid address, the posts without a category, the
  keyboard and 320/390/1280 px in both themes, and the downloaded file. The managed stack collects
  openings from its own start, so the windows there are PARTIAL or NONE: the "Not comparable" and "Not
  collected" states are the real ones; fully covered comparisons and a real zero baseline are proved in
  the component tests with the contract's own cases.

### The shared choice selector: label contrast (PWDRZ-208, QA-04)

`shared/ui/ChoiceSwitch` is the one segmented selector: the dashboard's period and metric choices,
the activity chart on the profile, and the period of "Compare my posts". An enabled, unselected
label uses `text-fg-muted` on the selector's `bg-raised` (6.87:1 light, 6.97:1 dark), not
`text-fg-subtle`, which measured 4.39:1 and 4.04:1 there. The keyboard focus ring uses the theme's
accent (4.70:1 light, 4.07:1 dark against the selector background); the fixed `blue-500` it replaced
measured 2.75:1 in the dark theme, below the 3:1 of WCAG 1.4.11. The selected option keeps its surface
(17.74:1 and 14.00:1 for its text). Two checks guard it: `ChoiceSwitch.contrast.test.ts` computes the
ratios from `globals.css` and from the classes the component uses (a class that is not a theme token
fails it), and `e2e/tests/choice-switch-contrast.spec.ts` measures the rendered colours in a real
browser, light and dark, at 1280 and 390px, at rest, hovered and focused, on the dashboard and on
Compare my posts. A radio group only focuses the chosen option (the arrow keys move and choose), so
the focused state is measured on it.

## Previous-period comparison (PWDRZ-181)

The public key figures, detailed comparison and dashboard's Community activity use the same
comparison query. The 7d/30d radio group reads and writes the dashboard URL. The sidebar on other
routes keeps its global 7-day summary. Personal lifetime counts, daily activity, categories and
the ranking retain their own requests and failure states.

The comparison table and its narrow-screen list show the same current and previous counts,
signed count change and percentage. A zero baseline is a measured value and has an unavailable
percentage. All four bounds and the read time come from the comparison response. The windows are
adjacent, equal in duration and half-open, and the current window ends at the read time during the
current UTC day. Counts reflect records currently eligible for public analytics. The labels use
`exactUtcMoment` to preserve the API's sub-minute precision when it matters.

Initial failure can be retried from either public comparison panel. Background refresh keeps
the same window's last values, with an updating message or a stale read time and retry. The scope
of PWDRZ-208 includes selecting categories and openings and verifying them through the dashboard.
The [desktop display](https://www.figma.com/design/J2k3T1a2db6v51UckdUyEU?node-id=493-15722),
[request states](https://www.figma.com/design/J2k3T1a2db6v51UckdUyEU?node-id=493-20620) and
[390 px display](https://www.figma.com/design/J2k3T1a2db6v51UckdUyEU?node-id=493-23370) define the
comparison. Dark mode combines that layout with the existing
[dark dashboard palette](https://www.figma.com/design/J2k3T1a2db6v51UckdUyEU?node-id=25-1194).

## References

The concrete tree is a project choice following
[FSD layer responsibilities/import direction](https://feature-sliced.design/docs/reference/layers),
[FSD public API boundaries](https://feature-sliced.design/docs/reference/public-api),
and the installed version's
[React Router data routing](https://reactrouter.com/7.18.5/start/data/routing) and
[lazy route properties](https://reactrouter.com/7.18.5/start/data/route-object#lazy).
