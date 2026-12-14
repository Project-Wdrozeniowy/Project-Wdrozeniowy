# PWDRZ-217 — verification and handoff

[Jira](https://project-wdrz.atlassian.net/browse/PWDRZ-217) · Test base `e792586` · Implementation `4d2b37e`

| Check                                        | Input and expected result                                                                                                                                                                                                                                                                          | Observed result                                                                                                                                                                                                                                                         |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Test-first                                   | Run the three new service tests and the public/private OpenAPI test before implementing the catalog and route.                                                                                                                                                                                     | All four reported the expected missing behavior. They passed after implementation.                                                                                                                                                                                      |
| Runtime configuration                        | Start the migrated-schema Spring context with `app.analytics.opening-detail-retention=36h`, cron `-` and no configured tag provider. Guest GET returns version 1, `PT36H`, cleanup disabled, no provider and no session cookie. GET and HEAD have `Cache-Control: no-store`.                       | `DataProcessingOverviewApiTest` passed. Unit tests cover scheduled cleanup and both provider states with no provider call.                                                                                                                                              |
| Real PostgreSQL lifecycle                    | Record a signed-in and a guest opening. Check their account fields and optional columns. Run the fixed-clock cleanup with rows before and at the cutoff, a legacy row with identifying detail, retry and lock fixtures. Compare row and opening counts before and after.                           | New rows had the expected populated columns. Cleanup cleared eligible details, refreshed `updated_at`, retained the retry ID and preserved counts on repeated runs. `OpeningDetailRetentionTest` passed all six cases.                                                  |
| Guest, owner A and account B through Express | Register two distinct synthetic accounts. A creates and subscribes to a post. B enables their public summary, with A left private. Compare the three catalog responses, inspect own profile, contribution, subscription and settings responses, and request A's author-only series as guest and B. | The three overview responses were equal and used `no-store`. Guests received `401` on private reads. Each account received its own values. B received `404` for A's author-only series. The public profile omitted email. The new managed HTTP integration spec passed. |

## Commands and evidence

- Managed PostgreSQL `node tools/workspace/backendTest.mjs` passed 405 tests and all JaCoCo gates.
  The local Maven invocation preloaded the installed Mockito agent because self-attachment stalled under the Windows runner.
  Runner record `.workspace-artifacts/backend/1796161238314-cd38e166/result.json`.
- Managed `npm run test:e2e` passed all 109 tests and cleaned up its stack. Run `1796161265101-8f155aa4` used a working-tree source snapshot from `e792586` with the implementation and test above.
  The test used the default opening threshold of `PT720H`, scheduled cleanup enabled, and no configured tag provider.
- OpenAPI generation, `npm run api:generate`, `npm run api:check`, frontend codegen tests, all 12 generated transport tests and `npm run check` passed.

## Remaining dependencies

The [source and access mapping](../guides/data-processing.md#my-data-and-privacy-handoff) is ready for
[PWDRZ-218](https://project-wdrz.atlassian.net/browse/PWDRZ-218). Its UI integration and visual acceptance still depend on the exact
frames from [PWDRZ-204](https://project-wdrz.atlassian.net/browse/PWDRZ-204) and the editor from
[PWDRZ-211](https://project-wdrz.atlassian.net/browse/PWDRZ-211). The current overview identifies the own-comment list as unavailable.
Update that entry if [PWDRZ-213](https://project-wdrz.atlassian.net/browse/PWDRZ-213) delivers an owner-only list.
