# AGENTS.md

> **Current topology:** adopted Vite/React Router SPA, Express static hosting and relative `/api`; Spring owns SESSION/CSRF. Start at the root README. Historical spike records are not current operating instructions.

> Agent/tooling entry point. Developers should start with [README.md](README.md)
> and the [documentation map](docs/README.md); team contribution rules live in
> [docs/guides/README.md](docs/guides/README.md). Commands and architecture
> notes below are agent context, not a replacement for source/configuration.

## Project Overview

**Orbita** is a full-stack social platform combining a Reddit-like forum/social
network with open, interactive analytics. Its core principles are transparency,
user control, and predictability.

Read the [product vision and priorities](docs/project-vision.md) when making
product, scope, or architecture decisions. It defines the intended experience,
academic context, and privacy/accessibility constraints, not implemented feature
status. The intended MVP combines a functional social core with interactive
analytics as its main differentiator; exact scope follows the current project
plan and Jira. An AI assistant is a possible future feature, not a current MVP
requirement.

The repository is an **Nx monorepo** containing three services, an E2E project,
and a shared Docker Compose stack. npm workspaces uses the root lockfile;
Java remains Maven-owned. See the [monorepo runbook](docs/guides/monorepo.md).

```
Development: Vite SPA  →  Gateway (Express 5)  →  Backend (Spring Boot 4)  →  PostgreSQL 16
         port 3001             port 3000                  port 8080
```

Built topology: browser → Express :3000 (HTML/assets and `/api`) → Spring :8080.
No separate frontend server is needed.

- **Frontend** (`frontend/`) — Vite 7 / React Router 7, React 19, TypeScript 5, Tailwind CSS 4, Zustand, React Query, Axios, Zod, React Hook Form
- **Gateway** (`gateway/`) — Node.js, Express 5, TypeScript 6; performs rate limiting, CORS and bounded HTTP forwarding, and reverse-proxies all `/api/*` traffic to the backend
- **Backend** (`backend/`) — Java 17, Spring Boot 4, Spring Security, Spring Data JPA, PostgreSQL, Flyway migrations, Spring Session JDBC
- **Infra** — PostgreSQL 16 + Redis 7 (via Docker Compose); Redis is provisioned but not yet wired in application code

Database schema is managed by Flyway (V1–V12: users, forum, notifications, analytics, refresh-token rotation, the default forum categories, audit timestamps, JDBC sessions, HTTP refresh retirement, intentional post openings, analytics collection starts and the index of identifiable openings).
ER diagrams live in `docs/db-schema*.mmd`.

### Working principles

- Prioritize valuable, complete, end-to-end functionality that the team can
  demonstrate. Avoid unnecessary complexity, speculative abstractions, excessive
  refactoring, duplicated work, and unrelated changes.
- Use relevant available skills and specialized tools; read their instructions
  before using them. Consult repository instructions, developer guides, and
  architectural conventions for technical decisions, and reuse established
  project patterns and solutions where appropriate.
- Follow [backend (entity) first](docs/guides/architecture.md#development-order-backend-entity-first)
  and [test first for unit tests](docs/guides/testing.md#when-to-add-tests): establish
  backend domain rules and entity/schema needs, write and observe failing unit tests,
  then implement the backend and publish its OpenAPI contract. Generate frontend
  types and bindings from that contract before implementing API-dependent UI;
  write frontend unit tests before the corresponding implementation. Integration
  and E2E tests may be written alongside or after implementation; their required
  verification still applies. Do not duplicate wire DTOs by hand or expose JPA
  entities as the frontend contract. Follow the
  [API bindings workflow](docs/guides/api-bindings.md) for generation and checks.
- Use Jira for task requirements, acceptance criteria, dependencies, and history.
  For returned tasks, inspect review comments and reasons for rejection. Local
  backlog exports are context and execution records, not a substitute for live
  requirements.
- Use Figma for existing designs and UI context; do not assume every design is
  final or fully implemented.
- Every frontend task must pass the mandatory [1:1 design acceptance](#mandatory-frontend-design-acceptance-11)
  before handoff. Functional tests alone do not establish that the task is complete.
- Verify implementation against requirements. Neither Jira status nor
  documentation alone proves that functionality works. Distinguish verified
  facts, assumptions, and recommendations, and challenge questionable
  requirements or decisions with reasons.
- Apply the [product constraints](docs/project-vision.md#product-constraints):
  GDPR, applicable EU/Polish requirements, privacy by design, data minimization,
  and WCAG 2.2 AA as an engineering target. Transparency must preserve users'
  control over personal information.
- Follow the [EU and Polish regulatory compliance guidance](docs/project-vision.md#eu-and-polish-regulatory-compliance)
  for relevant features and deployments, including cookies/tracking,
  user-generated content, accessibility, and AI where applicable. Verify current
  applicability, distinguish obligations from recommendations and future-only
  requirements, and raise significant legal or product decisions for
  clarification. Do not claim compliance without verification.
- Keep work and responses practical and proportional to the task. Modify Jira,
  Figma, or code only when the user's request authorizes those actions.

The goal is a coherent, technically sound product that demonstrates Orbita's
vision, not merely completed Jira tickets.

---

## Environment Setup

### Prerequisites

- Node.js 24 / npm 11 (matches CI)
- Java 17 (Temurin recommended)
- Maven wrapper included (`./mvnw`)
- Docker + Docker Compose

### 1. Copy environment files

```bash
# Root-level secrets (PostgreSQL, Redis)
cp .env.example .env

# Gateway environment
cp gateway/.env.example gateway/.env

# Frontend API base URL
cp frontend/.env.example frontend/.env

# Edit .env — the only required change before running locally:
# POSTGRES_PASSWORD=<any password>
```

> HTTP and notification transports use SESSION/CSRF; no JWT signing key is required.
> See [sessions](docs/guides/sessions.md) and [real-time notifications](docs/guides/realtime-notifications.md).

### 2. Start the database and backend via Docker Compose

```bash
docker compose up -d postgres redis backend
docker compose logs --tail=100 # inspect startup
```

PostgreSQL is available at `localhost:5432`. Flyway migrations run automatically on backend startup.

### 3. Install workspace dependencies

```bash
npm ci
```

The root lockfile owns frontend/gateway/E2E installation. Do not create local
lockfiles. Nx and Prettier are root development tools; application dependencies
remain declared by each consuming workspace.

---

## Development Workflow

`npm run dev` performs configuration/port preflight, starts PostgreSQL/Redis/backend
through Compose, waits for backend HTTP readiness and launches frontend/gateway
through Nx. Ctrl+C stops those source processes; Compose data/services remain.
`npm run check`, `npm run build`, `npm test`, `npm run test:e2e` and
`npm run validate` are root workflows. Production frontend builds use relative `/api` without a public API URL. Root backend coverage uses a temporary owned PostgreSQL
with local Java 17; `backend:coverage:ci` explicitly uses the disposable CI DB.
Coverage/E2E/lifecycle tasks are never cached. The runbook owns details and
direct-command escape paths. Do not change existing service gates or enable
affected-only CI as an incidental optimization; PWDRZ-137 owns that rollout.

The frontend and gateway run from source in separate terminals when the
Compose command above starts the backend. See the root README for the
alternative full-Compose workflow. Do not start a service through Compose
and from source on the same port.

### Frontend (explicitly run on port 3001)

```bash
cd frontend
# frontend/.env is optional; browser requests use relative /api.
# The root setup section creates this file.

npm run dev -- --port 3001  # Vite HMR; /api proxies through Express
```

### Gateway (port 3000 by default)

```bash
cd gateway
# gateway/.env must exist (copied above)
npm run dev     # tsx watch — hot reload on file change
```

### Backend

The backend is included in Docker Compose and runs at `localhost:8080`. For local Maven development:

```bash
cd backend
# Requires running PostgreSQL and exported POSTGRES_* values;
# the root .env is read by Compose, not automatically by Maven.
# Use docker compose up -d postgres redis, without the backend container.
./mvnw spring-boot:run
```

### Full local request flow

```
Browser (localhost:3001)
  → Gateway (localhost:3000/api/*)   ← bounded HTTP forwarding
    → Backend (localhost:8080/api/*) ← Spring Security sessions/CSRF
      → PostgreSQL (localhost:5432)
```

Spring owns the [endpoint/method access matrix and CSRF policy](docs/guides/sessions.md).
Gateway has no REST public-route allowlist.

---

## Testing

### Mandatory frontend design acceptance (1:1)

For **every frontend task**, comparing the actual rendered implementation with
the corresponding design **1:1 is a required testing and acceptance stage**.
Do not mark the task done, report it as complete, or present it as ready for
acceptance until this comparison has passed.

- Identify and record the exact design file, frame/component links and required
  variants before implementation. Cover affected public/author/member variants,
  compact/expanded states, desktop/mobile layouts, themes, loading, zero, error,
  retry, focus and interaction states where applicable.
- Match composition, component order, sizes, spacing, typography, colours, icons,
  assets, visible labels, controls and interactions. Do not replace the design
  with an agent-invented arrangement or silently omit a state/control because
  an API, reusable component, task boundary or implementation is inconvenient.
  Surface conflicts with API semantics, accessibility or scope to the user before
  implementing a deviation; never silently change either requirement.
- Real API values and user content remain dynamic. Design sample numbers/dates
  are fixtures, not permission to hardcode production data. Use equivalent
  controlled content, viewport, fonts and rendering conditions for comparison.
- Verify actual browser renders against the reference design, not only source
  code, DOM assertions, functional E2E or screenshots viewed in isolation. Record
  paired reference/implementation evidence and the result for every required
  variant. A baseline generated from the current implementation does not itself
  prove design fidelity. Do not hide discrepancies through broad masks, omitted
  controls or permissive comparison thresholds.
- If a required component or state has **no design**, the task is **incomplete**.
  Explicitly tell the user what is missing and what cannot be accepted. Do not
  invent the missing design and then report the task as finished. Obtain the
  missing design or an explicit user decision changing the requirement first.
- Report every unresolved mismatch, missing reference and unrun visual check in
  the handoff. Passing typecheck, lint, coverage and functional/browser tests does
  not waive this gate. Any explicitly user-approved deviation must be described
  accurately; it must not be called an identical 1:1 implementation.

### Run all tests (CI mode)

```bash
# Frontend
cd frontend && npm run test:coverage   # Istanbul; service-specific gates

# Gateway
cd gateway && npm run test:coverage    # Jest; service-specific gates

# Backend (requires running PostgreSQL — use docker compose up postgres)
cd backend && ./mvnw verify
```

### Frontend tests (Vitest 3 + React Testing Library)

```bash
cd frontend
npm run test              # single run
npm run test:coverage     # with HTML + lcov coverage report

# Run a specific test file
npx vitest run src/shared/api/client/__tests__/generatedTransport.integration.test.ts

# Run tests matching a name pattern
npx vitest run -t "login"
```

Test files live in `__tests__/` subdirectories next to the module under test.  
Example: `src/shared/api/client/__tests__/generatedTransport.integration.test.ts` tests generated operations through the existing transport. API generation and drift checks are documented in `docs/guides/api-bindings.md`.

Vitest 3.2.4 uses Istanbul and includes `src/**/*.{ts,tsx}`, including executable
pages, components, hooks, libraries, shared code and utilities, even when no test
imports them. Only declaration/test/setup files and dependency/generated/tooling
paths are excluded. All four metrics are mandatory. The canonical
[coverage policy](docs/guides/testing.md#coverage-policy-pwdrz-118) owns the exact
thresholds, source patterns, exclusions and rationale.

### Gateway tests (Jest 29 + ts-jest + supertest)

```bash
cd gateway
npm run test              # jest --coverage
npm run test:coverage     # same command, alias

# Run a specific test file
npx jest src/routes/__tests__/httpBoundary.test.ts

# Run tests matching a pattern
npx jest --testNamePattern "should return 401"
```

Test files live beside their source modules: `src/__tests__/app.test.ts`,
`src/config/__tests__/index.test.ts`, `src/routes/__tests__/proxy.test.ts`,
and `src/middleware/__tests__/`.

### Browser and cross-service tests (PWDRZ-117)

Use the [e2e workspace](e2e/README.md): after root `npm ci` and browser
installation, run root `npm run test:e2e` or `npm test` in `e2e/`. Its launcher owns an isolated real
stack; do not substitute developer servers, production data or mocked API
responses. The browser flows (the `*.spec.ts` files that are not `*.integration.spec.ts`) drive
Chromium; the HTTP integration cases (`*.integration.spec.ts`) call the real gateway directly with
no browser. All run with one worker and no retries. Keep service coverage gates independent.
`npm run test:probe` must fail a real browser assertion and still clean up.
Current local/CI/required-check evidence belongs in
[the PWDRZ-117 execution record](docs/agent-task-backlog/pwdrz-117-execution.md).

### Backend tests (JUnit 5 + Mockito + Spring Boot Test)

```bash
cd backend
./mvnw test                                              # all tests
./mvnw test -Dtest=AuthServiceTest                       # single class
./mvnw test -Dtest=AuthControllerTest#registerRejectsABlankUsername   # single method
```

Test config: `src/test/resources/application-test.properties` — overrides datasource, disables Flyway, uses `create-drop` DDL.

Tests annotated with `@MigratedSchemaTest` (`com.devpulse.support`) are the exception: they apply the real Flyway migrations to a separate `migration_test` schema and run Hibernate `validate` against them. Use it for anything that depends on the real schema. When you map a new table or column (especially a PostgreSQL enum, which needs `@JdbcTypeCode(SqlTypes.NAMED_ENUM)`), add a round-trip case to `MigrationSchemaTest`; `create-drop` tests will not notice a mismatch with the migrations.

---

## Code Style

### TypeScript / TSX (frontend + gateway)

- **Formatter**: Prettier 3 — config in `frontend/.prettierrc` and `gateway/.prettierrc.json`
  - `semi: true`, `singleQuote: true`, `tabWidth: 2`, `trailingComma: "es5"`, `printWidth: 100`, `endOfLine: "lf"`, `jsxSingleQuote: false`
- **Linter**: ESLint 9 (`typescript-eslint` with the react, react-hooks and jsx-a11y plugins) for frontend; ESLint 10 (`typescript-eslint`) for gateway

```bash
# Frontend
cd frontend
npm run lint          # eslint src
npm run format        # prettier --write .
npm run format:check  # prettier --check . (used as CI gate)
npm run typecheck     # tsc --noEmit

# Gateway
cd gateway
npm run lint          # eslint src
npm run lint:fix      # eslint src --fix
npm run format        # prettier --write src
npm run format:check  # prettier --check src (used as CI gate)
npm run typecheck     # tsc --noEmit
```

> Run the affected service's `format:check` and `lint` before submitting. Use
> `format` when a file needs formatting. The CI `lint` workflow enforces both
> checks on push to `main`/`develop` and on PRs. The [developer guides](docs/guides/README.md)
> own team conventions; this file is agent operating context.

### Java (backend)

- Standard Java conventions, PascalCase classes, camelCase methods/variables
- Lombok annotations (`@Data`, `@Builder`, `@RequiredArgsConstructor`, `@Slf4j`) used throughout
- Error responses follow RFC 9457 `ProblemDetail` (Spring 6 native) — do not return raw strings or custom error objects
- No Java formatter is currently configured. Follow the existing style in `com.devpulse.*`.

### Naming conventions

| Item                        | Convention                      | Example                         |
| --------------------------- | ------------------------------- | ------------------------------- |
| React component files       | PascalCase `.tsx`               | `PostCard.tsx`                  |
| Non-component TS files      | camelCase `.ts`                 | `authService.ts`, `usePosts.ts` |
| TypeScript interfaces/types | PascalCase, no `I` prefix       | `AuthResponse`, `User`          |
| Zustand slices              | camelCase, `Slice` suffix       | `createAuthSlice`, `AuthSlice`  |
| Java classes                | PascalCase                      | `AuthController`, `JwtUtil`     |
| Java packages               | `com.devpulse.<domain>.<layer>` | `com.devpulse.auth.service`     |

### Path alias (frontend only)

`@/*` maps to `frontend/src/*`. Example: `import type { MyProfileDto } from '@/shared/api/generated/models/myProfileDto.dto'`.
Defined in `frontend/tsconfig.json`. Always use `@/` for cross-module imports; relative imports only within the same folder.

---

## Project Structure

```
frontend/src/
  app/             ← App, router (routes, guards), layouts (root, auth, main), providers, config, styles
  pages/           ← one slice per screen: forum, post, search, login, register, dashboard,
                     profile, settings, notifications, admin
  features/        ← user actions, form schemas and request mapping
  widgets/         ← reusable regions: header, sidebar, post-feed, consent-banner
  shared/api/      ← single transport, generated bindings and Query compositions
  shared/auth/     ← session bootstrap, generations and cross-tab reconciliation
  shared/ui/       ← reusable UI
  shared/lib/      ← shared utilities
  shared/constants/ ← static data
  store/slices/    ← Zustand slices: authSlice, uiSlice, consentSlice

gateway/src/
  middleware/      ← boundedBody, cors, rateLimiter, logger
  routes/          ← proxy.ts (proxies /api/* to backend)
  config/          ← env loading with validation
  types/           ← GatewayConfig, Express extensions

backend/src/main/java/com/devpulse/
  auth/            ← controller, service, repository, entity, dto, session
  config/          ← SecurityConfig, OpenApiConfig
  exception/       ← AppException, GlobalExceptionHandler
  websocket/       ← SESSION/CSRF STOMP notification delivery

backend/src/main/resources/
  application.properties
  db/migration/    ← V1 (users), V2 (forum), V3 (notifications), V4 (analytics), V5 (refresh-token rotation), V6 (default categories), V7 (audit timestamps), V8 (sessions/auth_version), V9 (HTTP refresh retirement), V10 (intentional post openings), V11 (analytics collection starts), V12 (identifiable openings index)

docs/
  README.md        ← documentation map by audience and purpose
  codebase/        ← generated current-state reference (fixed seven-file layout)
  db-schema*.mmd   ← Mermaid ER diagrams (PNG viewing copies alongside)
  guides/README.md ← team contribution rules and Definition of Done
```

---

## Architecture Decisions to Know

1. **Spring owns HTTP authentication** — JDBC sessions, account validity, CSRF and resource authorization. Express forwards HTTP without a REST JWT boundary.

2. **Session cookie** — SESSION is host-only, HttpOnly, Path=/, SameSite=Strict, Secure outside explicit HTTP development and has no normal Max-Age/Expires. Idle is 60 minutes; absolute is 12 hours. Bootstrap reads GET /users/me. The shared transport obtains CSRF for unsafe requests. No Bearer/refresh flow or browser credential storage. See [session guide](docs/guides/sessions.md).

3. **Forum feed and creation use real APIs** — the forum (the main page; `/` redirects to it) reads through `src/shared/api/forum/useForumPosts.ts`; `CreatePostForm` publishes through `POST /api/forum/posts` and invalidates feed queries. PWDRZ-81/111/101 delivered these paths, so E2E must exercise their real API flow. The post page shows the real post (`GET /forum/posts/{slug}`) and the feed links to it; adjacent comments, tag-list and category-management APIs remain provisional under their own tasks.

4. **Redis** — provisioned in Docker Compose, not yet wired in application code. It is reserved for future integration; the first use case has not been selected. Do not remove it or the `depends_on` from compose as a documentation cleanup.

5. **Socket.IO is installed in the gateway** but not yet connected to a server/client flow. It is reserved for a future real-time integration, which must reconcile the current Spring STOMP/WebSocket path. Do not remove the dependency as a documentation cleanup.

6. **OpenAPI contract** — `backend/openapi.json` is the committed copy of the published contract and lists implemented operations only; `501` stubs are `@Hidden`. After an API change, regenerate it from `backend/` with `./mvnw test -Dtest=OpenApiContractTest -Dopenapi.contract.update=true`; `OpenApiContractTest` fails while it is stale. Swagger UI is at `http://localhost:8080/api/swagger-ui/index.html` when `SWAGGER_ENABLED=true` and must be **disabled in production**.

7. **Frontend bindings (PWDRZ-130)** — pinned Orval generates committed models/operations/Query bindings in `frontend/src/shared/api/generated/`. Root `api:generate` and `api:check` update and validate the full output through the existing transport. Follow `docs/guides/api-bindings.md`; hidden 501 contracts and PWDRZ-150 state consolidation remain separate work.

### Gateway authentication boundary (PWDRZ-99 / PWDRZ-118)

Spring owns JDBC session validity, CSRF and resource authorization. Express serves
the SPA and proxies HTTP without a REST access allowlist. Frontend guards and
session reconciliation remain presentation concerns. Do not replace them with a
Gateway page-cookie guard. See [session policy](docs/guides/sessions.md).

## Task Backlog Tracking

- The shared executable backlog lives in [docs/agent-task-backlog/pwdrz-jira-tasks.json](docs/agent-task-backlog/pwdrz-jira-tasks.json).
- Each issue keeps the original Jira payload plus a `localTracking` block for agent state.
- Use `localTracking.status` values `pending`, `in_progress`, `blocked`, and `done`.
- When you start a task, set `localTracking.status = in_progress`, fill `localTracking.owner`, and refresh `localTracking.updatedAt`.
- When you finish a task, set `localTracking.status = done`, refresh `localTracking.updatedAt`, and add a short note in `localTracking.notes`.
- Do not change the Jira payload when updating local status; the local tracking block is the execution record.
- If you need to resume work, read the backlog file first and continue from the first `pending` or `blocked` task that is relevant.

---

## Post-task review of provisional functionality

This section is the **canonical agent workflow** for unfinished, temporary or
blocked functionality. Apply it after completing and validating each task,
before marking it done and writing the final response. For review-only work,
report findings without making implementation changes beyond the requested review.

### Targeted check

1. Identify the current Jira key from the requested task and the current branch.
   If they differ, inspect relevant references to both; a branch name does not
   authorize work outside the user's requested scope.
2. Make a quick exact-key search in project source, tests, configuration and
   relevant documentation, including hidden instruction files where relevant.
   Look for the key itself and equivalent dependency wording: `remove after`,
   `enable when ... is done`, `blocked by`, `waiting for`, or their equivalents
   in other languages. Skip dependencies, generated output and historical exports
   as cleanup targets; a ticket mention alone is not an actionable TODO.
3. Inspect provisional mechanisms in the changed feature and its directly
   adjacent code: TODOs, feature flags, disabled/unreachable branches,
   `while (false)` and similar artificial guards, temporary `return undefined`,
   stubs, and dependency comments. Do not scan all unrelated TODOs or flags.
   An ordinary undefined return, a deliberate no-op, or a permanent operational
   flag is not provisional merely because its syntax resembles these examples.
4. For each relevant finding, establish its purpose, the event that enables or
   removes it, the owning Jira task/developer if known, and whether that event
   actually occurred. Check implementation, contracts and relevant verification;
   do not infer readiness from Jira status or the current task's completion alone.

### Decide within scope and ownership

| Finding                                                                           | Required action                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A marker says to remove/enable something after the **current ticket**             | Verify that its prerequisite is now satisfied. Perform the bounded change within the current task when it belongs to its scope and ownership and needs no substantial refactor; update relevant tests and remove/update the resolved marker. Do not defer an obvious in-scope consequence merely because it was not repeated in acceptance criteria. |
| A marker delegates implementation to **another ticket**                           | Preserve that ownership. Do not implement the other ticket automatically. Check whether the current task satisfies its dependency and whether any other blockers remain.                                                                                                                                                                             |
| A marker has **no ticket**, in the same feature/module                            | A bounded resolution is allowed when the task works on the same functionality and substantially fulfills the reason for the temporary mechanism. Verify the prerequisite, resolve the marker and related tests, and explicitly identify this additional logically related work in the final response. Mere proximity is insufficient.                |
| A related marker is across a **service/layer or ownership boundary**              | Unless the user's existing authorization already includes that change, do not implement it. Briefly describe the problem, its relationship to the current task, the existing ticket or probable need for a separate ticket, and ask whether to address it now if technically feasible. Wait for the answer before the cross-boundary change.         |
| A temporary flag/guard's enabling condition **has occurred**                      | Complete its intended transition when it is bounded and authorized within scope. Otherwise record an explicit owner/follow-up and why it remains; do not silently leave an expired mechanism indefinitely. Crossing a boundary still requires the preceding rule.                                                                                    |
| A temporary flag/guard's enabling condition **has not occurred or is unverified** | Preserve the provisional behavior and document the remaining prerequisite or uncertainty. Do not enable it, delete the guard, or describe it as production-ready.                                                                                                                                                                                    |

For clearly out-of-scope work or a substantial refactor, reuse an existing Jira
task or create a separate scoped follow-up when authorized, after checking for
duplicates. Record the owner and remaining prerequisite. For a cross-boundary
finding without a ticket, identify the likely need in the question rather than
treating it as permission to implement. Continue independent work within the
current task while waiting; an unanswered question is not approval.

### Tests and completion evidence

- Test the actual temporary mechanism: observe the feature flag's state, preserve
  the disabled path, or verify the current stub/temporary return and failure mode.
  Identify TODO-backed scenarios and their owning task in or next to the tests.
  Mocked planned success fixtures must be labelled provisional and must not be
  presented as proof of an implemented backend contract. Backend owns the API
  contract; frontend tests must follow its verified availability and semantics.
- When an authorized transition becomes possible, update tests and documentation
  together so neither an obsolete stub nor its old assertions survive by accident.
  A marker/flag's existence alone is not a defect or permission to remove it.
- Record the targeted check's scope/outcome in execution notes or the final
  response: relevant markers resolved, retained prerequisites, and follow-ups.
  Explicitly name any unticketed marker resolved as logically related work.
- If the completed task actually unblocks another owner's task, add a **separate
  bold statement** to the final response, for example:
  **PWDRZ-YYY теперь разблокирован после выполнения PWDRZ-XXX — нужно уведомить его владельца.**
  Name the owner when known. Apply this to equivalent dependencies, not only a
  literal `blocked by` comment. If other blockers remain or readiness cannot be
  verified, state that limitation instead of claiming the task is unblocked.
- A request to report that an owner should be notified does not authorize sending
  messages or changing Jira status. Obtain authorization before such actions.

This is a targeted completion check, not repository-wide cleanup. Unrelated
TODOs/flags stay outside the task; large or cross-boundary changes do not become
authorized solely because this check discovers them.

---

## Agent Commit Policy

**Never commit or push changes unless the user explicitly requests it in their prompt.**

- Make all file edits and run all verifications, then stop.
- Do not run `git add`, `git commit`, or `git push` unless the user's message contains an explicit instruction such as "commit", "push", or "create a PR".
- This applies to all automated workflows — finishing a task does not imply permission to commit.

---

## Pull Request Guidelines

Use the [Git workflow](docs/guides/git-workflow.md) for the approved branch,
commit, review, and merge policy and the [PR guide](docs/guides/pr-guidelines.md)
for description examples. New task branches use
`PWDRZ-<ticket>-short-description`; normal PRs target `develop`. Release,
hotfix, and exceptional stacked PRs have separate rules. Do not treat an old
branch name or this agent summary as proof of current GitHub ruleset
enforcement.

### Required checks before submitting

```bash
# Frontend
cd frontend && npm run typecheck && npm run lint && npm run format:check && npm run test

# Gateway
cd gateway && npm run typecheck && npm run lint && npm run format:check && npm run test

# Backend
cd backend && ./mvnw verify
```

Every applicable Build, Lint, Tests and E2E job must pass. Frontend and gateway
enforce all four service-specific coverage gates from the canonical
[coverage policy](docs/guides/testing.md#coverage-policy-pwdrz-118).
Backend enforces LINE ≥95% and BRANCH ≥85% at `verify`; METHOD and INSTRUCTION
remain diagnostic. JaCoCo uses `append=false` for the current single test fork
to prevent accumulation of previous execution sessions.
Frontend/gateway CI labels say `coverage gates`; exact values live in their
test configurations and the testing guide; backend uses the same label style. The
separate E2E workflow declares `E2E (Chromium)`; actual CI and GitHub enforcement
status is recorded in PWDRZ-117 evidence above. A skipped/unpublished/unrun job
is not a passed gate. Selective CI and wider branch-rule changes remain PWDRZ-137.

---

## Common Gotchas

- **API unavailable** → start Express :3000 and Spring :8080; Vite proxies `/api`. No public API URL is required.
- **Protected API 401** → missing, expired or revoked server session; sign in again. Notification transports use the same SESSION/CSRF policy.
- **Flyway migration failure** → inspect the migration error and database state first. `docker compose down -v` deletes local PostgreSQL data; use it only when that data is disposable and a reset is intended.
- **`@/*` alias not resolving in tests** → Vitest resolves aliases via `resolve.alias` in `vitest.config.ts`. Do not use `tsconfig.json` paths alone — they must be mirrored in the vitest config.
- **Port conflicts** → Vite owns 3001, Express owns 3000. Do not run source and Compose Gateway together.
- **Coverage reports** → `coverage/` is already ignored at the repository root, and no frontend/gateway coverage files are currently tracked. Do not add generated reports to Git.
