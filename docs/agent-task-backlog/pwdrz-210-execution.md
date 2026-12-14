# PWDRZ-210 — public profile analytics verification

[Jira] · Integration base `cc2e44d` · Backend changes `30dd0f1` and `28f7b62`.

## Acceptance evidence

| Scenario                   | Fixture and expected result                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Private by default         | An account inserted on schema V12 stays private after V13. A new account starts private. The preference round-trips through PostgreSQL.                                                                                                                                                                                                                                                                                 |
| Owner access               | Account B can save its own preference while A remains private. A cannot publish without CSRF or with invalid `enabled` input. A's preference survives editing the regular profile and signing in again.                                                                                                                                                                                                                 |
| Publication and revocation | A creates one public post and one visible comment before opting in. The guest and B receive exactly one post and one comment in both periods after opt-in. After opt-out, the same URLs return `404` with `no-store`, including conditional requests. A still has access to `/analytics/me`, and the regular public profile is still available.                                                                         |
| Zero and unavailable       | An active, published account with no contributions gets `200` with zeros. Disabled, missing and inactive profiles return the same `404`. GET and HEAD carry the cache policy.                                                                                                                                                                                                                                           |
| Metric scope               | The migrated-schema repository fixture covers published, locked, draft and deleted posts, comments on another author's post, replies below old deleted placeholders and hidden parents, exact window boundaries, and visibility changes. The fixed-time service fixture checks starts of `2026-11-23T00:00:00Z` for `7d` and `2026-10-31T00:00:00Z` for `30d` against a shared exclusive end of `2026-11-29T15:00:00Z`. |

The automated evidence is in `MigrationSchemaTest`, `PublicProfileStatsRepositoryTest`,
`PublicProfileAnalyticsApiTest`, `PublicProfileAnalyticsServiceTest` and
`e2e/tests/profile-analytics-visibility.integration.spec.ts`.

## Checks on 29 November 2026

- Managed PostgreSQL backend verify passed with 399 tests and all JaCoCo gates.
  `MigrationSchemaTest` passed all 30 cases, including the V12-to-V13 upgrade.
  Evidence is in `.workspace-artifacts/backend/pwdrz-210-verify.log` and
  `.workspace-artifacts/backend/1795973676215-fb569a29/result.json`.
- OpenAPI contract tests and `npm run api:check` passed. Frontend codegen drift
  tests passed, and the generated transport integration suite passed 12 tests.
- Root lint, typecheck and formatting checks passed with `NX_DAEMON=false`
  and `NX_ISOLATE_PLUGINS=false` to accommodate Windows socket restrictions.
- All 100 managed E2E tests passed. Run `1795973553126-306e8473` exercised a
  working-tree snapshot with the native PostgreSQL preference update and cleaned
  up its Docker stack. Results are in `e2e/artifacts/1795973553126-306e8473`.
  The observed response was one post and one comment for both windows after opt-in,
  then `404` with `Cache-Control: no-store` at the same URLs after opt-out.

## Frontend handoff

PWDRZ-211 and PWDRZ-212 can use the generated preference and summary operations.
PWDRZ-212 still needs the author profile shell from PWDRZ-189. Both frontend tasks
need the exact screen and state references from PWDRZ-204 before visual acceptance.
The privacy tab remains disabled in the current frontend, with its implementation
owned by PWDRZ-211. The existing own analytics endpoints remain independent of
publication. PWDRZ-217 and PWDRZ-218 can use the owner preference operation as
their source for the stored setting.

[Jira]: https://project-wdrz.atlassian.net/browse/PWDRZ-210
