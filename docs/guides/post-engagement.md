# Post engagement and publication privacy

PWDRZ-194 establishes backend publication privacy; PWDRZ-167 exposes the summaries
below. Paths are relative to `/api`. Spring owns session and resource authorization.

| GET                            | Access                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `/analytics/public/posts/{id}` | Public; only PUBLISHED/LOCKED posts. DRAFT/DELETED/missing returns 404, even to the author             |
| `/analytics/me/posts/{id}`     | The author only, including their draft. Guest: 401; another member or staff: 404; deleted/missing: 404 |
| `/analytics/posts/{id}`        | Existing staff analytics; ADMIN/MODERATOR permissions and fields are unchanged                         |

The public response contains exactly `postId`, `viewCount`, `commentCount`,
`voteScore`, `collectedFrom`. The owner response adds `upvoteCount` and
`downvoteCount`. Neither response contains visitor identities, reading histories,
demographics, unique reach or subscription totals.

`viewCount` is the stored intentional-opening total. V10 retired older GET-based
events and reset these totals. `collectedFrom` is the existing V11 collection
metadata, not a reconstructed publication-lifetime history or an exact inferred
V10 deployment timestamp. Reading these summaries, including HEAD, adds no openings.

`commentCount` includes all reachable VISIBLE comments through depth 5. HIDDEN
branches are excluded, DELETED placeholders are not counted, but visible replies
under deleted placeholders remain counted. This is more precise than the legacy
stored count on feed cards and the staff count of all VISIBLE rows. A presentation
must label and consume the intended metric, not silently treat them as equivalent.

`voteScore` is the stored signed score; UP/DOWN counts are votes on this post,
not votes on its comments. All counters are read from the same database statement
snapshot as the resource visibility check.

## Comparing own posts (PWDRZ-205)

GET `/analytics/me/posts` lists the caller's published, locked and draft posts with the response
to each. Guests get 401. The list is always the caller's, staff included. Parameters: `period=7d|30d`,
`sort=createdAt|openings|comments|voteScore`, `direction=desc|asc`, `page`, `size` (1 to 50).
Posts with the same sort value are ordered by the newer one, then by the higher id.

- `openingsInWindow`, `commentsInWindow`: made in the UTC window of the public activity, also on older posts.
- `currentVoteScore`, `currentUpvotes`, `currentDownvotes`: votes as they are now. Past votes are not kept.
- `totalOpenings`, `totalComments`: all-time, equal to `viewCount` and `commentCount` of `/analytics/me/posts/{id}`.
- `openingsCoverage` is `FULL`, `PARTIAL` or `NONE`. With `NONE`, `openingsInWindow` is null, not 0.

For the platform beside it use `/analytics/public/activity` and `/analytics/public/comparison` with
the same `period`.

## Unpublishing and republication

The existing author PATCH changes PUBLISHED to DRAFT or DRAFT to PUBLISHED. It
preserves the slug, body, discussion, votes and opening history. A non-staff author
cannot use this operation to bypass LOCKED. Concurrent post writes lock and refresh
the row before validating access and editing, preserving newly committed counters
and moderation state. Existing staff privileges and deletion rules remain intact.

While a post is non-public its public summary is 404 and its contribution is
excluded from current public post/activity figures, even for historical windows.
Republication restores that public contribution. The owner's undeleted history
remains private. Deletion closes the owner summary as well; existing protected
staff analytics retain their current policy. Category visibility is unrelated.

Public user-profile counters count public posts and reachable visible comments
on public posts. Private own-profile totals retain their existing semantics.
This task does not introduce a new retention or tracking scheme.

## Frontend handoff

Use generated operations and schemas; the backend never returns the staff DTO as
a public response. Public and owner queries are distinct. Owner query compositions
must be account-scoped and follow existing logout/account replacement clearing.
After a publication transition, discard obsolete public results and refetch affected
views. Statistics refetch is not a navigation opening. These frontend controls,
cache changes and page integration belong to their FE tasks and are not implemented
by the backend delivery.

Server denial governs future reads; it cannot retract copies already received by
another person. No live remote-tab invalidation or new realtime infrastructure is
provided. See [sessions](sessions.md), [API bindings](api-bindings.md) and the
[execution record](../agent-task-backlog/pwdrz-167-execution.md) for access and evidence.

## Post-page insights (PWDRZ-169)

The post action row has an **Analytics** toggle on its right. The card starts
hidden and makes no analytics request before activation. It opens inline between
the article and discussion; activating the same button closes it. The discussion
is not remounted or height-limited. Unavailable analytics keep a grey, inactive
button with an accessible explanation on hover, keyboard focus and touch. Local
eligibility is presentation only; the server authorizes every read. A transport
failure is recoverable through Retry, not a reason to declare analytics absent.

Guests and other
members read the public summary. Expand (Details on mobile) reveals accumulated openings and their
UTC collection date without making another request. The current author reads the
owner summary instead, including UP/DOWN counts and their own draft. A staff role
does not grant access to another author's summary. No card is requested for deleted
posts or a non-owner viewing a non-public post through staff article permissions.

The design labels the aggregate **Comments**, including replies. The
discussion heading separately counts root threads, and article/feed counts keep
their existing semantics. A score of zero is not evidence that nobody voted.
Opening totals start at the returned collectedFrom; they are not unique readers.

Author query keys include the current account ID. The card's post/account key
also resets local presentation and detaches old observers. Session generations,
request cancellation and the existing provider clearing prevent late answers
from reappearing after logout or account replacement. A check of the same session
retains the card. An author 401 follows the shared session handler; 403 does not
sign out the account. A summary 404 also revalidates the article.

There is no separate Refresh insights control. Closing/reopening reads the permitted
summary again under its existing stale-time policy. Retry reads the summary,
article and owner series and succeeds only if the required reads succeed. It preserves the discussion
and its unsent draft, prevents duplicate activation, and does not report success
if either read fails. These GETs are independent snapshots, not an atomic combined
response. Accepted post votes and comment creation/reply/deletion cancel old
summary reads and invalidate only that post's public/account-scoped summary keys.
Inactive copies are marked stale; refetch failure does not undo an accepted write.

Initial loading uses a named skeleton. Errors replace the figures with a fixed
message and recovery control; raw server detail/transport messages are not shown.
Retry remains mounted while running and on another failure. A successful keyboard
retry returns focus to the card's Expand/Collapse (Details on mobile), provided the
reader has not moved outside the card. Refresh/loading statuses are announced.

### Author daily openings (PWDRZ-171)

The author's card starts compact, with seven measured UTC days represented by a
mini-chart and subtotal. Its own Expand/Collapse is independent of the outer Analytics
toggle. Expanded **Daily openings** use `GET /analytics/me/posts/{id}/openings`: one
bar per UTC day with a data table of the same days (the shared `widgets/activity-chart`), and a
7 or 30 day choice. Only the author's card reads it; the public summary and other accounts never
request it, and its query key carries the account, so nothing is reused across accounts (the whole
cache is also cleared when the session changes).

- A day before collection began has `measured: false` and no value: it is shown as **Not measured**
  with the note "Openings were not collected before … UTC. Those days are not zero." A measured
  day without openings is a real `0`.
- The last day is the current UTC day and still counts up: the bar is outlined and the table says
  "(today, partial)".
- Initial loading uses the designed skeleton. Summary or series failure replaces
  the figures with the designed error card and Retry; old numbers are not shown
  as a successful result. Changing the period keeps its control mounted and focused
  while loading the next graph, without showing old days under the new period.
- Collapsing a 30-day expanded graph shows the last seven days and their measured
  subtotal in compact; expanding again retains the selected 30-day period.
- Closing the outer toggle unmounts analytics observers, not the article/comments.
  Reopening starts compact. Another post/account resets outer visibility immediately;
  a reconciliation of the same account preserves it. No polling was added.

The public summary does not display nonfunctional controls. Opening delivery
belongs to the post page (PWDRZ-166, see the frontend guide): no summary read,
disclosure or refresh records an opening. See the [approved implementation plan](../agent-task-backlog/pwdrz-169-implementation-plan.md)
and [PWDRZ-169 execution evidence](../agent-task-backlog/pwdrz-169-execution.md).
