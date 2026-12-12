# TaskFlow System Architecture

## 1. Source-of-truth and status conventions

TaskFlow has three distinct sources that must not be conflated:

1. **Product target:** `taskflow-docs/docs/specification.md` is authoritative for approved product/API/database contracts. It describes what TaskFlow is intended to do; it is not a delivery checklist.
2. **Product decisions:** each feature's `product-decisions.md` is authoritative for the state of its open questions. A behavior present in code does not approve a provisional recommendation.
3. **Current implementation and verification:** this document and each feature's technical design describe what is present in source. Verification claims require an executed command and a recorded result. Test files alone are not evidence that a check passed.

Status labels used below: **Implemented & Verified** means the documented behavior was exercised by a recorded validation run; **Implemented, Not Verified** means source exists but no current passing validation is recorded; **Implemented Provisionally** means implementation follows choices that still await Product Owner approval; **Partially Implemented** means a required surface or flow is missing; **Not Implemented** means no product implementation was found.

## 2. Repository structure and boundaries

This checkout is **one Git repository** containing independent application projects and project documentation. The backend and frontend each have their own `package.json`, lockfile, TypeScript configuration, dependencies, and scripts. There is no root npm workspace, shared runtime package, or cross-project source import. HTTP JSON is the integration boundary. The documentation is the `taskflow-docs/` directory in this same repository, not a separate Git repository.

```text
repository root/
├── .agents/skills/                 # Installed implementation guidance
├── taskflow-backend/               # Express 5 / TypeScript / Prisma API
├── taskflow-frontend/              # Expo / React Native / Expo Router app
└── taskflow-docs/                  # Product spec, decisions, technical docs
```

The repository has no root `package.json` or root README. Run npm commands from the relevant application directory.

## 3. Product target versus current implementation

| Area | Product target | Current implementation | Mission validation status (2026-12-12) |
|---|---|---|---|
| Authentication | Core registration, login, short-lived access JWTs, rotating opaque refresh tokens, logout, 30-day sessions; no email verification in MVP. | Core auth API and Expo flows exist. Native refresh tokens use SecureStore; access tokens are in memory. Public register/login/refresh routes now have a provisional per-process, per-route IP limiter; OQ-21 remains open. | **Implemented Provisionally.** Rate-limit test passes. Backend unit validation is partly blocked by a missing generated Prisma client; no database or integration tests were run. |
| Categories | Authenticated owner-scoped CRUD, canonical-name uniqueness, search and pagination; no cross-owner visibility. | API, UI, canonicalization function/trigger, and migrations exist. Several implementation details follow recommendations still awaiting approval. | **Implemented Provisionally.** Fourteen category OQs remain open; frontend checks pass, but database behavior was not integration-tested. |
| Tasks and Trash | Task CRUD, status/completion invariant, categories, filters, sorting, pagination, soft delete, Trash, and restore. Due dates are Gregorian DATE-only values; display is Jalali; default timezone is `Asia/Tehran`. | Backend CRUD/filter support, category assignments, and Trash/restore exist. The frontend exposes category and exact/range due-date filters in an expandable panel and serializes those filters. `TaskRow` uses the account timezone when available; it suppresses the overdue label when timezone data is missing. | **Partially Implemented.** Frontend tests cover UI-to-request wiring and timezone boundaries. Database filter semantics remain unverified; quick completion and other task OQs remain open. |
| Dashboard / Feature 04 | `GET /dashboard/summary` and formulas specified in the main product specification. | No Dashboard API route, client, or screen was found. | **Not Implemented.** Feature 04 is not started. |

## 4. Backend architecture

**Stack:** Node.js `>=24`, Express 5, TypeScript, PostgreSQL 16, Prisma 7 with the PostgreSQL adapter, and Zod validation. The app factory is `taskflow-backend/src/app.ts`; the process entry point and graceful shutdown are in `src/server.ts`.

**Module layout:**

```text
taskflow-backend/src/
├── app.ts, server.ts
├── config/                         # Validated environment
├── db/                             # Prisma client and connection check
├── middleware/                     # CORS, auth/rate-limit, not-found, error handling
├── modules/
│   ├── health/                     # Health endpoints
│   ├── auth/                       # Registration, login, refresh, logout, tokens
│   ├── categories/                 # CRUD, search, canonicalization, cursors
│   └── tasks/                      # CRUD, query filters, dates, Trash/restore
└── shared/                         # HTTP error primitives
taskflow-backend/tests/             # Vitest / Supertest tests
```

Routes mounted by `src/app.ts`:

| Prefix | Routes | Authentication |
|---|---|---|
| `/health` | `GET /health`, `GET /health/db` | Public |
| `/api/v1/auth` | `POST /register`, `/login`, `/refresh`, `/logout` | Logout requires an access token; the other three are public |
| `/api/v1/categories` | `GET`, `POST`, `GET /:categoryId`, `PATCH /:categoryId`, `DELETE /:categoryId` | Required |
| `/api/v1` | `GET/POST /tasks`, `GET/PATCH/DELETE /tasks/:taskId`, `GET /trash/tasks`, `POST /trash/tasks/:taskId/restore` | Required |

There is no `/dashboard` route. The frontend communicates with the API over JSON; route-specific request/response types are maintained in each application rather than a shared package. Authenticated categories/tasks requests use `requireAuth`, owner-scoped service/repository operations, and the shared JSON error envelope.

The app also configures CORS, a 1 MB JSON body limit, custom not-found and error handlers, and disables `x-powered-by`. Public registration, login, and refresh currently use a **provisional** in-process fixed-window limiter keyed by Express's resolved request IP (`request.ip`, with a socket-address fallback), with a separate bucket per route: 10 requests per 60 seconds, then `429 TOO_MANY_REQUESTS` with `Retry-After`. It does not lock accounts or use identifier-based limits or shared storage. The threshold and production proxy/distribution behavior are not approved or verified; the application source does not configure Express `trust proxy`, and `OQ-21` remains open. Reuse-related auth audit output is structured logging, not a durable audit store.

## 5. Frontend architecture and navigation

**Stack:** Expo SDK 58, React Native, React, TypeScript, Expo Router, Jest, and React Native Testing Library.

```text
taskflow-frontend/src/
├── app/
│   ├── _layout.tsx                 # Safe area, theme/i18n/auth providers, router stack
│   ├── index.tsx                   # Restoring/authenticated/unauthenticated redirect
│   ├── (auth)/                     # Login and registration
│   └── (app)/                      # Auth-guarded home, categories, tasks, Trash and More
├── components/
│   ├── AppBottomNavigation.tsx     # Four-destination app navigation and contextual create FAB
│   └── ui/                         # Existing Icon plus shared IconButton
├── features/
│   ├── auth/                       # API, state/provider, storage, forms and screens
│   ├── categories/                 # API, hooks, forms, list and components
│   └── tasks/                      # API, hooks, forms, filters, Trash and Jalali helper
├── i18n/                           # Persian and English resources/provider
├── theme/                          # Semantic light/dark tokens and ThemeProvider
└── lib/                            # Shared HTTP client
```

Expo Router routes include `/(auth)/login`, `/(auth)/register`, `/(app)/home`, category list/create/edit, task list/create/edit, `/(app)/tasks/trash`, and the preferences-only `/(app)/more` screen. `ThemeProvider`, `I18nProvider`, and `AuthProvider` remain mounted in the root layout. Screens now consume the active semantic light/dark palette through `useTheme()` / `useThemedStyles()`; four-destination navigation and the contextual create FAB live in the authenticated app shell. The theme and navigation details are documented in [`docs/design-system.md`](../design-system.md).

Persian (`fa`) is the default and uses RTL; English (`en`) uses LTR. Native builds persist the refresh token in SecureStore and keep the access token in memory. Expo Web keeps tokens in memory. Web API calls use same-origin relative paths: Metro proxies `/api/*` and `/health` to `TASKFLOW_API_PROXY_TARGET` (default `http://127.0.0.1:3000`) during development. Static web hosting must supply the same-origin reverse proxy or set `EXPO_PUBLIC_API_BASE_URL` to the public API origin; loopback URLs are ignored on web so the browser does not call the user's own machine. Native development continues to derive the API host from the Metro LAN host, with an explicit public base URL available for tunnels or other hosts. A cold restore refreshes tokens but does not fetch the user's profile; Home can therefore lack the user's display name/email after restart. The approved auth design does not define `/auth/me`; do not add that API without a product-contract decision.

The backend calculates today/overdue using the stored user timezone. The task UI exposes search, status, priority, today, overdue, sorting, category, exact due date, and a due-date range; category/date controls are in an expandable filter panel and serialize `categoryId`, `dueDate`, `dueFrom`, and `dueTo`. The UI validates Gregorian date-only input before querying. `TaskRow` calculates overdue presentation against the authenticated user's timezone; if that timezone is unavailable (including after cold token restoration, which does not restore the profile), the overdue label is suppressed rather than guessed from the device timezone. Frontend request/presentation tests do not verify backend PostgreSQL filter semantics.

## 6. Database and migrations

The Prisma schema is `taskflow-backend/prisma/schema.prisma`. It defines the `User`, `UserSession`, `RefreshToken`, `Category`, `Task`, and `TaskCategory` models, plus task/session/token enums. The migration directory contains six committed migrations:

1. `20261206073126_auth_core`
2. `20261206074000_refresh_token_fk_deferrable`
3. `20261207095629_categories`
4. `20261207095700_categories_canonicalization`
5. `20261207095800_fix_categories_canonicalization_kaf`
6. `20261210090000_tasks`

The migrations establish user/session/refresh-token storage, category canonical-name maintenance and uniqueness, task status/completion and nonblank-title constraints, the task search key and `pg_trgm` index, and same-owner composite foreign keys for task/category assignments. The task migration also creates `task_categories`; its implementation was intentionally delivered with Feature 03.

No Prisma schema or migration was changed during this mission. The comment at the top of `schema.prisma` saying there are no models is stale; the schema itself contains the models above.

## 7. Tests and verification status

The current tree has **36 backend test files** (15 under `tests/unit/`) and **29 frontend Jest test files**. These counts include unit, integration, component, and app tests; they are not coverage percentages, and no coverage configuration was found.

The backend integration setup resolves `TEST_DATABASE_URL` (defaulting to a local `taskflow_test` URL), validates that it uses PostgreSQL on a loopback host with an explicit port, a `_test` database, and the `public` schema, and never inherits the runtime `DATABASE_URL`. Before migrations and every test-data truncation, it verifies the live database, role, schema, loopback server address, and exact `DATABASE_URL`/`TEST_DATABASE_URL` match. Docker Compose provisions `taskflow`, not `taskflow_test`; no dedicated test database was available or live-verified during this mission. The safety-guard tests use mocked probes only. Compatibility with a Docker-published PostgreSQL server is unverified because `inet_server_addr()` may report a non-loopback container address. **No database operation or integration test was run**.

The current harmonization validation used Node.js `24.24.0` and npm `11.21.3` installed under `/tmp/taskflow-runtime`. The frontend checks below were run after the design, navigation and accessibility changes. No database operation, migration or PostgreSQL integration test was run.

| Project/check | Result |
|---|---|
| Frontend `npm test -- --watch=false` | **Passed:** 29 suites / 172 tests. Includes password reveal independence/focus, More preferences, theme recoloring, navigation/FAB destinations, RTL mirroring, and same-origin web API URL resolution. |
| Frontend `npm run typecheck` / `npm run lint` | **Passed** with no lint warnings. |
| Frontend `npm run build` | **Passed:** Expo web export; no native/device build was run. |
| Backend `npm run lint` | **Passed.** |
| Backend focused test-DB safety checks | **Passed:** 3 files / 10 tests (`test-database-connection`, `global-setup-guard`, `test-db-guard`). Probes are mocked; no PostgreSQL connection was made. |
| Backend focused TypeScript checks | **Passed** for `tests/setup/test-database-url.ts` and `tests/unit/global-setup-guard.test.ts` using isolated strict `tsc` invocations. |
| Backend `npm run typecheck` / full `tsc --noEmit` | **Blocked / not green.** `prisma generate` could not download the Prisma schema-engine checksum because the sandbox TLS connection to `binaries.prisma.sh` was unavailable. Direct `tsc --noEmit` remains blocked by the absent ignored generated Prisma client and dependent implicit-`any` diagnostics in application and Prisma-backed test files. Do not treat full backend typecheck/build as passing. |

The Prisma schema, migrations, API contracts and application business logic were not changed. The main product specification remains unchanged and authoritative.

## 8. Open product decisions and implementation limitations

- Authentication: 13 decisions are recorded as decided; `OQ-07`, `08`, `11`, `14`, `15`, `18`, `19`, `21`, `22`, and `23` remain open.
- Categories: all 14 `OQ-CAT-*` questions remain open. Existing code behavior is provisional, not an approval.
- Tasks: all 16 `OQ-TASK-*` questions remain open/provisional. Existing code behavior is provisional, not an approval.
- Profile restore currently restores tokens but not the user profile; the product/API design does not specify a profile-fetch endpoint. The task-row overdue label is therefore suppressed when account timezone data is unavailable.
- A provisional per-process, per-route IP limiter is implemented on public auth routes (10 requests/60 seconds, `429` with `Retry-After`, no account lockout). `OQ-21` remains open: the threshold is not approved, per-identifier limits and shared storage are absent, and proxy/deployment behavior is unverified. A durable security audit store is also absent.
- Frontend category and date filters are present and tested for request serialization; PostgreSQL filter semantics remain unverified because no safe test database was available.
- The frontend uses a centralized purple/indigo light/dark system; exact colors remain provisional pending the unavailable mockup image. Physical device rendering and mockup comparison are not verified.
- Dashboard / Feature 04 is not implemented and must remain out of scope for Feature 03.

Before claiming a feature is verified, record the command(s), tool versions, test database target where applicable, and actual pass/fail output. A source tree or a list of tests is not sufficient.
