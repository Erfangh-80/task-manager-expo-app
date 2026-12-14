# Account Security Management — Feature 06

| Field | Value |
|---|---|
| Feature | `06-account-security-management` |
| Status | **Session management and password recovery implemented; unit/rendered validation recorded in the Technical Design; guarded PostgreSQL integration is not run because its live target could not be verified** |
| Product source of truth | [`docs/specification.md`](../../specification.md) |
| Authentication dependency | [`../01-authentication/specification.md`](../01-authentication/specification.md) |
| Product decisions | [`product-decisions.md`](product-decisions.md) |
| Technical design | [`technical-design.md`](technical-design.md) |
| Decision owner | Product Owner |
| Scope | Authenticated session listing, individual revocation, revoke-all, and the approved email-based password-recovery lifecycle and UI. |

> **Authority and status.** The main specification and the Feature 01 authentication decisions remain authoritative. This document records Feature 06 behavior. The Product Owner's 2026-12-12 approval of recovery delivery and token lifecycle supersedes the earlier explicit deferral in this feature's decision log. Recovery uses provider-neutral SMTP configuration and the existing app link scheme; no SMTP provider or credential is selected by the decision.
>
> **Acceptance tracking.** A checked criterion requires executed evidence at its required test seam. Database-backed results and native-device checks must not be inferred from unit tests or a web export. See the Technical Design for current validation results and blockers.

---

## 1. User stories and goals

### 1.1 Advanced session management

**US-ASM-01 — Review my sessions.** As a signed-in user, I want to review active, revoked, and expired sessions for my account, identify the current session, and see only metadata TaskFlow actually has so I can understand where my account is signed in.

**US-ASM-02 — Revoke a session.** As a signed-in user, I want to revoke a selected session so its refresh capability can no longer renew access; if I revoke this device, the app signs me out locally.

**US-ASM-03 — Revoke other sessions.** As a signed-in user, I want to revoke every other active session while retaining the current one.

### 1.2 Password recovery

**US-PWR-01 — Request a reset link.** As a user who cannot sign in, I can submit my email and see the same confirmation whether or not an account exists, so I can recover access without exposing account membership.

**US-PWR-02 — Set a new password from a link.** As a user with a valid reset link, I can enter and confirm a compliant new password; a successful reset consumes the link, signs out all sessions, and returns me to sign-in.

---

## 2. Scope

### 2.1 Approved and in scope: session management

- Bearer-authenticated `GET /api/v1/sessions` with the approved status filter and opaque cursor pagination.
- Bearer-authenticated `DELETE /api/v1/sessions/:sessionId`, with owner isolation, the approved idempotent outcomes below, current-session logout semantics, and local token clearing when the current session is deleted.
- Bearer-authenticated `POST /api/v1/sessions/revoke-all`, excluding the current session and returning the number of active session rows transitioned.
- A nested More → Account → Sessions screen with status filters, pagination, session metadata, individual revocation and a confirmed revoke-all action.
- Loading, empty, error, retry, refreshing, pagination, confirmation, success, and failure feedback.
- Persian-first RTL, English LTR, light/dark themes, accessible labels and states, touch targets, and safe-area/keyboard-compatible navigation.
- Server-side ownership checks from verified access-token claims. The client never supplies an owner ID.

### 2.2 Approved and in scope: password recovery

- `POST /api/v1/auth/password/reset/request` accepts `{ email }` without authentication. Every syntactically valid address receives `202` with the same generic JSON response, independent of account existence or active status. Only an active account receives an email. Delivery is scheduled asynchronously and failure does not change the public response.
- `POST /api/v1/auth/password/reset/confirm` accepts `{ token, newPassword }` without authentication. Success returns `204 No Content`; invalid, expired, already-used, invalidated, and unknown tokens share `400 INVALID_PASSWORD_RESET_TOKEN`. Schema failures use `400 VALIDATION_ERROR`.
- Tokens contain 256 bits of cryptographically secure randomness. Persist only SHA-256 token hashes; never store, log, or return the raw token except as the emailed link and the submitted confirmation value.
- Token TTL defaults to 30 minutes and is configurable using `AUTH_PASSWORD_RESET_TOKEN_TTL` from 1 minute through 24 hours. A new request invalidates every previous unused token for that user; at most one unused token remains valid. Confirmation is single-use.
- Reset URL is built from `AUTH_PASSWORD_RESET_URL` (default `taskflow://password-reset-confirm`); the request screen is `/(auth)/password-reset` and the confirmation route is `/(auth)/password-reset-confirm`. Production may configure its own HTTPS app/web association. SMTP host/port/TLS/auth/sender configuration is environment-driven. Nodemailer sends both HTML and plain-text templates; no provider or credential is hardcoded.
- Password validation is the existing 12–128 Unicode-code-point policy; password values are not trimmed or normalized.
- Token consumption, password-hash update, invalidation of other unused reset tokens, and revocation of all sessions plus state-active refresh-token capability with `PASSWORD_RESET` commit atomically under the existing user auth-operation lock. Already-issued access tokens remain valid until their original expiration (maximum 15 minutes); the user signs in again when refresh fails or the token expires.
- The unauthenticated Expo auth flow provides email request, generic confirmation, deep-link handling, new-password/confirmation entry, localized errors/success navigation, and a return path to sign-in. Persian remains default RTL, English LTR, and both themes use existing semantic tokens.

### 2.3 Out of scope

- Password-change behavior (Feature 05), account/profile mutation, email changes, account deactivation, MFA, admin session controls, and a durable audit subsystem.
- Any change to Feature 04 Dashboard formulas, metrics, data flow, UI business logic, or backend queries.
- Any change to task/category behavior, schemas, or navigation beyond adding the nested account-security route.
- Access-token revocation before its approved `exp`.
- IP address, user-agent, refresh-token details, or other session/device metadata not present in the approved response contract.

---

## 3. Approved session-management behavior

### 3.1 Authentication and ownership

- Every session endpoint requires a valid, unexpired bearer access token.
- The server derives the account owner from verified `sub` and the current session from verified `sid` claims. It never trusts request body/query owner or current-session fields.
- Every read and write is owner-scoped in the database. A valid session ID belonging to another account is indistinguishable from a missing session and returns `404 NOT_FOUND`.
- An unexpired access token remains valid until its `exp`, even when its session's refresh capability is revoked. Revocation takes effect immediately for refresh; it does not invalidate existing access tokens early.

### 3.2 `GET /api/v1/sessions`

**Authentication:** required. **Query:** `status`, `limit`, `cursor`.

| Query | Type | Default | Contract |
|---|---|---|---|
| `status` | `active \| revoked \| all` | `active` | `active`: `revoked_at IS NULL AND expires_at > now()`. `revoked`: `revoked_at IS NOT NULL`. `all`: every owned session. |
| `limit` | positive integer | `20` | The server caps the page size at `50`. |
| `cursor` | opaque string | none | Cursor for the next page; no client-visible cursor fields are prescribed. |

**Response:** `200` with `{ items, nextCursor }`.

Each item contains exactly the approved public session information:

```json
{
  "id": "uuid",
  "isCurrent": true,
  "status": "active|revoked|expired",
  "createdAt": "ISO-8601",
  "lastSeenAt": "ISO-8601",
  "expiresAt": "ISO-8601",
  "revokedAt": "ISO-8601|null",
  "revokedReason": "LOGOUT|REVOKE|REVOKE_ALL|PASSWORD_CHANGE|PASSWORD_RESET|REUSE_DETECTED|ADMIN|EXPIRED|null",
  "device": {
    "deviceId": "string|null",
    "label": "string|null",
    "platform": "ios|android|unknown|null",
    "appVersion": "string|null"
  }
}
```

`nextCursor` is an opaque string or `null`. `isCurrent` is true only when the listed session ID equals the verified access token's `sid`. Display status is derived without mutating the row: `revoked` when `revoked_at` is set; otherwise `expired` when `expires_at <= now()`; otherwise `active`. The response must not include IP addresses, user agents, raw refresh tokens, token hashes, passwords, or unrelated account fields.

### 3.3 `DELETE /api/v1/sessions/:sessionId`

**Authentication:** required. **Request body:** none.

- A valid, owned target returns `204 No Content` with an empty body.
- A missing or non-owned target returns `404 NOT_FOUND` without disclosing which case occurred. An invalid UUID returns `400 VALIDATION_ERROR`.
- An owned target that is not already revoked is explicitly revoked with `REVOKE`, even if its time-derived status is `expired`; its state-active refresh-token capability is revoked in the same transaction. This is an explicit user action, not an expiry cleanup.
- Repeating DELETE for an already-revoked owned session returns idempotent `204` and does not overwrite its original session revocation reason.
- If the target is the current session, use the existing logout semantics and `LOGOUT` reason, then clear the current app's in-memory and SecureStore tokens and return to the unauthenticated flow. This current-session exception preserves the approved main-spec contract.
- Existing access tokens for any revoked session remain valid until their original `exp`.

### 3.4 `POST /api/v1/sessions/revoke-all`

**Authentication:** required. **Request body:** none.

- Returns `200 { "revokedCount": number }`.
- Revokes every other **active** session (not revoked and not expired) with reason `REVOKE_ALL`, and revokes its state-active refresh-token capability with the matching reason in the same transaction.
- The current session is excluded even if it appears in the result set; it and its refresh capability remain unchanged.
- `revokedCount` counts owned, active, non-current session rows transitioned by this operation, not token rows. Already-revoked and expired sessions are not counted or mutated.
- Existing access tokens in affected sessions remain valid until their original `exp`.

### 3.5 State-active refresh token

For session-revocation writes that target state-active refresh capability, the approved predicate is `revoked_at IS NULL AND used_at IS NULL AND replaced_by_token_id IS NULL`. Expiry remains a separate time-derived property. Revocation updates do not overwrite already-set reasons.

### 3.6 Password reset request and confirmation

#### `POST /api/v1/auth/password/reset/request`

**Authentication:** none. **Request:** strict JSON `{ "email": "user@example.com" }`.

For every valid email syntax, return `202 Accepted` with exactly:

```json
{ "message": "If an account exists for that email address, a reset link will be sent." }
```

This status and body are identical for unknown, inactive, and active accounts. Only an active matching account receives mail. Schedule delivery without waiting for SMTP so response latency and delivery failures do not reveal account membership. Invalid request bodies use the shared `400 VALIDATION_ERROR` envelope. The route has an IP-scoped auth rate limit; no account-specific lockout or different response is introduced.

#### Token lifecycle

- Generate a CSPRNG 32-byte token and encode it as base64url. Persist only `SHA-256(rawToken)` in `password_reset_tokens`; never store raw token material or include it in logs or API responses.
- Default expiry is 30 minutes. `AUTH_PASSWORD_RESET_TOKEN_TTL` accepts an integer `s`, `m`, or `h` value from 60 seconds through 24 hours; startup validation rejects out-of-range or malformed values.
- Under `lockAuthOperation(userId)`, invalidate every prior unused reset token and create a new row in one transaction. At most one unused token per user remains active; concurrent requests serialize.
- Email links are constructed from the configured `AUTH_PASSWORD_RESET_URL` (default `taskflow://password-reset-confirm`) with the raw token in the `token` query parameter. The URL is delivered only to the account email. SMTP settings are provider-neutral and environment-configured; email has both HTML and plain-text bodies.

#### `POST /api/v1/auth/password/reset/confirm`

**Authentication:** none. **Request:** strict JSON `{ "token": "base64url", "newPassword": "..." }`.

- Enforce the existing password policy (12–128 Unicode code points, unchanged input). On success return `204 No Content` with an empty body.
- Unknown, malformed, expired, used, or invalidated tokens all return the same `400 INVALID_PASSWORD_RESET_TOKEN` error envelope; do not disclose token state or account identity. Request-schema failures return `400 VALIDATION_ERROR`.
- In a single READ COMMITTED transaction, acquire the user auth-operation advisory lock, lock all user sessions in deterministic order, lock/recheck the active user and token, consume the token conditionally, update the password hash, invalidate any other unused reset tokens, and revoke all unrevoked sessions plus state-active refresh-token rows with `PASSWORD_RESET`. Roll back all effects if any step fails.
- The reset operation shares the advisory lock with login, refresh, and password change. Concurrent confirmation of one token permits at most one success. A refresh/login in flight before reset either commits first and is then revoked, or observes the reset state and cannot issue renewable capability after reset commits.
- Existing access JWTs are not revoked early; they remain valid until `exp`. The frontend clears any local authentication on successful reset and navigates to sign-in.

---

## 4. Mobile experience

- Entry point: More → Account → Sessions; this is a nested screen, not a new bottom-navigation destination.
- Default view uses `status=active`; the user can switch to revoked history or all sessions. The current session is clearly identified, and active/expired/revoked status is conveyed with text, not color alone.
- Show only contract fields: device label or platform (with a localized fallback), creation/last-seen/expiry timestamps, current-device marker, status, and an available revocation reason. Do not infer device identity or display unavailable IP/user-agent fields.
- Individual revoke and revoke-all actions are separated from ordinary navigation and confirmed before execution. A revoke-all confirmation explains that the current session is retained. Current-session deletion clears local authentication and follows the existing auth guard to sign-in.
- Show initial loading, first-load error with retry, empty state, populated list, pull-to-refresh, refresh error while retaining loaded rows, load-more progress/retry, per-action pending state, success feedback, and actionable errors. Do not discard previously loaded rows on refresh failure.
- Use virtualized list rendering and stable callbacks. The session cursor is passed back unchanged; the client does not interpret it.
- Localize labels, status/reason text, errors, and confirmation copy in Persian and English. Persian is the default and RTL; English is LTR. Use semantic light/dark theme tokens, platform-appropriate back behavior, safe areas, accessible roles/labels/selected/busy state, visible focus, and touch targets of at least the project's 48dp token.
- Timestamps are formatted for the selected locale; the API and persisted values remain ISO-8601.

### 4.2 Password-recovery experience

- The login screen links to an unauthenticated email-request screen. A valid request always shows the same generic confirmation; never vary copy or navigation based on account existence.
- The email link opens the Expo Router `/password-reset-confirm` route through the configured `taskflow` scheme (default `taskflow://password-reset-confirm`) or a configured HTTPS association and carries the one-time token in a `token` query parameter. The request screen is `/password-reset`. Missing/invalid links show a localized recovery path without exposing the token.
- The reset screen asks for a new password and confirmation, allows password-manager autofill and paste, provides visibility toggles, and validates the shared 12–128 Unicode-code-point policy without trimming. Mismatch and field errors appear next to the relevant input.
- Invalid/expired/used links use one localized message and offer a new reset request. Network/rate-limit errors offer retry and retain entered values. Submission has visible busy feedback and prevents duplicate presses.
- On success, clear the password fields and navigate to sign-in with a localized success notice. Do not create or preserve an authenticated session.
- Persian-first RTL, English LTR, light/dark theme tokens, safe-area/keyboard behavior, accessibility labels/live regions, and minimum project touch targets match existing auth screens.

---

## 5. Acceptance criteria

### 5.1 Session API and data handling

The checked boxes below have executed unit or screen-test evidence at the approved seams. Persistence, ownership under PostgreSQL, transaction atomicity, and concurrency criteria remain unchecked because the guarded disposable database could not be reached; see the Technical Design validation record.

- [x] **AC-ASM-01 — Authentication:** every endpoint rejects missing, invalid, and expired bearer tokens with `401 UNAUTHORIZED` and performs no mutation.
- [ ] **AC-ASM-02 — Owner isolation:** a user can list, revoke, or count only their own sessions; a foreign valid session ID returns the same `404 NOT_FOUND` as a missing ID.
- [x] **AC-ASM-03 — List/filter:** default status is active; revoked/all filters follow the defined predicates; each response matches the approved item shape and never leaks IP/user-agent/token/hash data.
- [x] **AC-ASM-04 — Current session:** `isCurrent` is derived only from verified `sid`, including when the current session is revoked/expired but its access token remains unexpired.
- [ ] **AC-ASM-05 — Pagination:** `limit` defaults to 20, is capped at 50, cursor pagination is stable and opaque, and pages neither duplicate nor skip rows in a stable dataset.
- [ ] **AC-ASM-06 — Individual revoke:** an owned active session is revoked with `REVOKE`, along with its state-active refresh capability, atomically.
- [ ] **AC-ASM-07 — Expired/revoked target:** explicit DELETE of an owned expired-but-unrevoked session records `REVOKE`; an already-revoked session is idempotent and retains its reason.
- [x] **AC-ASM-08 — Current-session DELETE:** deleting the current session follows logout semantics (`LOGOUT`), returns 204, and the client clears local authentication.
- [ ] **AC-ASM-09 — Revoke-all:** only active non-current sessions are changed with `REVOKE_ALL`; current, expired, and previously revoked sessions remain unchanged; `revokedCount` counts only session rows transitioned.
- [ ] **AC-ASM-10 — Access-token window:** revoked-session access tokens remain valid through their original expiration; refresh cannot renew a revoked session.
- [ ] **AC-ASM-11 — Atomicity/concurrency:** revocation writes are transactional; competing refresh/revoke operations cannot commit a renewable token for a session after its revocation commits.
- [x] **AC-ASM-12 — Error/secret safety:** stable error envelopes contain no IDs/secrets beyond the public session DTO; unexpected failures use the generic 500 envelope.

### 5.2 Frontend

- [x] **AC-ASM-13 — Navigation:** More → Account → Sessions opens a nested route and predictable back returns to More without adding a tab.
- [x] **AC-ASM-14 — Status filters and metadata:** active/revoked/all filters call the documented query; rows show available device metadata, current marker, dates, and status without inventing device information.
- [x] **AC-ASM-15 — Load/retry/pagination:** loading, empty, error/retry, refresh, retained rows after refresh failure, load-more, and load-more retry states are accessible and tested.
- [x] **AC-ASM-16 — Revoke one:** a confirmed action invokes DELETE; other-session success refreshes the list; current-session success clears SecureStore and in-memory auth and returns to sign-in.
- [x] **AC-ASM-17 — Revoke all:** confirmation explains current-session exclusion; success uses the returned count and keeps the current auth state.
- [x] **AC-ASM-18 — RTL/LTR and themes:** Persian RTL and English LTR, plus light and dark theme states, are covered at the screen boundary.
- [ ] **AC-ASM-19 — Accessibility/responsiveness:** labels, hints, focus order, busy/selected/disabled states, touch targets, safe areas, dynamic text, and error announcements are preserved.

### 5.3 Password recovery

- [x] **AC-PWR-01 — Non-enumerating request:** every syntactically valid email returns the exact same `202` status/body for active, inactive, and unknown accounts; only active accounts receive a link. Unit service and mounted-route tests cover active, inactive, and unknown paths and the immediate generic response.
- [ ] **AC-PWR-02 — Secure token:** tokens use 256-bit CSPRNG material, are persisted only as SHA-256 hashes, expire at the configured TTL (30-minute default), and cannot be reused. Generation, digest, and TTL unit assertions pass; persisted-at-rest and consumption behavior await the guarded PostgreSQL test seam.
- [ ] **AC-PWR-03 — Replacement policy:** issuing a new link invalidates all previous unused tokens and at most one unused token per account remains active. Database uniqueness/replacement behavior awaits the guarded PostgreSQL test seam.
- [ ] **AC-PWR-04 — Atomic reset:** consuming a valid token, updating the password, invalidating other unused tokens, and revoking all sessions/state-active refresh tokens with `PASSWORD_RESET` are one transaction; failures roll back. Database transaction/rollback behavior awaits the guarded PostgreSQL test seam.
- [ ] **AC-PWR-05 — Concurrency:** competing confirmation requests for one token result in at most one successful reset; concurrent login/refresh cannot leave a renewable session after reset commits. Database concurrency behavior awaits the guarded PostgreSQL test seam.
- [x] **AC-PWR-06 — Error privacy:** request-schema errors use `400 VALIDATION_ERROR`; unverifiable token values that pass schema validation share `400 INVALID_PASSWORD_RESET_TOKEN`; secrets are absent from responses and generic audit events. Service and mounted-route unit tests pass.
- [x] **AC-PWR-07 — SMTP:** environment configuration supports SMTP host/port/TLS/optional auth/sender and link base; templates contain equivalent HTML/plain text; tests inject a fake sender and require no SMTP credentials/server. Backend unit tests pass.
- [x] **AC-PWR-08 — Frontend flow:** forgot-password request displays a generic confirmation; incoming links resolve the token into confirmation state without rendering it; password and confirmation validate; success clears fields and local authentication, then navigates to sign-in; errors have a retry path. API, screen, and Expo Router tests pass.
- [x] **AC-PWR-09 — UI quality:** Persian RTL and English LTR, light/dark themes, labels, autofill/paste, visible loading, accessible errors, safe areas, and touch targets are covered by rendered-screen tests.

---

## 6. Feature boundaries and regression protection

- Feature 04 Dashboard metrics, data flow, and business logic are not dependencies and must remain untouched unless a separately documented and approved dependency is provided.
- Feature 05 Password Change remains unchanged; its current-session retention and `PASSWORD_CHANGE` reasons are not reused for password reset or session-management policy.
- Feature 01 continues to own core registration/login/refresh/logout and token validation; Feature 06 adds only the separately approved session endpoints.
- Password reset uses `PASSWORD_RESET` for all unrevoked sessions and state-active refresh-token capability; it does not reuse Feature 05's current-session retention behavior.
- OQ-11 (durable audit storage) and OQ-21 (approved brute-force/rate-limit policy) remain open. Feature 06 uses the existing per-IP auth limiter and does not claim to resolve distributed abuse controls or add a durable audit system.
