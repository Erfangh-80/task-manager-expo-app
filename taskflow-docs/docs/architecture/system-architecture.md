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
| Authentication | Core registration, login, short-lived access JWTs, rotating opaque refresh tokens, logout, 30-day sessions; no email verification in MVP. | Core auth API and Expo flows exist. Native refresh tokens use SecureStore; access tokens are in memory. Registration accepts an optional IANA timezone (frontend prefills `Asia/Tehran`); backend defaults when omitted. Public auth routes use a provisional per-process, per-route IP limiter; OQ-21 remains open. | **Implemented Provisionally.** Backend unit suite passes 36 files / 370 tests; lint, typecheck, and build pass (Prisma engine stub caveat below). Full PostgreSQL tests did not reach test execution because the safety guard could not verify the local `taskflow_test`; no migration/reset was attempted. |
| Categories | Authenticated owner-scoped CRUD, canonical-name uniqueness, search/pagination, distinct active+Trash task counts, read-only category task preview, and explicitly confirmed transactional permanent deletion of all assigned tasks. | API, UI, canonicalization function/trigger, and migrations exist. Category deletion hard-deletes each affected task and all its category links; task DELETE still soft-deletes to Trash and preserves links. | **Implemented; unit/static checks pass.** Backend unit suite passes 36 files / 370 tests; lint/typecheck/build pass (Prisma engine stub caveat below). `OQ-CAT-07/08` are superseded by the latest approved count/preview/delete requirements; remaining OQs are tracked. PostgreSQL integration was not run because the safety guard could not verify `taskflow_test`. |
| Tasks and Trash | Task CRUD, status/completion invariant, categories, filters, sorting, pagination, soft delete, Trash, and restore. Due dates are Gregorian DATE-only values; display is Jalali; default timezone is `Asia/Tehran`. | Backend CRUD/filter support, category assignments, and Trash/restore exist. The frontend exposes category and exact/range due-date filters in an expandable panel and serializes those filters. `TaskRow` uses the account timezone when available; it suppresses the overdue label when timezone data is missing. | **Partially Implemented.** Backend unit suite passes 36 files / 370 tests; lint/typecheck/build pass (Prisma engine stub caveat below). Frontend tests cover UI-to-request wiring and timezone boundaries. PostgreSQL filter semantics remain unverified; quick completion and other task OQs remain open. |
| Dashboard / Feature 04 | Authenticated `GET /dashboard/summary` and formulas specified in the main product specification; date calculations use the authenticated account's stored IANA timezone, defaulting to `Asia/Tehran` when absent/invalid. | Authenticated owner-scoped API, summary repository/service, frontend API/hook, and Dashboard Home screen are implemented. The screen uses real summary/task data, Jalali task rows, loading/error/empty/refresh states, existing navigation/account controls, localization and theme providers. | **Implemented & Verified at mocked HTTP/frontend boundaries.** Feature tests and applicable frontend checks pass; backend static typecheck/build pass with the Prisma engine stub caveat below. PostgreSQL integration is NOT RUN, and native-device/reference-mockup checks are NOT RUN. |
| Settings & localization | Persian default independent of device locale; Persian RTL / English LTR; Jalali display with Gregorian API/storage; `Asia/Tehran` account-timezone default; app-local language and system/light/dark appearance; no profile-edit or server-locale API. | Existing More screen/providers expose language and appearance choices. Native preferences use SecureStore; Expo Web preview keeps them in memory. Registration now includes the optional IANA timezone field, prefilled as `Asia/Tehran`; clearing it leaves the backend default in control. | **Implemented and verified at frontend/backend unit boundaries.** Frontend: 49 suites / 292 tests, typecheck, lint and web export pass. Backend: 36 files / 370 unit tests, lint, typecheck and build pass with the engine stub caveat below. No database migration/reset was performed; PostgreSQL integration and native-device testing remain unverified. |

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
│   ├── dashboard/                  # Authenticated owner-scoped summary endpoint
│   └── tasks/                      # CRUD, query filters, dates, Trash/restore
└── shared/                         # HTTP error primitives
taskflow-backend/tests/             # Vitest / Supertest tests
```

Routes mounted by `src/app.ts`:

| Prefix | Routes | Authentication |
|---|---|---|
| `/health` | `GET /health`, `GET /health/db` | Public |
| `/api/v1/auth` | `POST /register`, `/login`, `/refresh`, `/logout` | Logout requires an access token; the other three are public |
| `/api/v1/categories` | `GET`, `POST`, `GET /:categoryId`, `GET /:categoryId/tasks`, `PATCH /:categoryId`, `DELETE /:categoryId` | Required |
| `/api/v1/dashboard` | `GET /summary` | Required |
| `/api/v1` | `GET/POST /tasks`, `GET/PATCH/DELETE /tasks/:taskId`, `GET /trash/tasks`, `POST /trash/tasks/:taskId/restore` | Required |

The Dashboard endpoint derives its owner only from the authenticated access-token subject. Its repository scopes every query to that owner and active tasks (`deletedAt: null`); the service derives `user_today` using the stored timezone, falling back to `Asia/Tehran` for absent/invalid values, and reuses the task DTO mapper for the limited, ordered today-task list. The frontend communicates with the API over JSON; route-specific request/response types are maintained in each application rather than a shared package. Authenticated categories/tasks/dashboard requests use `requireAuth`, owner-scoped service/repository operations, and the shared JSON error envelope.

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
│   ├── dashboard/                  # Summary API, focus-refresh hook, Dashboard screen
│   └── tasks/                      # API, hooks, forms, filters, Trash and Jalali helper
├── i18n/                           # Persian and English resources/provider
├── theme/                          # Semantic light/dark tokens and ThemeProvider
└── lib/                            # Shared HTTP client
```

Expo Router routes include `/(auth)/login`, `/(auth)/register`, `/(app)/home`, category list/create/edit and `/(app)/categories/[categoryId]/tasks` read-only preview, task list/create/edit, `/(app)/tasks/trash`, and the preferences-only `/(app)/more` screen. `ThemeProvider`, `I18nProvider`, and `AuthProvider` remain mounted in the root layout. Screens now consume the active semantic light/dark palette through `useTheme()` / `useThemedStyles()`; four-destination navigation and the contextual create FAB live in the authenticated app shell. The theme and navigation details are documented in [`docs/design-system.md`](../design-system.md). The Home route now renders `DashboardScreen` through the existing `HomeScreen` re-export; its focus-aware hook requests real summary data through `requestWithAuth` and cancels stale requests on blur. The Dashboard preserves task/category entry and logout controls, and does not accept a client-supplied owner ID or add a profile-fetch endpoint.

Persian (`fa`) is the default regardless of device locale and uses RTL; English (`en`) uses LTR. `I18nProvider` and `ThemeProvider` use the existing app-local preferences store: native locale/appearance preferences are persisted through SecureStore, while the Expo Web preview keeps them in memory. The default locale is Persian and the default appearance mode is `system`; failed preference reads leave those defaults available. There is no backend locale field or locale/preferences API. Native builds persist the refresh token in SecureStore and keep the access token in memory; Expo Web keeps tokens in memory. Web API calls use same-origin relative paths: Metro proxies `/api/*` and `/health` to `TASKFLOW_API_PROXY_TARGET` (default `http://127.0.0.1:3000`) during development. Static web hosting must supply the same-origin reverse proxy or set `EXPO_PUBLIC_API_BASE_URL` to the public API origin; loopback URLs are ignored on web so the browser does not call the user's own machine. Native development continues to derive the API host from the Metro LAN host, with an explicit public base URL available for tunnels or other hosts. A cold restore refreshes tokens and restores the existing `UserDto`; no profile-edit endpoint is added.

The backend calculates task filters and Dashboard today/overdue counts using the authenticated user's stored IANA timezone; absent or invalid values fall back to `Asia/Tehran`. Task due dates remain Gregorian DATE-only values, while task rows display Jalali dates. The task UI exposes search, status, priority, today, overdue, sorting, category, exact due date, and a due-date range; category/date controls are in an expandable filter panel and serialize `categoryId`, `dueDate`, `dueFrom`, and `dueTo`. The UI validates Gregorian date-only input before querying. `TaskRow` calculates overdue presentation against the authenticated user's timezone; if that timezone is unavailable (including after cold token restoration, which does not restore the profile), the overdue label is suppressed rather than guessed from the device timezone. Frontend request/presentation tests do not verify backend PostgreSQL filter semantics; Dashboard HTTP tests use a mocked database boundary and likewise do not verify PostgreSQL behavior.

## 6. Database and migrations

The Prisma schema is `taskflow-backend/prisma/schema.prisma`. It defines the `User`, `UserSession`, `RefreshToken`, `Category`, `Task`, and `TaskCategory` models, plus task/session/token enums. The migration directory contains six committed migrations:

1. `20261206073126_auth_core`
2. `20261206074000_refresh_token_fk_deferrable`
3. `20261207095629_categories`
4. `20261207095700_categories_canonicalization`
5. `20261207095800_fix_categories_canonicalization_kaf`
6. `20261210090000_tasks`

The migrations establish user/session/refresh-token storage, category canonical-name maintenance and uniqueness, task status/completion and nonblank-title constraints, the task search key and `pg_trgm` index, and same-owner composite foreign keys for task/category assignments. The task migration also creates `task_categories`; its implementation was intentionally delivered with Feature 03.

Feature 04 reuses the existing `User.timezone`, task status/date columns, and task DTO; it added no Prisma model or migration. The main product specification remains unchanged and authoritative. The comment at the top of `schema.prisma` saying there are no models is stale; the schema itself contains the models above.

## 7. Tests and verification status

The current tree has **60 backend test files** and **50 frontend test files** (49 in the default Jest run and one separate Web-preset file). These counts include unit, integration, component, and app tests; they are not coverage percentages, and no coverage configuration was found. The current database-independent backend unit run executed **36 files / 370 tests**. The default frontend run executed **49 suites / 292 tests**.

The backend integration setup resolves `TEST_DATABASE_URL` (defaulting to a local `taskflow_test` URL), validates that it uses PostgreSQL on a loopback host with an explicit port, a `_test` database, and the `public` schema, and never inherits the runtime `DATABASE_URL`. Before migrations and every test-data truncation, it verifies the live database, role, schema, loopback server address, and exact `DATABASE_URL`/`TEST_DATABASE_URL` match. The guarded `localhost:5433/taskflow_test` target was unavailable during earlier validation, so PostgreSQL integration tests, migrations, and resets were not run. No database operation occurred. Compatibility with a Docker-published PostgreSQL server remains unverified because `inet_server_addr()` may report a non-loopback container address.

Current frontend validation used Node.js **24.24.0** and npm **10.9.8**. Prisma Client generation/typecheck/build used `PRISMA_SCHEMA_ENGINE_BINARY=/bin/true` and a test-only local `taskflow_test` URL because the sandbox could not reach `binaries.prisma.sh`. The TypeScript checks passed but do not validate a real Prisma engine or live database schema.

| Project/check | Result |
|---|---|
| Frontend `npm test -- --watch=false` | **Passed:** 49 suites / 292 tests. Includes app-local preference persistence/fallback, timezone validation, language direction, Jalali conversion, theme/navigation, and existing feature regressions. |
| Frontend `npm run typecheck` / `npm run lint` | **Passed** with no lint warnings. |
| Frontend `npm run build` | **Passed:** Expo web export; no Android/iOS build or device run was performed. |
| Frontend Web-preset test | **Not run separately.** The standard frontend suite and web export passed. |
| Backend `npm run test:unit` | **Passed:** 36 files / 370 tests, including health, auth schemas, category/task unit coverage, and database-safety tests. |
| Backend `npm run lint` | **Passed.** |
| Backend `npm run typecheck` / `npm run build` | **Passed** with Prisma Client 7.10.1 generated under the schema-engine stub and test-only URL described above; no database connection was made. |
| Backend PostgreSQL integration tests | **Not run:** the guarded test database target was unavailable. No migration, reset, or database modification was performed. |
| Prisma live validation / migration status | **Not run.** The engine stub is not a substitute for a real schema-engine validation. |

Feature 04 adds the Dashboard API and UI specified by the main product contract; this Settings & Localization follow-up changes only the registration client presentation and tests/documentation. It adds no database migration, server locale field, or locale/preferences API. The main product specification remains unchanged and authoritative.

## 8. Open product decisions and implementation limitations

- Authentication: 13 decisions are recorded as decided; `OQ-07`, `08`, `11`, `14`, `15`, `18`, `19`, `21`, `22`, and `23` remain open.
- Categories: 12 OQs remain open; `OQ-CAT-07/08` are superseded by the latest approved cascade/count/preview requirements. Category DELETE is `204` for owned, repeated, missing, and foreign valid IDs; invalid UUID is `400`. Remaining implementation details are provisional, not approvals. PostgreSQL integration was not run because no disposable test database was verified.
- Tasks: all 16 `OQ-TASK-*` questions remain open/provisional. Existing code behavior is provisional, not an approval.
- Cold restore uses the existing read-only `GET /api/v1/auth/me` response to hydrate the current `UserDto`; this does not add profile editing or account settings. If that request fails transiently and timezone data is absent, the task-row overdue label is suppressed rather than guessed from the device timezone.
- A provisional per-process, per-route IP limiter is implemented on public auth routes (10 requests/60 seconds, `429` with `Retry-After`, no account lockout). `OQ-21` remains open: the threshold is not approved, per-identifier limits and shared storage are absent, and proxy/deployment behavior is unverified. A durable security audit store is also absent.
- Frontend category and date filters are present and tested for request serialization; PostgreSQL filter semantics remain unverified because no safe test database was available.
- The frontend uses a centralized purple/indigo light/dark system; exact colors remain provisional pending the unavailable mockup image. Physical device rendering and mockup comparison are not verified.
- Dashboard / Feature 04 is implemented and verified at mocked HTTP/frontend boundaries. PostgreSQL integration and native-device checks were NOT RUN; backend package typecheck/build now pass as static checks with the engine-stub caveat above. Feature 05 source/tests exist; its PostgreSQL concurrency behavior remains unverified. No database migration or reset was performed in this mission.

Before claiming a feature is verified, record the command(s), tool versions, test database target where applicable, and actual pass/fail output. A source tree or a list of tests is not sufficient.
