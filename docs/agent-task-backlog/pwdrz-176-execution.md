# PWDRZ-176 — forum-to-analytics journey

## Agreed scope and tracking

- Status: in_progress.
- Owner: Codex, working with Ruslan 82179.
- Updated: 2026-11-28.
- Jira: [PWDRZ-176](https://project-wdrz.atlassian.net/browse/PWDRZ-176).
- The user approved the final plan and explicitly excluded the Sprint 9 continuation.
  This record accepts only the original Sprint 8 publication/reader/author/guest path;
  it does not accept the complete expanded Jira description or change Jira status.
- No PWDRZ-176 entry exists in the executable backlog export; this file records execution.

## Context map

| File                                        | Responsibility                                                                                                      |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `e2e/tests/forum-analytics-journey.spec.ts` | Browser publication, feed entry, vote/comment, author daily openings, guest dashboard and account/access boundaries |
| `e2e/support/fixtures.ts`                   | Reused synthetic account, UI sign-in/sign-out and CSRF helpers; unchanged                                           |
| `e2e/tests/post-insights.spec.ts`           | Reference for managed PostgreSQL read-only evidence                                                                 |
| `e2e/tests/post-opening-recording.spec.ts`  | Existing opening lifecycle/retry/failure matrix; unchanged                                                          |
| `e2e/tests/post-insights-trend.spec.ts`     | Existing daily-series and accessibility cases; unchanged                                                            |
| `e2e/tests/dashboard-guest.spec.ts`         | Reference for public table and window assertions                                                                    |
| `e2e/scripts/run.mjs`, `compose.yml`        | Reused real-stack lifecycle and migrated PostgreSQL                                                                 |

No production API, generated DTO, database migration, UI or CI gate change is planned.
Wire types are imported from generated models, not redeclared in the new test.

## Source and local changes

Integration base: `04751cc87328f75b1456b06dff4adcf59fd060b8`.
Branch: `PWDRZ-176-forum-analytics-journey`, tracking its same-named origin branch.
An existing local branch was an ancestor of develop with no unique commits; it was
advanced by fast-forward, without force-pushing or rewriting commits.

Pre-existing uncommitted cleanup changes remain user-owned: `e2e/README.md`,
`e2e/package.json`, `e2e/scripts/run.mjs`, root `package.json`, and new
`e2e/scripts/cleanup.mjs` / `cleanup.test.mjs`. Their initial patch and SHA-256
hashes are saved in ignored `e2e/artifacts/pwdrz-176/`. Tests exercise that working
tree, including the cleanup changes. They must not be described as clean-commit-only
verification or be included in PWDRZ-176 commits.

## Verification in progress

- Node 24.15.0, bundled npm 11.12.1 (explicit CLI path; global npm is not changed).
- E2E typecheck and formatting passed.
- Infrastructure: 20/20 tests passed, including the pre-existing cleanup tests.
- API drift: all 102 generated files matched the committed contract.
- Initial managed attempt `1795883105830-05c3443a` stopped before stack startup:
  Docker Engine was not running. `result.json` records exit 1. No browser assertion ran.
  Docker Desktop was then started through its CLI for the approved managed checks.
- Full-suite, repeatability, visual checks and final cleanup results remain pending.

## Acceptance approach

The test uses two synthetic accounts and a fresh anonymous API context. Publication,
vote, comment and detail openings use the production browser flow. A separate draft
is an API setup fixture only. No successful response is mocked and no test call
injects opening events. Read-only SQL is guarded by the managed-run flag, project
name and positive numeric post ID and targets only the disposable `orbita_e2e` DB.

Expect one opening for the reader, two after the author's own visit, unchanged
counts during statistics reads/period changes, and three after a deliberate second
reader entry. A later guest ranking navigation is another legitimate opening.
Daily event buckets are compared with PostgreSQL; platform post/comment buckets
are compared with pre-scenario baselines and the saved contribution dates.
The private control post must not change the public counts or be readable by B/guest.

Feature-owner suites retain error, retry, event deduplication and detailed chart
matrices. Their API setup fixtures are not evidence of the new browser journey.

## Design and accessibility boundaries

Existing references: discussion `197:1759`, dashboard `25:1715`, insights handoff
`400:3797` in Figma file `J2k3T1a2db6v51UckdUyEU`. No UI is implemented here.
Browser captures, keyboard/table/320–390px assertions and paired reference review
must be recorded separately from functional success. Existing known visual
limitations in PWDRZ-169's design execution record are not waived by this task.
An ARIA snapshot is not a claim of manual screen-reader speech verification.

## Targeted provisional review

Pending final exact-key and adjacent-feature check. Sprint 9 profile/privacy
guards, APIs and design work remain outside the approved scope. No dependency
owner has been notified and no Jira/Figma resource has been changed.
