# Account Security Management — Feature 06

| Field | Value |
|---|---|
| Feature | `06-account-security-management` |
| Status | **Session management implemented and unit-validated; PostgreSQL integration remains unverified because the guarded local test target is unavailable; password recovery remains blocked** |
| Product source of truth | [`docs/specification.md`](../../specification.md) |
| Authentication dependency | [`../01-authentication/specification.md`](../01-authentication/specification.md) |
| Product decisions | [`product-decisions.md`](product-decisions.md) |
| Technical design | [`technical-design.md`](technical-design.md) |
| Decision owner | Product Owner |
| Scope | Authenticated session listing, individual revocation, and revoke-all; password-reset request/confirmation contract is recorded but its user flow and implementation are deferred. |

> **Authority and status.** The main specification and the Feature 01 authentication decisions remain authoritative. This document makes the Feature 06 boundary explicit. Session-management contracts are implemented according to the approved behavior below. Password recovery is not implemented: the approved endpoint sketches do not define how a user receives a reset token or the token's lifecycle. The Product Owner explicitly deferred recovery delivery/UI and token-lifecycle decisions; do not add email delivery, reset-token storage, issuance, confirmation, or recovery UI until those decisions are approved.
>
> **Acceptance tracking.** A checked criterion requires executed evidence at its required test seam. Database-backed results and device checks must not be inferred from unit tests or a web export. See the Technical Design for current validation results and blockers.

---

## 1. User stories and goals

### 1.1 Advanced session management

**US-ASM-01 — Review my sessions.** As a signed-in user, I want to review active, revoked, and expired sessions for my account, identify the current session, and see only metadata TaskFlow actually has so I can understand where my account is signed in.

**US-ASM-02 — Revoke a session.** As a signed-in user, I want to revoke a selected session so its refresh capability can no longer renew access; if I revoke this device, the app signs me out locally.

**US-ASM-03 — Revoke other sessions.** As a signed-in user, I want to revoke every other active session while retaining the current one.

### 1.2 Password recovery (deferred)

**US-PWR-01 — Recover account access.** The main specification defines request and confirmation endpoint shapes and the successful-reset revocation dependency. The user-facing delivery path and reset-token lifecycle are not approved. This story is therefore blocked and must not be represented as an operational recovery flow in the app.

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

### 2.2 Documented but blocked: password recovery

The main specification records:

- `POST /api/v1/auth/password/reset/request` with `{ email }`, described only as starting recovery and returning a generic success response.
- `POST /api/v1/auth/password/reset/confirm` with `{ token, newPassword }`.
- After a successful reset, update the password and revoke all sessions and refresh-token capability with `PASSWORD_RESET` in the same transaction. Already-issued access tokens remain valid until their original expiration (maximum 15 minutes under the Authentication contract); clients must re-authenticate when refresh fails or the access token expires.
- The existing password policy applies: 12–128 Unicode code points; no trimming, normalization, or composition rules.

The following are **not approved** and are **not implemented**: token delivery channel/provider or sender, deep link/code UX, reset-token lifetime, storage representation, single-use/reuse behavior, multiple outstanding token policy, invalidation/replacement rules, and recovery screens. The Product Owner selected deferral. No email delivery, token schema/migration, reset endpoint, reset UI, or implied token lifecycle may be added until the missing decisions are approved.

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

### 5.3 Password recovery — blocked criteria

- [BLOCKED] **AC-PWR-01 — Delivery:** approve channel/provider/sender and app or web destination/code-entry flow before a user can receive a token.
- [BLOCKED] **AC-PWR-02 — Lifecycle:** approve TTL, storage, single-use/reuse behavior, multiple-token policy, and invalidation/replacement rules before token issuance/confirmation is implemented.
- [BLOCKED] **AC-PWR-03 — Request/confirmation outcomes:** freeze success/error statuses, messages, enumeration behavior, and user-facing retry states beyond the currently documented generic request outcome.
- [BLOCKED] **AC-PWR-04 — Reset transaction:** when the preceding decisions are approved, update the password and revoke all sessions/refresh capability with `PASSWORD_RESET` atomically; keep existing access tokens valid until `exp`.
- [BLOCKED] **AC-PWR-05 — User flow:** implement localized, accessible request/confirmation UI only after the delivery/token destination is approved.

---

## 6. Feature boundaries and regression protection

- Feature 04 Dashboard metrics, data flow, and business logic are not dependencies and must remain untouched unless a separately documented and approved dependency is provided.
- Feature 05 Password Change remains unchanged; its current-session retention and `PASSWORD_CHANGE` reasons are not reused for password reset or session-management policy.
- Feature 01 continues to own core registration/login/refresh/logout and token validation; Feature 06 adds only the separately approved session endpoints.
- The `PASSWORD_RESET` revocation reason and reset endpoint sketches remain upstream dependencies, not permission to invent token delivery or lifecycle behavior.
- OQ-11 (durable audit storage) and OQ-21 (approved brute-force/rate-limit policy) remain open. Feature 06 does not claim to resolve them or add a new durable audit system.
