# Orbita user guide

For anyone running Orbita locally for the first time. Maintained by Ruslan 82179.

## Start Orbita locally

From the repository root, follow [Getting Started](../README.md#getting-started)
to check the prerequisites, set up the `.env` files and run `npm run bootstrap`.
Start Orbita with `npm run dev`. The app is ready when both of these addresses
respond with HTTP 200:

- [Gateway health](http://localhost:3000/health)
- [Forum categories through the browser's API path](http://localhost:3001/api/forum/categories)

Then open [Orbita](http://localhost:3001). You can browse the forum and the public
analytics dashboard as a guest. Create an account and sign in to publish, take
part in discussions or manage what your profile shares. Use `localhost`
consistently so your session works across requests.

If the page loads before the API is ready, wait for the categories check. If it
keeps failing, see [Troubleshooting](../README.md#troubleshooting) for unavailable
services and expired sessions, and [Running Locally](../README.md#running-locally)
for the Compose log command and the full-Compose alternative. Any volume reset
described there deletes the local database. Use it only for disposable data.

## Read the analytics dashboard

The public dashboard shows activity for **7 or 30 days** on a UTC calendar. Today
is included up to the displayed read time, so its counts can still grow. The
comparison uses the immediately preceding window of the same duration. If the
previous count is zero, you can still read the difference in counts. A percentage
change is unavailable because there is no nonzero baseline.

Opening counts begin when Orbita started recording intentional openings. For
example, `0` on a measured day means Orbita recorded no openings that day.
**Not collected** on a day before collection began means no measurement exists.
If collection started partway through the selected period, its opening total
covers only the measured part. Comparing openings requires coverage of both
windows. Use the activity table to read exact values and coverage without
interpreting the chart.

The category selector filters the daily activity, its headline counts and the
comparison. **Posts by category** and **Most active posts** still cover all
categories. The most-active ranking uses the preceding 168 or 720 hours. The
daily chart uses UTC calendar days. Public figures use the visibility and
category of each post when the data is read, so taking a post out of public view
or moving it can change an earlier period's figures.

## Control what others can see

### A publication

Use **Withdraw post** from your post or your own publication list and confirm the
change. Guests and other members lose access through the old public link, and the
post and its activity drop out of public statistics, including earlier periods.
You retain access to your withdrawn post and its discussion. **Restore
publication** returns the same post, discussion and recorded activity to public
view where restoration is available. Moderation-locked posts have separate rules.

`TODO(PWDRZ-139)` — The controls are present at `0189b84`. Confirm both locations,
the old link and the public figures before and after each change in the submitted
build. [PWDRZ-215](https://project-wdrz.atlassian.net/browse/PWDRZ-215)

### Your profile analytics summary

In **Settings → Privacy**, under **Public analytics summary**, enable **Make my
analytics summary public** and save. This setting is off by default. When it is
on, anyone, including a signed-out visitor, can see counts of your currently
public posts and visible comments on public posts for the selected 7 or 30 UTC
days. Your detailed activity, drafts, votes and reader identities stay outside
the public summary.

Turn the setting off and save to remove the summary from new public requests.
Visitors retain normal access to your public posts, and anyone who copied the
summary can keep their copy. Open **My data and privacy** to see the account data
and controls available to you.

## Watch discussions and follow authors

When signed in, choose **Watch discussion** on a thread to receive notifications
about new comments and replies. Posting a comment or reply, or placing a new
upvote, also starts watching. You receive notifications for eligible activity
from other participants. Downvoting leaves your watch state as it is.

Choose **Watching** to mute a thread. Your mute survives reloads and later
interactions. Choose **Muted** on the thread to turn notifications back on. Your
profile's **Watching** tab lists active watches. **View all watched discussions**
opens the full list, where you can also mute a thread. Muted threads leave the
list. Notifications you already received stay in your history.

`TODO(PWDRZ-139)` — The watch states and list are present at `0189b84`. Confirm
that automatic watching, mute and re-enable, notification links and the list
agree in the submitted build. [PWDRZ-229](https://project-wdrz.atlassian.net/browse/PWDRZ-229),
[PWDRZ-230](https://project-wdrz.atlassian.net/browse/PWDRZ-230)

Following individual authors is currently unavailable. The planned feature lets
a signed-in member follow or unfollow an author from the author's public profile
and open followed authors from a list of people. Activity in a discussion only
affects watching that discussion.

`TODO(PWDRZ-139)` — Confirm availability, the final controls and list location
in the submitted build. [PWDRZ-227](https://project-wdrz.atlassian.net/browse/PWDRZ-227),
[PWDRZ-228](https://project-wdrz.atlassian.net/browse/PWDRZ-228)

## Download public analytics as CSV

Use **Download CSV** at the table you want. The daily activity file has one row
per UTC day in the loaded period and carries the current category selection.
Each row includes posts, comments and openings, while the chart displays one
metric at a time. The file labels unmeasured openings **Not measured** and marks
the current day as partial. The **Posts by category** file has one row per
displayed category for the loaded period, with post counts and the available
shares. Both files include the UTC window and time the data was read.

A download needs a successfully loaded table. It is unavailable while the
figures load or refresh, or after a failed refresh. Retry to get current values.
Both files contain public totals. Individual opening events, reader identities
and a full copy of your personal data are unavailable through CSV.

## Account deletion and cancellation

Account deletion is currently unavailable. The **Delete account** control in
**Settings → Account → Danger zone** is disabled.

**Planned for Sprint 10.** After you confirm a deletion request with your
credentials, Orbita will end your active sessions and hide your profile, public
analytics summary and authored content. Other participants’ permitted replies
will remain reachable while the request is pending. You will have 14 days from
confirmation to cancel using a dedicated action that verifies your credentials
while you are signed out. Signing in normally does not cancel the request. Before
the deadline, cancellation will restore the previous visibility of your profile
and content.
After the deadline, cancellation will be unavailable even if processing is still
pending. Permanent erasure will run on the next successful scheduled cycle.
Where a formerly public thread is retained, a neutral record will keep permitted
replies by other people accessible. It will omit your cleared content and
attribution.

`TODO(PWDRZ-139)` — Confirm availability, the deadline and cancellation steps,
and the retained-reply behaviour in the submitted build. The support route and
manual procedure require separate verification.
[Request and cancellation (PWDRZ-222)](https://project-wdrz.atlassian.net/browse/PWDRZ-222),
[retained replies (PWDRZ-223)](https://project-wdrz.atlassian.net/browse/PWDRZ-223),
[scheduled erasure (PWDRZ-224)](https://project-wdrz.atlassian.net/browse/PWDRZ-224),
[interface (PWDRZ-225)](https://project-wdrz.atlassian.net/browse/PWDRZ-225),
[support handling (PWDRZ-226)](https://project-wdrz.atlassian.net/browse/PWDRZ-226)
