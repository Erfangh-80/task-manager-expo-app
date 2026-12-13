# Account Security Management — Technical Design

| Field | Value |
|---|---|
| Feature | `06-account-security-management` |
| Status | **Session-management implementation complete and unit-validated; PostgreSQL integration remains pending; recovery blocked by approved deferral** |
| Requirements | [`specification.md`](specification.md) |
| Product decisions | [`product-decisions.md`](product-decisions.md) |
| Main contract | [`docs/specification.md`](../../specification.md) |
| Architecture | Express 5 / TypeScript / Prisma 7; Expo Router / React Native / TypeScript |
| Database changes | No session schema change; password-reset token persistence is intentionally not designed or migrated. |

> This design implements only approved session management. Password recovery has no delivery service or token lifecycle contract and is deliberately excluded until OQ-AS-01/OQ-AS-02 are decided.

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

---

## 4. TDD seams and validation plan

The Product Owner approved these public seams before tests are authored:

1. **Backend HTTP:** Supertest mounted routes with real signed bearer tokens; assert auth, owner-derived identity, validation, exact response shape/status, 404 privacy, idempotency, and errors.
2. **Backend service:** `createSessionsService` accepts a narrow repository port; test observable outcomes and ownership/revocation decisions with an injected fake repository, not private call ordering.
3. **Backend PostgreSQL:** integration tests exercise actual owner scoping, transaction atomicity, refresh-versus-revoke/revoke-all serialization, revocation reasons, and counts against only the existing safety-verified disposable test database. If that target is unavailable, mark these tests **NOT RUN**; never use an unverified/development database.
4. **Frontend API/screen:** typed API contract tests plus React Native Testing Library screen tests under existing auth/i18n/theme providers. Assert requests, visible loading/empty/error/retry/success states, navigation, current-session sign-out, revoke-all count, Persian/English direction, and light/dark consumption. Do not couple to private hook internals.
5. **Regression:** run the full backend and frontend unit suites, lint, frontend typecheck/export, and any backend checks possible; keep Feature 04 Dashboard code and business logic untouched.

### Executed validation record

Validated on 2026-12-12 with Node `v24.24.0` and npm `10.9.8`:

| Area | Command | Result |
|---|---|---|
| Backend unit tests | `npm exec --yes --package=node@24 -- npm run test:unit` | **32 files, 295 tests passed**, including session HTTP, service, and repository unit seams. |
| Backend lint | `npm exec --yes --package=node@24 -- npm run lint` | Passed. |
| Backend typecheck | `PRISMA_SCHEMA_ENGINE_BINARY=/bin/true DATABASE_URL='postgresql://taskflow:taskflow@127.0.0.1:5432/taskflow_test?schema=public' npm exec --yes --package=node@24 -- npm run typecheck` | Passed; Prisma Client 7.10.1 generated and TypeScript checked. The override is only for generation/typechecking, not database operations. |
| Backend build | `PRISMA_SCHEMA_ENGINE_BINARY=/bin/true DATABASE_URL='postgresql://taskflow:taskflow@127.0.0.1:5432/taskflow_test?schema=public' npm exec --yes --package=node@24 -- npm run build` | Passed; Prisma Client generated and build TypeScript compilation completed. No database operation was performed. |
| Frontend unit tests | `npm exec --yes --package=node@24 -- npm test` | **43 suites, 258 tests passed.** |
| Frontend lint/typecheck | `npm exec --yes --package=node@24 -- npm run lint -- --no-cache`; `npm exec --yes --package=node@24 -- npm run typecheck` | Both passed. |
| Frontend web export | `npm exec --yes --package=node@24 -- npm run build` | Passed; Expo web export completed. This does not validate native/device builds. |

### Blocked/not run

- The non-destructive live safety probe for the dedicated loopback `taskflow_test` target could not connect. The existing guard refused to continue; **no migration, reset, or database integration test was attempted**. PostgreSQL ownership, persisted pagination, transaction atomicity, and refresh/revoke concurrency therefore remain unverified at the database seam.
- Ordinary Prisma CLI engine acquisition previously failed on a TLS disconnect from `binaries.prisma.sh`. Prisma Client generation/typechecking/build succeeded with the local `/bin/true` schema-engine override, but that override is not valid evidence for migrations or database operations.
- Password-reset endpoint/UI/token tests are not authored until OQ-AS-01/OQ-AS-02 are resolved; no partial behavior is treated as implemented.
- Native/device checks are distinct from Expo web export and were not run. Feature 04 Dashboard metrics, data flow, and business logic were not changed.
