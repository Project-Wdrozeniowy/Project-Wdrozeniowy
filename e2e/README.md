# Browser and cross-service tests (PWDRZ-117)

This package verifies the real browser → gateway → backend → PostgreSQL path.
It complements Vitest/RTL, Jest/Supertest and Java integration tests. It neither
replaces them nor contributes an E2E line-coverage percentage.

## Prerequisites and commands

- Node.js 24, npm and a running Docker Engine with Compose.
- Network access for npm, browser downloads and initial Docker builds.
- Free loopback ports 3100 (browser/gateway) and 8180 (backend).
- No host Java/Maven installation or developer `.env` files are needed.

Install dependencies from the repository root with `npm ci` (the single workspace
lockfile). Root `npm run test:e2e` delegates to this managed launcher through Nx.
For a selective CI install, include both `orbita-e2e` and `frontend` with
`--include-workspace-root`: Nx checks frontend binding drift before launching the
stack, so the outer checkout also needs Orval. The Docker builder installation does not provide dependencies to that outer prerequisite.
After installation, direct commands from `e2e/` remain available:

```bash
npm run browsers:install
npm run typecheck
npm run format:check
npm run test:infra
npm test
```

Linux CI installs browser system packages with
`npx playwright install --with-deps chromium` instead of `browsers:install`.
The workspace pins Playwright 1.64.1; its installed Chromium is used, not an
arbitrary system Chrome. Windows verification uses Node 24.15.0 / bundled npm
11.12.1; a globally overriding npm 12 previously caused unrelated install-policy
errors in this workspace. If needed, invoke the bundled npm CLI with Node rather
than changing global configuration.

`npm test` owns the complete lifecycle. It creates a source snapshot without local secrets, dependencies or build output, then builds the backend and combined gateway/SPA image with the root lockfile. It waits for real HTTP readiness and runs Chromium against Express. No separate frontend process or host `dist` is reused.

PWDRZ-126 makes snapshot installation workspace-aware: committed root manifests,
the shared lockfile and Docker ignore rules are copied alongside service source.
Gateway uses repository Docker context. CLI paths resolve from their owning
workspace rather than assuming a local `node_modules`. Local secret files,
npm credentials and dependency trees remain excluded. See the
[monorepo runbook](../docs/guides/monorepo.md) for dependency/cache ownership.

The initial suite is Chromium desktop, one worker and **zero retries**.
Browser contexts and users are independent between tests. Wait for observable
state/HTTP responses, not fixed sleeps. `test.only` is forbidden. Failure traces,
screenshots, HTML report and service logs are saved under `artifacts/<run-id>/`.

## Environment and isolation

The launcher supplies test-only values; the root/frontend/gateway `.env` files
are not copied into snapshots or loaded by Compose.

| Setting                  | Value / behavior                                                                                                                             |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser / gateway origin | `http://127.0.0.1:3100` (Express serves the built SPA)                                                                                       |
| API prefix               | Same browser origin, `/api`                                                                                                                  |
| Backend readiness        | `http://127.0.0.1:8180/api/forum/categories`                                                                                                 |
| Database                 | Fresh `orbita_e2e` database in a unique Compose project, tmpfs storage, no host DB port                                                      |
| DB password              | Generated per run for the disposable database; no JWT secret is required                                                                     |
| CORS                     | Exact frontend origin                                                                                                                        |
| Cookies                  | `COOKIE_SECURE=false` on this HTTP-only local stack; HttpOnly/SameSite/path behavior stays real                                              |
| Migrations               | Flyway applies the full migration history, including V8/V9 for sessions, with Hibernate validation                                           |
| Rate limiting            | Test-only max 10000 avoids fixture/readiness exhaustion (one address runs the whole suite); rate limiting itself is tested in gateway suites |

To resolve a port conflict, set `E2E_GATEWAY_PORT` and/or
`E2E_BACKEND_PORT` before `npm test`. Only distinct numeric ports are accepted;
hostnames, credentials and production URLs cannot be selected through these
options. The browser and gateway share the gateway port; `E2E_FRONTEND_PORT` is rejected as obsolete.
Do not mix `localhost` and `127.0.0.1` in this stack.

Each test uses a random `e2e_<hex>` username, `<username>@example.test` email and
synthetic `E2ePassword123!` password. API fixtures create accounts using the real
gateway registration endpoint; browser login remains a UI action. The browser
registration test creates its own account through UI. Tests use Flyway's existing categories. The SPA admin test promotes only its synthetic account directly in the uniquely named disposable database, with explicit project/username checks; it adds no application endpoint. The fixture request context does not share browser session cookies.

Teardown runs in `finally` on normal success/failure and handled termination:
capture Compose logs, remove only the unique project's
containers/networks/local image tags and delete its checked runtime directory.
The tmpfs database is destroyed; no user-delete API or persistent developer data
is needed. Docker volumes from the normal stack are not touched. Ctrl+C requests
cleanup. A machine crash/SIGKILL cannot guarantee teardown; use `artifacts/<run-id>/run.json`
to identify only the `orbita-e2e-<run-id>` resources, and do not run global Docker
prune/down commands. A conflicting leftover service makes the next run fail
rather than reuse an unverified stack. GitHub hosted runners are ephemeral.

Managed runs now record their launcher PID and hostname. Before starting another stack, the
launcher recovers abandoned runs from this checkout whose launcher no longer exists, verifying
the run record and Compose project/config/runtime labels together. Active launchers, foreign
checkouts/hosts and legacy records without ownership evidence are left untouched. PID reuse
can defer cleanup rather than cause deletion of an active run. No test database is reused.
After a force kill, run `npm run test:cleanup` at the repository root (or `npm run cleanup` in
`e2e/`) to recover without launching any tests. Recovery removes only the verified containers,
their anonymous volumes, empty project networks and exact runtime child; it preserves test
results/logs and records `cleanup-recovery.json`. It also removes the exact backend/gateway image
tags labelled with that verified project, after confirming that no container references them.
Images are removed without force or parent pruning; shared base images, other tags and named
data volumes remain intact. An image deletion failure retains the runtime for another recovery.
Failed normal teardown retains the runtime inputs for recovery. An operating-system crash can
still leave resources until this command or the next managed run executes; no immediate cleanup
after SIGKILL is promised. Inspect legacy runs manually using their exact `run.json` project.

Direct `npx playwright test` is intentionally rejected without the managed-run
environment. `storageState` from another authenticated session is not reused.
No token is placed in localStorage/sessionStorage or read from `document.cookie`.
Artifacts contain synthetic account/network data; keep access restricted and
never use real account credentials. CI artifact retention is seven days.

## Scenario boundaries

PWDRZ-219 replaces the old shared storage decision. `consent.spec.ts` starts with fresh
contexts and covers all four theme/history combinations, selective withdrawal, saved refusal,
legacy/invalid/expired records, blocked-save retry, real cross-tab synchronization and native
dialog keyboard/Close/Escape focus behaviour on main/login/register. Responsive light/dark
screenshots at 1440/768/390/320px are attached to the report. The static reference approved for
this task is `docs/design/storage-preferences-prototype.html`; screenshots are review evidence,
not a self-generated visual baseline or a screen-reader conformance audit.
Other browser specs use the shared returning-visitor fixture: a version-2 refusal is seeded
only when no answer exists, without refreshing its decision date on reload.

PWDRZ-185 adds `analytics-drilldown.spec.ts`: real dashboard-to-feed day/category/uncategorized
links, exact UTC edges, pagination, copied URL/reload/Back and scroll, current visibility changes,
zero/invalid/error recovery, keyboard, both themes and 320/390px. Historical and unlisted-category
fixtures are restricted to the launcher's disposable migrated database and cleaned in `finally`.
Browser reads do not create post-opening events. No success API response is fabricated.

1. Browser registration → HTTP 201/profile 200 → authenticated UI.
2. Browser login → reload with actual server-session bootstrap → logout 204 → reload remains guest.
3. Wrong password or unknown username returns 401 and keeps the guest form visible.
   Correcting the password signs in both tabs after one more submission. An occupied
   username returns 409 and preserves the registration input. These rejections show
   the form error without the session recovery banner.
4. Browser post creation → protected gateway POST 201 → persisted post visible
   in the feed after reload; an additional real API read confirms stored content.
   PWDRZ-130 also checks cast 201, switch 200, personal vote after reload and
   retract 204, then confirms the persisted score through a real read.
5. **HTTP integration**, not browser E2E: anonymous protected write → 401 and no
   persisted post in a subsequent real read.
6. Profile PATCH saves account fields and preserves them after reload.
7. Password change succeeds and requires a new sign-in.
8. Header search and the results page use the real documented search endpoint.
9. **HTTP integration**: real public and personalized recommendation reads, including invalid-limit validation and excluding the caller's own posts (PWDRZ-146).

Registration checks that `displayName` goes out in the request and is stored; PWDRZ-154
marks the interests as unavailable until the backend has a contract: they are shown as such
and never sent. Post details remain a placeholder,
so the forum scenario does not fake a completed detail screen. Comments
(PWDRZ-142/67), notifications/STOMP (PWDRZ-104), full session expiry/concurrency matrices,
cross-browser expansion and performance are not part of this initial gate.
Logout rejects subsequent HTTP reuse of the revoked session. See [PWDRZ-99 evidence](../docs/agent-task-backlog/pwdrz-99-execution.md) for lifecycle acceptance results.

## Controlled failure and CI

```bash
npm run test:probe
```

This starts another fresh stack and selects only `failure.probe.ts`. It first
finds the real login heading, then deliberately expects a nonexistent heading.
**Expected result: exit 1**, a failed browser assertion, trace/screenshot, followed
by teardown. It is not a `test.fail`, ignored test, missing-server failure or
allowed-failure CI step. The normal run does not select this probe.

The separate E2E workflow runs on all PRs and pushes to main/develop. Selective
execution remains PWDRZ-137. Manual workflow input `failure_probe=true` runs the
same negative probe; default is the real positive suite. Dispatch was verified
on the published PWDRZ-117 branch using its registered workflow ID. If GitHub
does not yet expose a newly added workflow, do not count an unavailable dispatch
as executed; the local probe runs the identical failing command.
The stable check name
is **`E2E (Chromium)`**. A failure is not suppressed; artifacts upload with
`always()`. Required-check configuration and actual fail/pass evidence are
recorded in [the execution record](../docs/agent-task-backlog/pwdrz-117-execution.md).
The verified required check uses strict mode on develop/main/staging and the
GitHub Actions source. Existing organization-admin bypass on develop/main is
preserved. A declared workflow alone is not proof of a passing or enforced gate.
No screenshot/trace or `artifacts/` output belongs in Git.

## PWDRZ-160 migration acceptance

The launcher builds the SPA into the gateway image from a secret-free source snapshot. Production requires no Next/Vite process or host `dist`. `spa.spec.ts` adds direct route/reload, query pagination/history, guest/user/admin guards, cookie attributes, asset MIME/cache/fallback boundaries, browser/CSP errors and desktop/mobile screenshots. All original browser and HTTP assertions remain. See the [spike evidence](../docs/spikes/pwdrz-160-vite-spa/results.md) for actual results; definitions alone are not proof of a passing gate.

## PWDRZ-176 forum-to-analytics journey

`forum-analytics-journey.spec.ts` assembles the original Sprint 8 path on two synthetic
accounts: browser publication, reader feed entry/vote/comment, author summaries and
7/30-day opening tables, then guest public activity and ranking navigation. Read-only
PostgreSQL evidence checks the saved post, vote, comment and opening-day counts;
statistics reads add no openings. Public daily changes use a before/after baseline,
so the test does not assume an otherwise empty suite database. A draft is only a
private control fixture. No opening, publication, vote or accepted comment is injected
through a setup API. Account switching and direct author-API denial are included.
The Sprint 9 continuation is excluded by the user's approved scope decision; this
does not accept that expanded Jira scope. Results and limitations are recorded in
[`pwdrz-176-execution.md`](../docs/agent-task-backlog/pwdrz-176-execution.md).

## PWDRZ-104 notification acceptance

`realtime-notifications.spec.ts` drives an already-open center over WebSocket, XHR streaming and
XHR polling, using actual persisted replies. `notification-lifecycle.spec.ts` covers recipient
isolation, rejected destinations/CSRF/origins, reconnect recovery, account switching and established
session revocation. Transport fault injection supplies no mocked successful response.

For local diagnosis, set `E2E_TEST_GREP=realtime:` before the normal managed `npm test`.
Startup, synthetic data and teardown remain launcher-owned. Unset it for the complete local/CI gate;
a filtered run never substitutes for the full gate. See [transport policy](../docs/guides/realtime-notifications.md).
