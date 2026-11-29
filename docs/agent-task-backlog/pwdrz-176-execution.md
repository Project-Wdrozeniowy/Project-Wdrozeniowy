# PWDRZ-176 — forum-to-analytics journey

## Agreed scope and tracking

- Status: done — approved Sprint 8 journey and separately approved retry-focus correction verified; both final full gates passed.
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

The user subsequently approved the specific production focus correction identified
below. Additional affected files are `frontend/src/pages/post/ui/PostInsights.tsx`
and its adjacent `__tests__/PostInsights.test.tsx`; the unchanged real-stack recovery
test in `e2e/tests/post-insights.spec.ts` remains the browser acceptance case; it
only gains a screenshot attachment after its unchanged focus assertion succeeds.

No API, generated DTO, database migration, UI composition/style or CI gate was changed.
The separately approved correction changes only recovery focus timing.
Wire types are imported from generated models, not redeclared in the new test.

## Source and local changes

Integration base: `04751cc87328f75b1456b06dff4adcf59fd060b8`.
Branch: `PWDRZ-176-forum-analytics-journey`, tracking its same-named origin branch.
An existing local branch was an ancestor of develop with no unique commits; it was
advanced by fast-forward, without force-pushing or rewriting commits.

The pre-existing cleanup changes were initially kept separate: `e2e/README.md`,
`e2e/package.json`, `e2e/scripts/run.mjs`, root `package.json`, and new
`e2e/scripts/cleanup.mjs` / `cleanup.test.mjs`. Their initial patch and SHA-256
hashes are saved in ignored `e2e/artifacts/pwdrz-176/`. Tests exercise that working
tree, including the cleanup changes. The recorded runs therefore include these
changes, rather than only the committed revision. The user subsequently explicitly
requested that all six files be included in this branch; they are now included in
a separate cleanup commit without changing their implementation.

## Commands and completed service checks

Node 24.15.0, bundled npm 11.12.1, Java 17.0.19 and Docker Engine 29.4.3.
Commands below use the bundled CLI explicitly as
`node "C:/Program Files/nodejs/node_modules/npm/bin/npm-cli.js"` in place of `npm`;
the global npm installation is not changed. Logs are ignored under
`e2e/artifacts/pwdrz-176/`.

| Check                              | Command / outcome                                                                                                                                          | Log                            |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Root typecheck, lint, format       | `npm run check -- --output-style=static`: passed; 10 Nx tasks, two cached                                                                                  | `check.log`                    |
| E2E infrastructure                 | `npm run test:infra --workspace orbita-e2e`: 20/20 passed, including the user-owned cleanup tests                                                          | included in managed-run logs   |
| Generated contract drift           | `npm run api:check`: all 102 files match                                                                                                                   | included in managed-run logs   |
| Codegen negative/determinism suite | `npm run test:codegen --workspace frontend`: passed                                                                                                        | `codegen.log`                  |
| Gateway coverage                   | `npm run test:coverage --workspace gateway -- --runInBand`: 10 suites / 87 tests; statements 98.70%, branches 88.88%, functions 96.00%, lines 98.67%       | `gateway-coverage.log`         |
| Backend verify                     | `node tools/workspace/backendTest.mjs`: 389 tests, zero failures/errors/skips; LINE 1797/1840 = 97.66%, BRANCH 624/716 = 87.15%, all JaCoCo gates passed   | `backend-verify.log`           |
| Frontend coverage, isolated rerun  | `npm run test:coverage --workspace frontend -- --maxWorkers=1`: 144 files / 1638 tests; statements 97.71%, branches 93.87%, functions 97.13%, lines 98.42% | `frontend-coverage-serial.log` |

`NX_DAEMON=false`, `NX_TUI=false` and `NX_ISOLATE_PLUGINS=false` are process-local
settings. The last avoids the Windows sandbox's named-socket path error; it does
not disable checks or change repository configuration. No existing timeout, retry
or coverage threshold was raised. The new multistep journey declares a 120-second
test timeout from its initial implementation; the failing recovery assertion keeps
its original 10 seconds. Service builds also run in the managed Docker launcher;
backend verify builds/repackages the application. Remote CI has not been asserted.

## Managed attempts and reproducibility

Normal gate: `npm run test:e2e -- --output-style=static` from the repository root,
without `E2E_TEST_GREP`. One worker, Chromium, zero retries, fresh migrated DB.
The diagnostic selection was `E2E_TEST_GREP="journey: browser publication"`.

| Run                      | Observed outcome                                                                                                                                                                                                      |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `1795883105830-05c3443a` | Exit 1 before stack startup: Docker Engine was not running; no browser test ran. Docker Desktop was started through its CLI.                                                                                          |
| `1795883197612-dd8559da` | Exit 1: the anchored diagnostic grep matched no complete Playwright title. Stack teardown completed.                                                                                                                  |
| `1795883280960-740ea314` | Exit 1: publication worked, but the new read-only SQL helper used reserved alias `day`; changed to `utc_day`. Teardown completed.                                                                                     |
| `1795883358327-61bf2369` | Focused journey passed in 31.8s; result exit 0 and teardown completed. This preceded the strengthened radio assertions and viewport capture.                                                                          |
| `1795883595845-55959681` | First full attempt on `46f15b3`: 36 passed / 63 failed. Docker became unavailable during the run; subsequent tests received connection refused and teardown could not contact the daemon. This is not a passing gate. |

The earlier frontend coverage run, concurrent with other heavy checks, recorded two
worker-fetch timeouts and one 5-second route-test timeout. It failed and supplied no
passing coverage gate. The full isolated rerun above passed with the original
timeouts. Neither failure is silently counted as success.

Journey source revision before the focus correction: `6632d300bfd9e3fa195f21e4f68efc49a680a729`.
It strengthens metric selection with native radio Space plus checked/header assertions,
checks that guest dashboard reads issue no owner requests, and captures visible viewports
instead of oversized cards whose screenshots can include fixed navigation across them.
The new journey passed on both independent full runs at this source revision:
10.216s in `1795899339206-12537217` and 9.463s in
`1795899591417-a8c65071`. The first full run finished 97 passed / 2 failed; the
second finished 98 passed / 1 failed, reproducing the same retry-focus failure.
Both launchers correctly exited 1, with zero retries and no skipped tests.
`observed-run-1.json` and `observed-run-2.json` were extracted from the reports:
the owned post/event/vote/comment day counts and both public before/after counts
are equal across the two independent runs. Repeatability of this new journey is
verified; a successful complete gate is not.

## Cleanup verification

Normal teardown completed in both final full runs despite their assertion failures.
After completion, exact-project Docker filters found no containers, networks or
image tags for `orbita-e2e-1795899339206-12537217` and
`orbita-e2e-1795899591417-a8c65071`; both exact `.runtime/<run-id>` directories
are absent. The backend verification's owned `orbita-unit-1795883363522-69186131`
container is absent as well. The temporary visual preview was stopped.

The earlier Docker-interrupted run `1795883595845-55959681` was recovered by the
user-owned guarded cleanup on the next managed startup. Its
`cleanup-recovery.json` records the four removed container IDs and the exact two
project image tags. Unverified legacy runs were left untouched. No developer DB,
unrelated container or global Docker prune was used.

## Concrete input and observed output

Two generated synthetic accounts use the existing account fixtures. The author
publishes the fixed body "A browser publication whose response is inspected through
real analytics." and the reader enters "A reader response created in the browser
journey." through the UI. Only the additional private draft uses API setup.
Read-only evidence from the first final run, stored as `observed-run-1.json`, shows:

| Observation                           | Expected                                          | Observed                                                           |
| ------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------ |
| Reader detail entry                   | one opening                                       | one opening                                                        |
| Author detail entry                   | two cumulative openings                           | `viewCount=2`, daily event count 2 on 2026-11-28                   |
| Statistics refresh / window selection | no new opening                                    | before/after SQL evidence equal; browser opening requests remain 2 |
| Vote/comment persistence              | score +1, one vote and one visible comment        | `voteScore=1`, `votes=1`, `commentCount=1`, `visibleComments=1`    |
| Deliberate second reader entry        | three cumulative openings                         | public summary `viewCount=3`                                       |
| Both public windows                   | one added public post and comment; draft excluded | posts 7 → 8, comments 28 → 29 for 7d and 30d                       |
| Unauthorized author summary/series    | B gets 404, guest gets 401                        | all assertions passed                                              |

## Pre-correction full-gate findings

At revision `6632d30`, the existing `post-insights.spec.ts:322` assertion failed in both
pre-correction full runs: after a
real aborted author-summary request, keyboard activation of **Try again** restores
the data and renders **Expand**, but Expand does not receive focus within the
existing 10-second assertion. The textarea draft remains on the page. This is
an existing PWDRZ-169 frontend acceptance path, not an assertion of the new test.

`PostInsights.tsx:92` schedules conditional focus from `retry()` using
`requestAnimationFrame` and an `expandButton` ref. A render/focus timing issue is a
technical hypothesis; the exact cause is not claimed proven by source inspection.
The current unit tests pass, including retry focus and preserving an intentionally
moved focus, so any fix must retain both behaviors and reproduce the browser failure.
No test, focus assertion, timeout or product behavior was weakened to make the gate green.

The first final run also had a Playwright worker exit with Windows code 3221226505
while starting the password-revocation notification test (zero test-body duration).
That unchanged test passed in the second final run. This is retained as run evidence,
not represented as a product failure proven by that crash.

The original approved plan excluded production UI changes. At that point a bounded
correction required scope approval (or a return to PWDRZ-169 ownership); that approval
was subsequently obtained as recorded below. A failing full gate was not waived.

## Approved retry-focus correction

The user explicitly approved that bounded correction after the preceding findings
were reported. The original frame-based implementation was first exercised with a
new unit regression that runs the frame before the recovery button is committed.
`focus-unit-red.log` records the expected failure at the focus assertion, not a setup
failure. The other 21 tests were filtered out for that diagnostic red run.

The implementation now keeps a pending recovery focus target and restores focus from
a layout effect after the actual recovery commit, when the button ref is available.
It consumes that target once, drops it on a new retry, and does not move focus if
the reader has selected a different element while waiting. The card's existing
post/account key and unmount guard retain their isolation behavior. No frame delay,
timeout, extra visible control or layout change was introduced.

`focus-unit-green.log`: all 22 insights unit tests passed, including the new regression,
another failed retry, partial request failure and the existing no-focus-stealing case.
`focus-check.log`: root lint/typecheck/format passed (10 tasks, six cached), including
the affected frontend. Focused run `1795900127908-b0794623` passed both the new journey
(10.0s) and the unchanged browser retry/recovery case (2.4s), then cleaned up with exit 0.
Both full E2E repeat checks after the correction are complete and passed.

The first complete post-correction run, `1795900490774-1208488f`, passed all 99 tests
on revision `523805da285c6f18d5386ca2dc859a4b67c73329`, with zero retries/skips and
launcher exit 0. The journey took 9.784s and the unchanged recovery case took 2.625s.
`focus-observed-1.json` contains the report's saved counts and recovery-image path.
The restored 3px keyboard focus outline on Expand was inspected directly in
`report/data/1a9dd4b4eadcdafda28bc34f56ee45cad88169ab.png`; the same screenshot shows
the preserved unsent comment draft. Normal stack teardown completed.

| Final full run           | Source revision                            | Result                                 | Journey / retry-recovery duration |
| ------------------------ | ------------------------------------------ | -------------------------------------- | --------------------------------- |
| `1795900490774-1208488f` | `523805da285c6f18d5386ca2dc859a4b67c73329` | 99/99 passed; exit 0; no retries/skips | 9.784s / 2.625s                   |
| `1795900742457-3bd317f0` | `523805da285c6f18d5386ca2dc859a4b67c73329` | 99/99 passed; exit 0; no retries/skips | 8.785s / 2.448s                   |

`focus-observed-1.json` and `focus-observed-2.json` extracted from the actual reports
have equal post/vote/comment/opening-day counts and equal 7d/30d public baseline
changes. Both new journeys and the formerly failing focus case passed independently.
The Windows worker crash did not recur in either final successful full run.

After the successful runs, exact-project filters found no containers, networks or
image tags for either final project; their exact runtime directories are absent.
The temporary 3199 preview is stopped. The initial six user-owned file hashes still
match (the task's own committed README section is excluded from that comparison).
No user cleanup change was included in the initial task commits through `3eff72d`.
After the user's explicit request, the six cleanup files are included in a separate
commit. Their contents passed a fresh infrastructure test run (20/20), Prettier
checks and `git diff --check`; the cleanup command itself was not executed for
this follow-up. These same cleanup contents were present during both successful
99/99 E2E runs recorded above.

After the correction, `focus-frontend-coverage.log` records a complete fresh frontend
gate: 144 files / 1639 tests passed, statements 97.72%, branches 93.92%, functions
97.13%, lines 98.42%, with all original thresholds and timeouts. The earlier gateway
and backend gates remain applicable to their unchanged source.

The focused browser check used the working-tree correction later committed as
`f1baee71cd28c3a0ec759e7fc65e0e6e34a39e17`. The source for the final full checks,
including the new focus screenshot attachment, is
`523805da285c6f18d5386ca2dc859a4b67c73329`.

Visual fixtures were rerendered separately under
`.workspace-artifacts/pwdrz-176-focus-design/`. Compared with the pre-fix Chromium
captures, 25 of 26 PNGs are byte-identical. The remaining `author-zero` capture has
the same 297×906 geometry and differs at nine edge pixels (x24–26, y634–696);
the pair was reviewed directly. `before-after.json` preserves the exact outcome,
without masks or a passing pixel threshold. No composition/style change was observed.
The Figma handoff was also reread: its Focus states/order and success-focus-target
annotations (`400:4169`, `400:4175`, `400:4225`) apply to the recovered control.
The real-stack recovery screenshot records the resulting keyboard focus ring.
This does not erase the pre-existing reference-renderer/font differences listed below.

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
`400:3797` in Figma file `J2k3T1a2db6v51UckdUyEU`. The approved focus behavior changes
without changing production composition, styles, labels or controls.

The existing controlled visual fixture and comparison scripts were copied into ignored
`.workspace-artifacts/pwdrz-176-design/`, with only artifact-directory and workspace
module-resolution adjustments. A temporary Vite preview on 127.0.0.1:3199 rendered all
26 existing insights cases with equivalent sample content, date, font and widths.
Reference PNGs were copied from the existing PWDRZ-169 reference set; its original
artifacts were preserved. These mocked visual fixtures are explicitly not backend
or browser-journey success evidence.

`manifest.json`, `comparison.json` and `*-pair.png` keep unmasked comparisons. All
26 widths match; 24 heights match exactly, while two table captures round 934.5/1038.5px
to 935/1039px. Six pairs were reviewed directly: public desktop compact, public mobile
expanded, author desktop expanded, author partially-measured table, author mobile
30-day and author mobile partially-measured. Composition is retained, with visible
text rasterization and table-font fallback differences. No permissive threshold,
masking or automatic visual pass was introduced. The other 20 pairs were generated,
not individually signed off. `visual-review.json` records that distinction.

Consequently this E2E delivery does not certify strict 1:1 acceptance of the existing
frontend or waive PWDRZ-169's documented visual limitations. The old dashboard reference
also contains unsupported sample blocks intentionally absent under PWDRZ-174; those
are not reinstated by a testing task. Real-stack screenshots and numeric table/keyboard/
320–390px assertions are separate evidence. Manual screen-reader speech and a separate
dark-theme Figma comparison were not run.

## Targeted provisional review

Exact-key and adjacent marker searches covered the new journey, E2E support, post UI,
engagement/opening query hooks, the production opening hook and relevant hidden
instructions. No expired PWDRZ-176 guard or unticketed provisional mechanism needed
enabling/removal. The only production change is the separately approved focus correction.
Sprint 9 profile/privacy guards,
APIs and design work remain outside the approved scope. No other owner's task is
declared unblocked, no owner has been notified and no Jira/Figma resource was changed.
