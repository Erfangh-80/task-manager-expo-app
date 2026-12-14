# Account Security Management — Technical Design

| Field | Value |
|---|---|
| Feature | `06-account-security-management` |
| Status | **Session management and password recovery implemented; unit/frontend validation complete; PostgreSQL integration remains pending guarded-target verification** |
| Requirements | [`specification.md`](specification.md) |
| Product decisions | [`product-decisions.md`](product-decisions.md) |
| Main contract | [`docs/specification.md`](../../specification.md) |
| Architecture | Express 5 / TypeScript / Prisma 7; Expo Router / React Native / TypeScript |
| Database changes | Adds `password_reset_tokens` and a guarded Prisma migration; existing session/refresh schema is unchanged. |

> Feature 06 implements the approved session-management and password-recovery slices. Password recovery remains outside core Feature 01 Authentication and Feature 05 Password Change; OQ-AS-01/OQ-AS-02 approvals supersede the earlier Feature 06 deferral.

---

## 1. Request lifecycle and module boundaries

```text
More → Account → Sessions
  → typed session API / AuthProvider.requestWithAuth
    → GET /api/v1/sessions
    → DELETE /api/v1/sessions/:sessionId
    → POST /api/v1/sessions/revoke-all
      → requireAuth (verified sub + sid)
      → Zod path/query validation
      → sessions controller/service
      → owner-scoped repository queries and transactions
      → approved session DTO / shared error envelope
```

Backend module: `taskflow-backend/src/modules/sessions/`, mounted at `/api/v1`. Routes are protected with the existing `requireAuth`; the controller passes only verified `request.auth.userId` and `request.auth.sessionId` to the service. User IDs and current-session IDs are never accepted from the client.

Frontend routes: `/(app)/more/sessions`; UI remains within the existing More/account stack and does not add a bottom-tab destination. The feature screen uses the existing AuthProvider, API client, locale/direction helpers, theme tokens, `ConfirmDialog`, `FormError`, and `SubmitButton` patterns.

---

## 2. Backend design

### 2.1 Validation and DTOs

- Query schema: `status` enum default `active`; positive integer `limit` default 20 capped at 50; optional opaque `cursor`.
- Path schema: valid UUID `sessionId`.
- Session DTO exposes only `id`, `isCurrent`, derived `status`, timestamps, revocation fields, and the documented nullable device fields. It omits `userId`, IP fields, user agent, refresh tokens/hashes, and persistence objects.
- Session-list reads always predicate on verified `userId`. Current status is computed by comparing each row ID to verified `sid`.
- Invalid query/path values use `400 VALIDATION_ERROR`. Missing or foreign session targets map to the same `404 NOT_FOUND`.

### 2.2 Cursor and ordering

Use deterministic descending `lastSeenAt`, then descending `id` ordering. Encode the keyset boundary as an opaque versioned base64url cursor containing only the last returned row's `lastSeenAt` and `id`; validate and decode it server-side. The cursor is not an authorization token and never carries an owner ID. Query the selected status predicate plus the keyset predicate, request `limit + 1` rows, return at most `limit`, and emit a cursor from the last returned row only when an extra row exists. The API does not promise snapshot isolation across separate page requests if `lastSeenAt` changes concurrently.

### 2.3 Individual session revocation

Within one transaction:

1. Lock the target session by both `id` and verified `userId`; a missing/foreign row returns `NOT_FOUND` with no mutation.
2. If the target is the verified current `sid`, apply the existing logout semantics (`LOGOUT`). Otherwise, if it is not already revoked, record `REVOKE`; explicit DELETE applies even when the row is time-expired.
3. Revoke any state-active refresh-token rows for the target session with the matching reason; do not overwrite pre-existing session revocation metadata.
4. Commit before returning `204`.

An already-revoked owned session is an idempotent `204`; the session's original revocation reason is preserved. A current-session success clears SecureStore and in-memory auth on the client, then the existing authenticated-route guard redirects to sign-in. Access JWT validation remains stateless, so an existing access token stays valid until its original `exp`.

### 2.4 Revoke-all transaction and concurrency

Use the existing user-scoped PostgreSQL transaction advisory lock (`lockAuthOperation`) before locking all owner sessions in deterministic ID order (`lockUserSessions`). This is the same serialization point used by login, refresh, and Feature 05 password change, so an in-flight login/refresh cannot create renewable capability after revoke-all commits. Logout/individual revoke remain session-row operations; they do not wait on the advisory lock and therefore do not introduce a lock cycle.

Within the transaction:

1. Acquire the owner advisory lock.
2. Lock owner sessions in ascending ID order.
3. Select rows other than verified `sid` where `revokedAt IS NULL` and `expiresAt > now()`.
4. Set those sessions to `revokedAt = now()` and `revokedReason = REVOKE_ALL` without overwriting prior reasons.
5. Revoke matching state-active refresh-token rows for those session IDs with `REVOKE_ALL`.
6. Commit and return the number of session rows transitioned, not the number of refresh-token rows.

Expiry alone is still derived from `expiresAt`; the operation does not mark expired rows `EXPIRED`. A user explicitly deleting an expired row is a separate `REVOKE` event. Existing access tokens remain valid through their individual `exp`.

### 2.5 Error handling and security

- Use the standard JSON error envelope and generic unexpected-error response.
- Never reveal whether a foreign session ID exists.
- Never send or log access/refresh tokens, password values/hashes, IP/user-agent data, or full request bodies.
- No user data is included in URLs except the target session UUID required by the approved route.
- No new audit table, production rate-limit policy, or token revocation mechanism is introduced. OQ-11 and OQ-21 remain open.

### 2.6 Password recovery backend

**Module and route flow:** `POST /api/v1/auth/password/reset/request` and `/confirm` are mounted in the existing auth router with independent per-IP auth limits. Strict Zod schemas accept `{ email }` and `{ token, newPassword }`; no client-supplied user/session identity is accepted. Request syntax failures use the shared `400 VALIDATION_ERROR` envelope. Confirmation success is an empty `204`; invalid, expired, consumed, invalidated, or unknown token values use one `400 INVALID_PASSWORD_RESET_TOKEN` envelope.

**Token persistence:** `PasswordResetToken` maps to `password_reset_tokens` with a cascading user FK, unique SHA-256 digest, creation/expiry timestamps, and nullable used/invalidation timestamps. `generatePasswordResetToken()` produces 32 random bytes encoded as base64url (43 characters). Only `hashPasswordResetToken(raw)` is sent to the repository. A PostgreSQL partial unique index on `user_id` where both `used_at` and `invalidated_at` are null enforces at most one unused token, including for out-of-band writers. Migration: `prisma/migrations/20261212120000_password_reset_tokens/`.

**Request processing and enumeration resistance:** The controller validates first, then schedules service work without awaiting the account lookup or email. Every syntactically valid address immediately receives exactly `202 { "message": "If an account exists for that email address, a reset link will be sent." }`. Background processing canonicalizes the address, issues a token only for an active user, and contains generic processing-failure audit events without user/token/provider error details. Issuance runs in a READ COMMITTED transaction under `lockAuthOperation(userId)`, locks the user row, invalidates all earlier unused tokens, then inserts the replacement. The partial unique index is a second-line invariant. Nodemailer delivery starts after persistence and never delays or changes the public response.

**Confirmation transaction and concurrency:** The service hashes the submitted token and resolves its owner before running Argon2id. The repository then acquires the same user advisory lock as login, refresh, and password change; locks user sessions in deterministic ID order; locks/rechecks the active user; conditionally consumes the unexpired unused token; conditionally updates the password hash; invalidates any remaining unused tokens; revokes every unrevoked session and state-active refresh-token row with `PASSWORD_RESET`; and commits once. Any failure rolls back token use, password mutation, and revocations. The advisory lock plus conditional token update permits at most one concurrent success. A login/refresh that wins the lock first is subsequently revoked by reset; one that follows reset cannot create renewable refresh capability. Existing stateless access JWTs stay valid until their original `exp` (maximum 15 minutes).

**Environment and email:** `AUTH_PASSWORD_RESET_TOKEN_TTL` defaults to `30m`, parses integer `s|m|h`, and is bounded to 60–86,400 seconds. `AUTH_PASSWORD_RESET_URL` defaults to `taskflow://password-reset-confirm`; configured bases may use `http`, `https`, or `taskflow` and cannot include credentials/fragments. Provider-neutral settings are `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, optional paired `SMTP_AUTH_USER`/`SMTP_AUTH_PASSWORD`, `SMTP_FROM_EMAIL`, and `SMTP_FROM_NAME`. Production requires an SMTP host and sender address; no provider or credential is selected in code. The Nodemailer adapter emits escaped HTML plus equivalent plain text and reports only generic delivery failures. Tests inject a fake sender and need neither credentials nor an SMTP server.

---

## 3. Frontend design

### 3.1 API and state

Create a typed session API for list, single revoke, and revoke-all using `requestWithAuth`. Query status/limit/cursor only; cursor is opaque to the client. Use `AbortController` and/or monotonically increasing request IDs to prevent stale response updates when the route blurs, status changes, or a refresh supersedes a request. Preserve existing rows on refresh failure. Load-more errors preserve current rows and expose a retry action.

The screen supports the approved `active`, `revoked`, and `all` filters; active is the initial filter. Use a virtualized `FlatList`, stable callbacks, and no data fetch inside row items. The list can refresh and request the next opaque cursor page. Display only response-provided device fields and localized status/reason/date text.

### 3.2 Actions

- Individual session removal requires a specific confirmation. A non-current success refreshes the current filter and shows success feedback.
- If `isCurrent` is true, the confirmation names this device; after a successful 204, clear the local auth state (SecureStore refresh token and in-memory access/user/session) and let the authenticated route guard return to sign-in. Do not make a second server logout request.
- Revoke-all requires confirmation that the current session is retained. On success, show localized feedback using the returned `revokedCount`, retain current authentication, and refresh the active list.
- Busy/disabled state is per action and prevents duplicate submissions. Errors include a retry path and do not clear auth except through the normal authenticated-client 401 behavior.

### 3.3 Accessibility, locale, and theme

- Persian is default and RTL; English is LTR. Use visible labels and semantic direction helpers.
- Use existing light/dark semantic theme tokens; do not hardcode per-screen colors.
- Use accessible labels, roles, selected/busy/disabled states, confirmation focus behavior, alert/live-region feedback, and at least the existing 48dp touch target.
- Keep safe areas and predictable nested-stack back behavior; support system text scaling and avoid truncating device labels or error messages.
- Session list items and pagination remain operable by touch and keyboard; color is never the only status indicator.

### 3.4 Password-recovery screens and navigation

- Login exposes `/(auth)/password-reset`; the request screen trims surrounding whitespace and sends only the email to the public request endpoint. The backend canonicalizes the lookup address. A `202` response displays the same generic confirmation and clears the email field. Network/rate-limit failures retain the address and offer retry.
- The app scheme is already `taskflow`. The default emailed link `taskflow://password-reset-confirm?token=…` resolves to the Expo Router `password-reset-confirm` route. The token is held only as route input, is never rendered/logged, and a missing token displays a localized path to request a replacement link.
- Confirmation fields use password-manager `new-password` autofill, paste, secure entry with accessible visibility toggles, exact confirmation matching, and `Array.from(value).length` policy parity (12–128 Unicode code points without trimming/normalizing).
- Invalid token responses use one localized message and link back to request. Network/other transient failures keep both entered values. On `204`, both password fields are cleared, `AuthProvider.clearLocalSession()` erases SecureStore and in-memory auth, then navigation replaces the route with sign-in and a localized success notice. Recovery routes remain reachable when an older local session is active, so an email link still works in that state.
- Both screens reuse `AuthScreen`, `FormField`, `FormError`, and `SubmitButton`, semantic theme tokens, Persian-first direction helpers, safe-area padding, keyboard-aware scrolling, visible busy state, alert/live-region errors, labels/hints, and touch targets.

---

## 4. TDD seams and validation plan

The Product Owner approved these public seams before tests were authored:

1. **Backend HTTP:** Supertest mounted routes with real signed bearer tokens; assert auth, owner-derived identity, validation, exact response shape/status, 404 privacy, idempotency, and errors. Password-reset route tests assert the exact generic 202 response, empty 204, shared invalid-token code, and asynchronous request behavior.
2. **Backend service:** `createSessionsService` accepts a narrow repository port; test observable outcomes and ownership/revocation decisions with an injected fake repository, not private call ordering. Recovery service/token/email modules use injected repository/password/audit/mail sender ports and tests cover unknown/inactive accounts, hash-only persistence input, TTL, token state, races, delivery failures, templates, and secret-safe outcomes.
3. **Backend PostgreSQL:** integration tests exercise actual owner scoping, token replacement/hash-at-rest, session/refresh revocation, transaction rollback, same-token confirmation races, and login/refresh serialization against only the existing safety-verified disposable test database. If that target is unavailable, mark these tests **NOT RUN**; never use an unverified/development database.
4. **Frontend API/screen:** typed recovery API contract tests plus React Native Testing Library rendered request/confirmation and Expo Router tests under auth/i18n/theme providers. Assert request payloads, generic confirmation, retry behavior, link token resolution without rendering, field validation/clearing, local-auth clearing, sign-in navigation, Persian/English direction, light/dark themes, safe-area layout, labels, alerts, visibility controls, and touch targets. Do not couple to private hook internals.
5. **Regression:** run the full backend and frontend unit suites, lint, TypeScript checks, backend build, and frontend export; keep Feature 04 Dashboard code and business logic untouched.

### Executed validation record

Validated on 2026-12-12 with Node `v24.24.0` and npm `10.9.8`:

| Area | Command | Result |
|---|---|---|
| Backend unit tests | `npm exec --yes --package=node@24 -- npm run test:unit` | **36 files, 369 tests passed**, including password-reset service, token, email, environment, and mounted-route unit tests. This unit-only command does not invoke the PostgreSQL integration suite. |
| Backend lint | `npm exec --yes --package=node@24 -- npm run lint` | Passed. |
| Backend typecheck | `PRISMA_SCHEMA_ENGINE_BINARY=/bin/true DATABASE_URL='postgresql://taskflow:taskflow@127.0.0.1:5432/taskflow_test?schema=public' npm exec --yes --package=node@24 -- npm run typecheck` | Passed; Prisma Client 7.10.1 generated and TypeScript checked, including the authored integration test file. The override/dummy URL are only for generation/typechecking; no DB connection or migration was performed. |
| Backend build | `PRISMA_SCHEMA_ENGINE_BINARY=/bin/true DATABASE_URL='postgresql://taskflow:taskflow@127.0.0.1:5432/taskflow_test?schema=public' npm exec --yes --package=node@24 -- npm run build` | Passed; Prisma Client generated and build TypeScript compilation completed. No database operation was performed. |
| Frontend unit tests | `npm exec --yes --package=node@24 -- npm test` | **47 suites, 276 tests passed**, including password-reset API, rendered screens (9 tests), and Expo Router navigation (3 tests). |
| Frontend lint/typecheck | `npm exec --yes --package=node@24 -- npm run lint -- --no-cache`; `npm exec --yes --package=node@24 -- npm run typecheck` | Both passed. |
| Frontend web export | `npm exec --yes --package=node@24 -- npm run build` | Passed; Expo web export included both reset routes. This does not validate native/device builds. |

### Latest cross-feature regression (2026-12-12)

This repository-wide run supersedes the earlier suite totals above for current status. Checks ran on Node.js **22.22.3**, below both projects' declared `>=24` requirement. Frontend Jest passed **55 suites / 305 tests**, with typecheck, lint, and Expo web export passing. Backend database-independent unit tests passed **37 files / 374 tests**, with lint/typecheck/build passing under `PRISMA_SCHEMA_ENGINE_BINARY=/bin/true` and a test-only URL; this is not real Prisma-engine or database validation. No dedicated `TEST_DATABASE_URL` was configured, so the guarded PostgreSQL target was not verified and no integration test, migration, reset, or other database operation was run. Native-device behavior remains unverified.

### Blocked/not run

- The non-destructive live safety probe for the dedicated `taskflow_test` target at `localhost:5433` could not verify PostgreSQL. The existing guard refused to continue; **no migration, reset, or database integration test was attempted**. PostgreSQL token persistence/replacement, transaction rollback, and reset/login/refresh concurrency therefore remain unverified at the database seam.
- Ordinary Prisma CLI engine acquisition previously failed on a TLS disconnect from `binaries.prisma.sh`. Prisma Client generation/typechecking/build succeeded with the local `/bin/true` schema-engine override, but that override is not valid evidence for Prisma schema-engine validation, migrations, or database operations.
- Password-reset database scenarios are authored in `taskflow-backend/tests/auth/password-reset.test.ts` but intentionally **NOT RUN** until the guarded disposable test target is live-verified. Do not bypass the guard or point tests at a development database.
- Native/device checks are distinct from Expo web export and were not run. Feature 04 Dashboard metrics, data flow, and business logic were not changed.
