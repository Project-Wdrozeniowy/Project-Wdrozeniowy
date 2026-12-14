# Data-processing overview and own-data sources

`GET /api/privacy/data-processing` returns the same versioned metadata to guests and signed-in accounts.
It uses the relative `/api` path, has no account inputs, and sends `Cache-Control: no-store`.
Use the generated `getDataProcessingOverview` operation. Treat `schemaVersion: 1` as the response
contract version. `categories[].id` is a stable identifier. `purpose`, `fields`, `audiences`,
`retentionStages`, `ownerControls` and `unavailable` describe each category as text.

For example, with a threshold configured to `36h` and scheduled cleanup disabled, the response
includes `openingDetails: { "detailRetention": "PT36H", "scheduledCleanupEnabled": false }`.
The threshold determines which rows are eligible when cleanup runs. It is not a deletion deadline.
After cleanup, opening rows still carry the type, post reference, timestamps, row ID and any opening
ID, which preserves counts and deduplication. `ip_address` and `metadata` may exist on legacy rows
and are unset in new openings. Clearing the identifying fields does not establish anonymity.

`tagProviderConfigured` describes configuration. An authenticated tag-suggestion request can
send the title, an excerpt of the content and candidate tags to that provider when candidates
exist. This flag does not indicate provider availability or specify how long the provider keeps data.

## My data and privacy handoff

Paths below are relative to `/api`. The frontend combines the overview with these existing sources.
For private reads, use the app's account-aware query lifecycle and discard previous account values
on sign-out or identity change. Render unavailable and failed reads distinctly from zero or an empty list.

| Data or control                 | Source                                                            | Access and display semantics                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Account and profile             | `GET /users/me`                                                   | Use `username`, `displayName`, `avatarUrl`, `bio`, `createdAt` and `email`. `GET /users/{username}` describes visible profile fields. Email is owner-only. Keep profile and account editing in `/settings/profile` and `/settings/account`.                                                                                                                                     |
| Published and locked posts      | `GET /forum/posts?author={username}`                              | Reuse the profile's published-posts view and link to `/forum/{slug}`. The author filter uses existing public visibility rules. `status=DRAFT` with the caller's username lists their drafts. Administrators have their existing access.                                                                                                                                         |
| Contribution and voting summary | `GET /analytics/me`                                               | `totalPosts`, `totalComments`, `totalVotesCast`, `totalUpvotesReceived`, `totalDownvotesReceived` and `lastActivityAt` describe the current owner. Public profile counters and the opt-in summary use their own visibility and period rules. Individual voting history is unavailable through this summary.                                                                     |
| Daily posts and comments        | `GET /analytics/me/activity?period=7d` or `period=30d`            | Owner only, whatever the public analytics choice. Counts the contributions that count now, by creation day in UTC, with the rules of `GET /analytics/me`. Use `collectedFrom` and `days[].measured` with `days[].posts` and `days[].comments`. Distinguish an unmeasured day from a measured zero. `postsInWindow` and `commentsInWindow` are window sums, not all-time totals. |
| My comments                     | `GET /users/me/comments?page=0&size=20`                           | Owner only. The visible comments behind `totalComments`, newest first. Use `content`, `createdAt`, `updatedAt` and `destination`. Open `/forum/{postSlug}` at `commentId` only when `destination.available` is true. Otherwise `unavailableReason` is `POST_UNAVAILABLE` or `THREAD_UNAVAILABLE` and nothing of the post is returned.                                           |
| Response to my posts            | `GET /analytics/me/posts?period=7d` or `period=30d`               | Author only, drafts included. `openingsInWindow` and `commentsInWindow` belong to the window, `current…` fields are the votes as they are now and `total…` fields are all-time. Use `openingsCoverage` and `openingsCollectedFrom`. `openingsInWindow: null` means not collected, not zero. Link to `/forum/{slug}`.                                                            |
| Openings of one of my posts     | `GET /analytics/me/posts/{id}/openings?period=7d` or `period=30d` | Author only. Use `collectedFrom`, `windowStart`, `windowEnd`, `totalOpenings` and `days[].measured` with `days[].openings`. Distinguish an unmeasured day from a measured zero. The staff unique signed-in reader count has its own `uniqueViewCountSince` boundary.                                                                                                            |
| Post subscriptions              | `GET /users/me/subscriptions`                                     | Paged posts the caller subscribes to and can still read. Link to `/forum/{slug}`. The existing follow/unfollow control uses `PUT/DELETE /forum/posts/{slug}/subscription`.                                                                                                                                                                                                      |
| Public analytics choice         | `GET/PUT /users/me/analytics-visibility`                          | Owner-only `enabled` preference, private by default. `PUT` uses SESSION/CSRF. When enabled, `GET /analytics/public/profiles/{username}/summary` returns counts of eligible public posts and comments for 7 or 30 UTC days. [PWDRZ-211](https://project-wdrz.atlassian.net/browse/PWDRZ-211) owns the editor.                                                                    |
| Browser storage choices         | Existing storage consent state and **Storage settings**           | The current browser/origin owns separate theme and recent-search choices. The [browser storage inventory](frontend/README.md#inventory-and-retention) records durations, expiry and navigation keys, including `orbita.dashboard.positions`. These choices govern browser persistence.                                                                                          |

The scope is the supported data and controls for the closed synthetic demo. Full personal-data
export, raw events and account deletion are tracked separately from this overview. Before formal
privacy wording is issued, the project owner must provide the controller's identity, the approved
wording for legal bases and the contact for privacy inquiries.
