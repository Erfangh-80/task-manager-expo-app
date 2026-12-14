# Password Change — Technical Design

| Field | Value |
|---|---|
| Feature | `05-password-change` |
| Status | **Source implementation complete; unit/web checks and backend static typecheck/build pass; PostgreSQL integration and native validation pending** |
| Approved requirements | [`specification.md`](specification.md) |
| Product decisions | [`product-decisions.md`](product-decisions.md) |
| Main contract | [`docs/specification.md`](../../specification.md) |
| Architecture | Express 5 / TypeScript / Prisma 7; Expo Router / React Native / TypeScript |
| Database changes | **None planned** — existing password/session/token models and reason enums are sufficient |

> This design extends the existing auth module and frontend. HTTP JSON remains the integration boundary; no new dependency, shared runtime package, session-management endpoint, or Feature 04 change is introduced.

---

## 1. Architecture and request lifecycle

```text
More / Account
    └── Password Change screen
          └── password-change API client
                └── POST /api/v1/auth/password/change
                      ├── requireAuth (verified sub + sid)
                      ├── strict Zod body validation
                      ├── auth service (Argon2id verify/hash)
                      └── Prisma transaction
                            ├── user-scoped auth-operation lock
                            ├── lock user's sessions, then user row
                            ├── update password_hash
                            ├── revoke other sessions + active refresh tokens
                            └── commit atomically
```

Identity is exclusively derived from the verified bearer token. No `userId`, `sessionId`, or confirmation field is accepted from the client. The controller maps typed service outcomes to the approved HTTP contract; the service owns password verification and transaction outcome; repositories own Prisma/raw SQL access.

### 1.1 HTTP route

Add `POST /password/change` to the existing `/api/v1/auth` router. Use the existing JSON content-type middleware, `requireAuth`, `HttpError`, `errorHandler`, Zod conventions, `apiRequest`, and auth state/provider. Apply a separate instance of the existing fixed-window auth limiter after authentication, as provisional defense in depth; it uses the current route-local IP budget and does not create an account lockout. This limiter choice is an engineering assumption under open OQ-21, not an approved product threshold.

Request:

```json
{ "currentPassword": "…", "newPassword": "…" }
```

Success: `204` with no body.

Errors:

- `400 VALIDATION_ERROR`: missing/wrongly typed/too-short/too-long fields, unknown fields, or identical current/new values.
- `400 INVALID_CURRENT_PASSWORD`: supplied current password does not match the hash that is current when the write transaction commits.
- `401 UNAUTHORIZED`: missing/invalid access token or missing authenticated owner/current-session record.
- `429 TOO_MANY_REQUESTS`: existing provisional auth limiter response; not a finalized production policy.
- `500 INTERNAL_SERVER_ERROR`: existing generic envelope; no persistence internals or secrets exposed.

### 1.2 Validation

Use a strict Zod object. Count with `Array.from(value).length`, matching the existing password policy implementation. Do not trim or normalize either password. Enforce the 12–128 code-point range on both fields. Reject exact equality with `VALIDATION_ERROR`; do not expose submitted values in `details`. The UI confirmation input is compared locally and omitted from the request.

---

## 2. Backend design

### 2.1 Files and responsibilities

- `src/modules/auth/auth.schemas.ts`: export a strict `passwordChangeSchema` and input type.
- `src/modules/auth/auth.controller.ts`: authenticated handler; parse body; use `request.auth.userId/sessionId`; map incorrect-current outcome to `HttpError(400, …, "INVALID_CURRENT_PASSWORD")`; send an empty 204.
- `src/modules/auth/auth.routes.ts`: mount the protected endpoint and its independent provisional limiter.
- `src/modules/auth/auth.service.ts`: add `changePassword(userId, sessionId, input)` to the existing service interface. Verify the current hash using the existing password service; hash the replacement with Argon2id; call the repository transaction; return a discriminated outcome without raw secrets.
- `src/modules/auth/auth.repository.ts`: add a narrowly scoped transaction operation that locks, conditionally writes the password hash, and revokes other session/token state atomically.
- Tests: Zod/API seam unit tests under `tests/unit/`; real database behavior under `tests/auth/` using only a verified dedicated `taskflow_test` target.

### 2.2 Password verification and atomic transaction

1. Read the authenticated user's current hash. If the user is missing, map to `401 UNAUTHORIZED`.
2. Verify `currentPassword` with the existing `PasswordService.verify`. A mismatch returns the typed `invalidCurrentPassword` outcome before hashing or opening the write transaction.
3. Hash `newPassword` with the existing `PasswordService.hash`; do not log the input or hash.
4. Start one Prisma `$transaction` using READ COMMITTED. Acquire a transaction-scoped advisory lock for the user before session locks. The lock key is a stable 64-bit hash of the canonical UUID text (`pg_advisory_xact_lock(hashtextextended($1::uuid::text, 0))`); PostgreSQL releases it on commit/rollback.
5. Lock that user's `user_sessions` rows in deterministic `id` order (`SELECT … WHERE user_id = … ORDER BY id FOR UPDATE`). Confirm `sessionId` belongs to the token subject; a missing/mismatched current session is unauthorized. A pre-existing `revoked_at` does not invalidate the still-unexpired access token, consistent with Authentication OQ-20; this operation does not reactivate it.
6. Lock the user row **after** session rows, using the existing `lockUserForUpdate` helper. If its password hash differs from the hash verified in step 2, return `invalidCurrentPassword` without mutation. This compare prevents a concurrent password change/rehash from being overwritten.
7. Update `password_hash` conditionally against the expected old hash; require exactly one affected user row.
8. Mark every other session that is not already revoked with `revoked_at = now()` and `revoked_reason = PASSWORD_CHANGE`. Do not update the current session or overwrite existing revocation reasons.
9. Mark state-active refresh-token rows belonging to other sessions using the existing active-state predicate (`revoked_at IS NULL`, `used_at IS NULL`, `replaced_by_token_id IS NULL`) with `revoked_at = now()` and `revoked_reason = PASSWORD_CHANGE`. Do not revoke/rotate the current session's token.
10. Commit. Any thrown storage/SQL error rolls back the password update and all revocations.

### 2.3 Locking and concurrency

The existing auth design uses row locking (refresh: session → user → token; login: user). Password Change must revoke sessions while preventing a concurrent login/refresh from recreating refresh capability for another session after the transaction commits. Locking all sessions before the user row without serializing new logins/refreshes leaves a race with a newly created session; locking the user before sessions would invert the documented order and can deadlock with refresh.

To address both cases without schema changes, the implementation acquires a user-scoped transaction advisory lock first in **login, refresh, and password change**:

- Login: advisory user lock → user row → create session/token.
- Refresh: discover token owner, then advisory user lock → session row → user row → token row.
- Password change: advisory user lock → all user session rows in deterministic order → user row → update/revoke.
- Logout remains session-row-only; it never waits on the user row, so it can serialize on the session row without introducing the user/session lock cycle.

This preserves existing API behavior while serializing the operations that create, rotate, or revoke refresh capability. Unit tests verify lock acquisition/order. Integration tests cover concurrent refresh/change and login/change outcomes and assert the final invariant: after a successful change commits, no other session has a state-active refresh token. The current session's refresh token remains usable. Those database tests are present but have not run because no verified PostgreSQL target is available. The additional advisory-lock ordering is documented in the Authentication Technical Design and ADR-005.

### 2.4 Persistence and schema

No Prisma model, migration, index, enum, or table change is required. Existing `User.passwordHash`, `UserSession.revokedAt/revokedReason`, `RefreshToken.revokedAt/revokedReason`, and `PASSWORD_CHANGE` enum members provide the required state. Use parameterized Prisma tagged raw SQL only for the row/advisory locks; use Prisma updates for hash/revocation writes where supported.

---

## 3. Frontend design

### 3.1 Navigation and screen

Convert the current More route to a nested Expo Router stack while retaining `/(app)/more` as the same tab destination. Keep the More screen at `more/index.tsx` and add a nested `more/change-password.tsx` route; the existing shell hides the custom bottom bar on nested routes. Add a Change password action to the account section and provide a clear back action through normal router history. Do not add a tab or change the four existing destinations.

The feature screen remains under `src/features/auth/` because it changes an Authentication credential. Keep screen behavior/API/validation separate from the Expo Router wrapper. Use the shared `FormField`, `SubmitButton`, theme tokens/providers, direction helpers, auth API client, and existing icon/password-visibility behavior where appropriate. Add no dependency.

### 3.2 API and state

- Add a typed auth API function for `POST /api/v1/auth/password/change`, passing the current access token through the existing authenticated request helper and returning `void` for 204.
- Do not change the access token, SecureStore refresh token, auth reducer, or AuthProvider state on success or `INVALID_CURRENT_PASSWORD`.
- Keep the three values only in component memory. Send only current/new values; never persist, log, or put passwords in route parameters.
- Use minimal React state: field values, per-field validation errors, request status, and API/network error state. Derive validity and busy/disabled UI rather than storing duplicate flags.
- On success, clear values and show an accessible localized confirmation. On error, keep the form available for correction/retry, show `INVALID_CURRENT_PASSWORD` next to its field, and do not route to login.
- Use existing API/auth semantics: a bearer `401 UNAUTHORIZED` follows the normal auth-client path; the approved `400 INVALID_CURRENT_PASSWORD` does not trigger refresh or logout.

### 3.3 UI, localization, and accessibility

- Add Persian and English strings for the screen title/description, current/new/confirmation labels, helper text, validation errors, visibility labels, submit/loading text, success, generic retry, and the other-session/access-token explanation.
- Preserve default `fa` RTL and English LTR using `textDirectionStyle`, `rowDirectionStyle`, and `inputDirectionStyle` as appropriate. Keep machine-entered password input readable and avoid automatic capitalization/correction.
- Support `textContentType`/`autoComplete` hints for current and new passwords; do not block paste or password managers.
- Include visible field labels, helper text, inline field errors with alert/live semantics, appropriately named show/hide controls, disabled/busy button semantics, and at least the existing minimum touch target.
- Use semantic color tokens through `useThemedStyles`; test light/dark states, contrast and error/success visibility independently.
- Respect safe areas, keyboard avoidance/scrolling, narrow widths, system text scaling, and predictable back navigation. Do not rely on color alone to indicate success or failure.

---

## 4. Test seams and TDD plan

The Product Owner requested tests for business logic, HTTP contracts, authentication/ownership, validation/errors, frontend interactions/states/locales/themes, and integration. These are the confirmed public seams; tests should observe requests, responses, persisted outcomes, and rendered interactions rather than private helper call ordering.

Implement vertical Red → Green → Refactor slices:

1. **Validation seam:** focused Zod tests for missing/unknown fields, Unicode code-point limits, no trimming, and exact equality; then implement only the schema.
2. **HTTP seam:** Supertest tests for 204, mismatch error envelope, validation details, missing/invalid bearer token, and rate-limit envelope; then mount controller/route behavior.
3. **Business/persistence seam:** dedicated-database integration tests for successful password verification, wrong password no-op, current-vs-other session/token revocations, owner isolation, rollback, and stale-hash protection; implement service/repository behavior to satisfy each tracer test.
4. **Concurrency seam:** integration test concurrent other-session refresh and password change; assert the final revocation invariant independent of request order; implement advisory-lock coordination across login/refresh/change.
5. **Frontend API/screen seam:** API-client contract tests and React Native Testing Library tests for navigation, validation, request payload, progress, success, mismatch/server/network errors, auth preservation, fa/en direction, light/dark, and accessible password visibility; implement each behavior incrementally.
6. **Regression seam:** run the full backend/frontend suites and relevant lint/typecheck/build checks; do not weaken or remove prior tests.

Database tests must use the existing verified, loopback-only `taskflow_test` setup. Never point destructive test setup at the development database. If a safe PostgreSQL target is unavailable, report integration tests as not run rather than treating mocks as database verification.

---

## 5. Security and error handling

- Keep the current/new password and Argon2 hash out of logs, errors, response JSON, URLs, analytics, and persistent frontend storage.
- Use the Argon2id service already approved and tested by Authentication; do not implement hashing primitives or add a dependency.
- Derive owner/current session only from verified JWT claims; never accept identity fields in the request.
- Keep all sensitive changes in a single transaction. Preserve current-session and access-token-window requirements.
- Apply the existing error envelope and generic 500 handling; error messages are localized in the client via stable codes, not by rendering raw server messages.
- Use the existing provisional auth limiter as documented in §1.1. It does not resolve OQ-21, does not provide per-account or distributed enforcement, and should not be described as production-hardened.
- No durable audit event is introduced until Authentication OQ-11 is decided. No password value or hash may be recorded as audit context.

---

## 6. Validation plan and status

Required final checks, with versions and exact results recorded after execution:

- Backend on Node.js `>=24`: lint, full unit suite, auth/password-change integration suite against a verified disposable PostgreSQL database, typecheck/build, and Prisma schema validation. No new migration is expected.
- Frontend on Node.js `>=24`: Jest suite, lint, TypeScript typecheck, and Expo web export; review the new route and form in the app shell.
- Native Android/iOS builds and physical-device/password-manager behavior are reported separately; Expo web export is not a native build.
- Re-run relevant Features 01–04 unit/component regressions. Dashboard source/metrics/data flow remain untouched.

**Executed 2026-12-12 with Node.js 24.24.0:**

- Backend lint: passed. Backend focused/full unit suite: **29 files / 266 tests passed**, including schema, HTTP/authentication, service stale-hash/no-op, repository SQL/filters, and route rate-limit seams.
- Frontend lint and TypeScript typecheck: passed. Jest: **39 suites / 239 tests passed**, including actual authenticated-client 204/400 paths, local Unicode/equality/confirmation validation, loading/success/retry, session preservation, locales/themes, accessibility, and nested More navigation.
- Expo web export: passed. The new `/(app)/more/change-password` route was included in the export.
- Feature 01–04 frontend/backend unit regressions ran as part of the full suites; Dashboard implementation and Feature 04 metrics/data flow were not edited.

**Blocked / not run:**

- At the time of this earlier validation, `prisma generate`, Prisma validation, backend package typecheck/build, and generated-client-dependent compilation were blocked because the Prisma schema-engine checksum request to `binaries.prisma.sh` failed during TLS connection setup. The generated client was unavailable then, so direct `tsc --noEmit` reported the missing module and dependent implicit-type errors. A later static-generation/typecheck/build follow-up is recorded below; it does not establish real Prisma schema-engine or PostgreSQL validation. The earlier `TS2345` on the `it.each` callback at `tests/unit/password-change-route.test.ts:101` was fixed by using named table entries; the route suite passed **9/9**. No Prisma model or migration was added.
- The PostgreSQL integration suite now covers success, wrong-current and unchanged-password no-op, authentication, ownership isolation, rollback on token-revocation failure, current/other session effects, and concurrent refresh/login. It was **not run**: the safety-checked test target `localhost:5433/taskflow_test` could not be verified, and the test harness correctly attempted no migration or reset. Docker, `psql`, `pg_isready`, and a PostgreSQL listener were absent.
- Android/iOS native builds and device/password-manager verification were **not run**: `adb`, Android SDK environment variables, and `xcodebuild` were unavailable. Expo web export is not native validation.

### Latest backend lock-fix follow-up (2026-12-12)

- The repository SQL-shape TDD regression was RED because it selected the advisory lock's `void` result directly, then GREEN after changing only the selected expression to `pg_advisory_xact_lock(...) IS NULL`. The reported Prisma error was not reproduced against PostgreSQL in this workspace. The UUID-scoped transaction lock and login/refresh/password-change acquisition order are unchanged.
- At the Feature 05 lock-fix follow-up, backend unit tests passed **32 files / 317 tests**. The latest combined backend unit run, including Feature 06 password recovery and Notifications schemas, passes **37 files / 374 tests**. Backend lint, typecheck, and build pass on Node **22.22.3**, below the declared `>=24` requirement. Static generation/typecheck/build used Prisma Client 7.10.1, `PRISMA_SCHEMA_ENGINE_BINARY=/bin/true`, and a test-only `taskflow_test` URL; these are not real engine or database validation.
- The latest combined frontend validation, including Feature 06 recovery and the current regression suite, passes **55 suites / 305 tests**; frontend lint, typecheck, and Expo web export pass. Checks ran on Node **22.22.3**, below the declared `>=24` requirement. Native/device validation remains unrun.
- PostgreSQL integration was not run: no dedicated `TEST_DATABASE_URL` was configured, so the guarded target was not verified. No migration or reset was attempted. Concurrent refresh/login/password-change behavior against PostgreSQL remains unverified.
- The generated Prisma Client and TypeScript outputs are static-check evidence only; Prisma schema validation and PostgreSQL-backed behavior remain pending. No database operation was performed; native Android/iOS and device/password-manager validation also remain not run.
