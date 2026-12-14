# Feature 04 — Dashboard / Home

**Status:** Implemented with the validation boundaries below. Backend HTTP behavior and the frontend/API seam are verified with automated tests. The latest backend typecheck/build pass used the Prisma schema-engine stub and does not validate a real Prisma engine or database. PostgreSQL integration and native-device/mockup comparison remain unverified as recorded in §5.

## 1. Authoritative requirements

Source of truth: [`docs/specification.md`](../../specification.md), §2.6 and §5. Feature 03 technical details are reused only where they do not conflict with that product contract.

The authenticated endpoint is `GET /api/v1/dashboard/summary` (the product table's `/dashboard/summary` under the `/api/v1` prefix). It accepts no owner identifier from the client. The authenticated access-token subject is the only source of `userId`.

`user_today` is computed on the server from the account's stored IANA timezone (`Asia/Tehran` when the stored value is absent/invalid), never from server or device local time. Task dates remain Gregorian PostgreSQL `DATE` values / API `YYYY-MM-DD`; no timezone conversion is applied to stored due dates. All formulas exclude soft-deleted tasks.

| Response field | Required formula |
|---|---|
| `total` | All active tasks |
| `completed` | Active tasks with status `DONE` |
| `pending` | Active tasks with status `TODO` or `IN_PROGRESS` |
| `today` | Pending active tasks whose `dueDate` equals `user_today` |
| `overdue` | Pending active tasks whose `dueDate` is before `user_today` |
| `todayTasks` | Same filter as `today`, priority descending then creation time ascending, maximum 20; a stable ID tie-breaker may follow those specified keys |

The response shape is `{ total, completed, pending, today, overdue, todayTasks }`. `todayTasks` reuses the existing task DTO. Required invariants are `total = completed + pending`, `today + overdue <= pending`, and `todayTasks.length <= today`; Trash contributes nothing.

## 2. Existing implementation comparison

Before this feature, the authenticated `/(app)/home` route rendered the static `HomeScreen` with task/category entry cards and account controls. No Dashboard endpoint, API client, data hook, summary cards, or Dashboard task section existed. The app already supplies `requireAuth`, `requestWithAuth`, task DTO mapping, a timezone/date helper, Jalali task-date presentation, `TaskRow`, Persian-default/RTL and English/LTR providers, semantic light/dark theme tokens, bottom navigation, and More-screen language/theme/sign-out preferences. The visual mockup was not found; the existing palette remains provisional and is the only approved visual baseline for this implementation.

## 3. Dashboard interaction requirements

- Replace the static Home content with real summary data from the authenticated endpoint. Do not fabricate task/count data; this feature adds no profile endpoint.
- Use the current authenticated state for an optional display-name greeting. The existing read-only `GET /api/v1/auth/me` hydrates profile fields after cold token restoration; use a generic greeting if those fields remain unavailable.
- Present all five returned counts and the server-provided `todayTasks` list. Task rows use the existing task/Jalali presentation and open the existing task detail route. Existing task/category entry points remain available through the dashboard and/or app navigation.
- Support initial loading, initial error with retry, no-task and no-today-task empty states, pull-to-refresh, and a refresh error that preserves already loaded data.
- Keep Persian as the default with RTL layout; English remains LTR. Consume semantic light/dark tokens and preserve safe-area, touch-target, accessibility-label, and pressed-state conventions.
- Preserve existing task, authentication, navigation, locale, theme, and sign-out behavior. No chart, speculative widget, new profile API, migration, model change, cache, dependency, or Feature 05 work is in scope.

## 4. Test seams and acceptance criteria

The user confirmed these seams before test authoring:

1. **Backend HTTP seam:** exercise the mounted authenticated route with the database treated as an external boundary. Cover missing authentication, owner derived exclusively from the access token even if a `userId` query value is supplied, stored-timezone date boundaries, count formulas, active-only filtering, today-task ordering/limit, DTO shape, and errors. PostgreSQL integration remains not run until a dedicated test database is configured and verified.
2. **Frontend screen/API seam:** exercise the Dashboard through the existing authenticated-request API boundary and screen. Cover request path/authenticated client use, loading/data/empty/error/refresh behavior, task/category/detail navigation, Persian RTL/English LTR, and light/dark theme consumption.

Feature acceptance requires the product formulas and invariants above, no client-controlled owner scope, and no regression to Feature 03 or auth. Validation records must distinguish executed checks from blocked or not-run database/device checks.

## 5. Implementation and validation record

### Implemented

- The backend mounts authenticated `GET /api/v1/dashboard/summary`. It derives the owner only from `request.auth.userId`, looks up that user's stored timezone, applies `Asia/Tehran` for a missing or invalid IANA zone, and calculates the date without using server/device-local time.
- The repository scopes every count/list query to that owner and `deletedAt: null`; it counts active status groups, pending tasks due today and before today, and returns up to 20 pending due-today task DTOs ordered by priority descending, creation time ascending, then stable ID.
- The frontend now calls the endpoint through the existing authenticated API client. The focus-aware hook supports abort/cancel, loading and refresh states, retries, and preserving loaded data after refresh errors. The Dashboard replaces the static Home content and retains task/category/detail navigation, account/logout controls, Jalali task-row rendering, Persian RTL and English LTR, and semantic light/dark styling. Cold token restoration fetches the existing read-only `GET /api/v1/auth/me` user profile; a generic greeting is used if profile fields are unavailable. This feature added no profile endpoint or profile-editing API.
- English and Persian Dashboard resources were added. No schema/model/migration, dependency, cache, or task/auth contract change was needed. The reference mockup was not found, so exact visual matching is not claimed.

### Executed validation

Runtime: Node.js `24.24.0`, npm `11.21.3` from `/tmp/taskflow-runtime`.

| Project/check | Result |
|---|---|
| Frontend `npm test -- --runInBand` | **Passed on 2026-12-12:** 39 suites / 239 tests in the full cross-feature suite, including Dashboard API/screen behavior and auth/session-state regressions. |
| Frontend `npm run typecheck` | **Passed on 2026-12-12:** `tsc --noEmit`. |
| Frontend `npm run lint` | **Passed on 2026-12-12:** Expo lint, no reported warnings. |
| Frontend `npm run build` | **Passed on 2026-12-12:** Expo web export, including the Feature 05 nested route. This is not a native/device build. |
| Backend full unit suite (`vitest run --config vitest.unit.config.mts`) | **Passed on 2026-12-12 with Node 24.24.0:** 29 files / 266 tests, including the Dashboard route suite and health checks. This supersedes the earlier partial run below. |
| Backend `npm run test:unit -- tests/unit/dashboard-route.test.ts tests/unit/task-dates.test.ts tests/unit/tasks-service-filters.test.ts` | **Passed:** 3 files / 25 tests after the timezone-default refactor. Covers missing auth, token-derived owner despite a conflicting query `userId`, stored-timezone date boundary, absent/invalid timezone fallback, count invariants and active-only filters, DTO/order/20-row query limit, and sanitized error response. |
| Backend `npm run lint` | **Passed on 2026-12-12:** ESLint. |

### Latest repository-wide regression

- Checks ran on Node.js **22.22.3** and npm **10.9.8**, below both projects' declared Node `>=24` requirement.
- Frontend Jest passed **55 suites / 305 tests**; frontend typecheck, lint, and Expo web export passed.
- Backend database-independent unit tests passed **37 files / 374 tests**; lint, typecheck, and build passed. Prisma Client generation/typecheck/build used `PRISMA_SCHEMA_ENGINE_BINARY=/bin/true` and a test-only URL; these are static/unit checks, not real Prisma-engine or database validation.
- No dedicated `TEST_DATABASE_URL` was configured, so the guarded PostgreSQL target was not verified; no integration tests, migrations, resets, or database operations were run.

### Blocked / NOT RUN

- **Prisma live validation/migration status: NOT RUN.** The schema-engine stub used for static checks is not a real Prisma engine and does not validate a live schema.
- **PostgreSQL integration: NOT RUN.** Dashboard backend tests use the agreed mocked database boundary; database-backed behavior remains unverified.
- **Native/device validation and reference-mockup comparison: NOT RUN.** The mockup was not present; visual matching and physical-device behavior are not claimed.

### Completion checklist

- [x] Extract authoritative requirements and compare against the current implementation.
- [x] Confirm test seams before writing tests.
- [x] Red → Green → Refactor for backend and frontend behavior.
- [x] Run focused tests and all applicable frontend checks; record partial/blocked backend validation above.
- [x] Update architecture/module documentation and final verification status.
