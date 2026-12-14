# Password Change — Feature Specification

| Field | Value |
|---|---|
| Feature | `05-password-change` |
| Status | **Approved contract; source implementation complete; backend/frontend unit and web checks pass; PostgreSQL/native verification pending** |
| Product source of truth | [`docs/specification.md`](../../specification.md) |
| Authentication dependency | [`../01-authentication/specification.md`](../01-authentication/specification.md) |
| Product decisions | [`product-decisions.md`](product-decisions.md) |
| Technical design | [`technical-design.md`](technical-design.md) |
| Selected as Feature 05 | Product Owner selection, 2026-12-12 |
| Purpose | Let a signed-in user replace their password after proving knowledge of the current password, while retaining the current session and revoking refresh capability for other sessions. |

> **Authority and scope.** This is the standalone password-change slice confirmed by Authentication decision OQ-17. It does not pull password reset/recovery or advanced session management into Feature 05. The accepted outcome for the previously unspecified success/error cases is recorded in `product-decisions.md` and reflected in the main specification.
>
> **Acceptance tracking.** The criteria below remain unchecked until each criterion is verified at its required test seam. Implementation and check results are summarized in the Technical Design; in particular, PostgreSQL-backed transaction/race behavior and native-device behavior remain pending.

---

## 1. User story and goals

**US-PWC-01 — Change my password.** As a signed-in user, I want to provide my current password and choose a new password so that I can replace a password I know without losing access on this device, while other sessions lose refresh capability.

Goals:

1. Verify the current password for the authenticated account before changing its password.
2. Store only the new Argon2id password hash; never expose or log either password.
3. Keep the current session and its refresh capability; revoke every other unrevoked session and its state-active refresh tokens in the same database transaction.
4. Preserve the existing access-token revocation window: existing access tokens, including tokens from other sessions, remain valid until their original expiry (at most 15 minutes under the Authentication contract).
5. Provide an accessible, localized, theme-aware mobile flow using the existing authenticated API and shared UI systems.

---

## 2. Scope

### 2.1 In scope

- Authenticated `POST /api/v1/auth/password/change`.
- Request body `{ currentPassword, newPassword }`.
- Password verification against the authenticated user's current password hash.
- Enforcement of the already-approved password policy: 12–128 Unicode code points; Unicode is allowed; no trimming or alteration; no composition rules; no periodic rotation. The implementation must not add password history or breached-password screening.
- Rejection of a new password equal to the current password, as confirmed in the Feature 05 decision log.
- A no-body `204 No Content` success response.
- A `400 INVALID_CURRENT_PASSWORD` response when the current password does not match. This is not an access-token `401`; it must not clear or replace the user's current authentication state.
- Atomic password-hash update plus revocation of other sessions and their state-active refresh tokens with `PASSWORD_CHANGE`.
- A Persian-first, RTL-capable and English LTR change-password experience in the existing More/account area, with current/new/confirmation fields, show/hide controls, local validation, and real API submission.
- Loading, success, field-validation, API-error, and retryable network-error behavior; preserve the current signed-in session on success and on a wrong-current-password response.
- Tests at the service/business-logic, authenticated HTTP, persistence/transaction, and frontend interaction/API seams.

### 2.2 Out of scope

- Password reset/recovery, reset-token issuance or delivery, email changes, and unauthenticated password flows.
- Listing, individually revoking, or revoking all sessions through session-management endpoints or a device/session list UI.
- Reauthentication by email, MFA, password-history enforcement, breached-password checks, account lockout, or a new durable security-audit subsystem.
- Changes to Feature 03 task search/filter behavior, task/category APIs, Dashboard metrics/data flow, or Feature 04 Dashboard logic.
- A new user/session/credential database model, schema field, or migration.

---

## 3. Approved requirements

### 3.1 Request authentication and identity

- The endpoint requires a valid, unexpired bearer access token.
- `userId` and `sessionId` come exclusively from verified token claims. The request body must not accept either identity field or any session identifier.
- Missing, malformed, invalid-signature, or expired access tokens return `401 UNAUTHORIZED` through existing middleware and make no database change.
- Access-token validation stays stateless and does not add a per-request session/user-active check. This preserves Authentication decisions OQ-20 and AC-TOK-06/07: an already-issued access token remains valid until `exp`, including after session revocation or user deactivation.

### 3.2 Input validation and password rules

- `currentPassword` and `newPassword` are required strings and use the approved 12–128 Unicode-code-point password bounds.
- Password input is not trimmed, normalized, or otherwise altered.
- Unknown request fields are rejected using the existing strict JSON-schema conventions.
- If `newPassword` is exactly equal to `currentPassword`, return `400 VALIDATION_ERROR`; do not update the hash or revoke sessions.
- The frontend confirmation field is a usability check only. It is never sent to the API and does not replace server validation.
- Password values and hashes must not appear in logs, API errors, response bodies, URLs, analytics, or persisted plaintext fields.

### 3.3 Successful change and session effects

On a valid request:

1. Verify `currentPassword` against the authenticated user's stored hash using the existing Argon2id password service.
2. Hash `newPassword` with the same approved Argon2id service and stored parameters.
3. In one database transaction, update the user's password hash and revoke all other sessions that are not already revoked with reason `PASSWORD_CHANGE`.
4. In that same transaction, revoke the state-active refresh-token rows belonging to those other sessions with reason `PASSWORD_CHANGE`. “State-active” follows the existing partial-unique-index predicate: `revoked_at IS NULL AND used_at IS NULL AND replaced_by_token_id IS NULL`.
5. Exclude the authenticated current session and its refresh tokens from these changes. Do not rotate the current refresh token or sign the user out.
6. Commit the hash update and revocations together. Any persistence failure rolls the transaction back; a partial password/session update is not allowed.
7. Return `204 No Content` with an empty response body.

Existing access tokens for the other sessions cannot be revoked by this JWT design and remain usable until their own `exp`. Those sessions cannot refresh after the transaction commits; their clients clear local authentication and re-authenticate when refresh fails. The current device remains signed in.

### 3.4 Incorrect current password and concurrency

- If `currentPassword` does not match the authenticated user's current hash, return `400 INVALID_CURRENT_PASSWORD` in the standard error envelope. Do not disclose any password/hash material, change the password, revoke sessions, or clear the current client's auth state.
- If another password update changes the stored hash between initial verification and the write transaction, do not overwrite the newer hash. Treat the supplied current password as no longer current and return the same `400 INVALID_CURRENT_PASSWORD` outcome without revocation.
- A rejected or failed operation must leave password and session/token state unchanged.

### 3.5 API contract

| Method | Path | Auth | Request | Success | Defined errors |
|---|---|---|---|---|---|
| `POST` | `/api/v1/auth/password/change` | Bearer access token required | JSON `{ "currentPassword": "…", "newPassword": "…" }` | `204 No Content`, empty body | `400 VALIDATION_ERROR`; `400 INVALID_CURRENT_PASSWORD`; `401 UNAUTHORIZED`; generic `500 INTERNAL_SERVER_ERROR` |

All errors use `{ "error": { "code": "CODE", "message": "Human-readable message", "details"?: … } }`. Error text and validation details must not echo submitted passwords. `INVALID_CURRENT_PASSWORD` is distinct from `UNAUTHORIZED`, allowing the authenticated client to show an inline correction without treating its access token as expired.

### 3.6 Mobile interaction and presentation

- Entry point: More → Account → Change password. It is a nested account flow, not a new bottom-navigation destination.
- The screen has labeled current-password, new-password, and confirm-new-password fields. Native/password-manager autofill and paste remain available. No field value is written to persistent storage.
- Password visibility is individually toggleable with accessible, localized labels; toggling visibility must not lose focus or alter the field value.
- The new-password helper explains the approved 12–128-character policy without adding composition rules.
- The submit action is available before validation, performs client-side usability validation, shows errors beside the affected field, and is disabled with progress feedback only while the request is in flight.
- A mismatch uses the localized `INVALID_CURRENT_PASSWORD` message at the current-password field. API/network/server failures are retryable and do not silently reset the form or log out the user.
- Success clears in-memory password fields and shows localized confirmation; it leaves the current auth provider, access token, and SecureStore refresh token untouched. The success copy explains that other sessions will be signed out when they next need refresh; their access tokens can remain valid until expiry.
- Use existing semantic theme tokens and shared form/button components. Persian (`fa`) is the default and RTL; English (`en`) is LTR. Text and controls must remain legible and operable in light and dark themes and on narrow/large layouts.
- Inputs, visibility toggles, and actions expose labels, hints, roles/states, field errors, and touch targets consistent with existing accessibility conventions.

---

## 4. Acceptance criteria

### 4.1 Backend behavior and API

- [ ] **AC-PWC-01 — Successful change:** Given a signed-in user and the correct current password, when they submit a different valid new password, then the endpoint returns `204` with no body, stores only the new password hash, and the new password verifies while the old password no longer verifies.
- [ ] **AC-PWC-02 — Wrong current password:** Given a signed-in user and an incorrect current password, when they submit an otherwise valid request, then the endpoint returns `400 INVALID_CURRENT_PASSWORD`, and the password, sessions, refresh tokens, and current client auth state remain unchanged.
- [ ] **AC-PWC-03 — Same password rejected:** Given `newPassword` exactly equals `currentPassword`, when submitted, then the endpoint returns `400 VALIDATION_ERROR` and makes no password or session/token change.
- [ ] **AC-PWC-04 — Password bounds:** Given either password is missing, not a string, shorter than 12 code points, or longer than 128 code points, when submitted, then the endpoint returns `400 VALIDATION_ERROR` and makes no change. Unicode code points are counted consistently with existing auth validation; values are not trimmed.
- [ ] **AC-PWC-05 — Strict body:** Given a request contains unknown fields, including `userId`, `sessionId`, or `confirmPassword`, when submitted, then it returns `400 VALIDATION_ERROR` and does not use client-declared identity.
- [ ] **AC-PWC-06 — Authentication:** Given missing, invalid, or expired bearer authentication, when submitted, then the endpoint returns `401 UNAUTHORIZED` and performs no password/session/token mutation.
- [ ] **AC-PWC-07 — Current session retained:** Given several sessions for the same owner, after a successful change the token's current session and its state-active refresh token are not revoked by this operation.
- [ ] **AC-PWC-08 — Other sessions revoked:** After a successful change, every other unrevoked session is marked with `PASSWORD_CHANGE`, and its state-active refresh-token rows are revoked with `PASSWORD_CHANGE` in the same transaction.
- [ ] **AC-PWC-09 — Access-token window preserved:** An already-issued access token from a revoked other session remains accepted by a protected endpoint until its original `exp`; that session's refresh request cannot obtain another token pair after revocation.
- [ ] **AC-PWC-10 — Ownership isolation:** Changing one user's password never changes another user's password, sessions, or refresh tokens, even when both accounts have active sessions.
- [ ] **AC-PWC-11 — Atomic failure:** If the password update or a required session/token revocation fails, the transaction rolls back so no partial password/revocation state commits.
- [ ] **AC-PWC-12 — Concurrent refresh/change:** Concurrent refresh and password-change requests serialize without deadlock or a committed state where an other session can keep refreshing after the password change commits. The current session remains usable.
- [ ] **AC-PWC-13 — No secret leakage:** Responses, validation details, and logs contain neither submitted passwords nor password hashes.

### 4.2 Frontend behavior and localization

- [ ] **AC-PWC-14 — Navigation:** An authenticated user can reach the change-password screen from More → Account; it does not add a bottom-tab destination and predictable back navigation returns to More.
- [ ] **AC-PWC-15 — Client validation:** The screen validates required values, the 12–128 code-point bounds, new/confirmation match, and new/current inequality without trimming password text; it sends only `{ currentPassword, newPassword }`.
- [ ] **AC-PWC-16 — Success:** During submission, the form shows progress and prevents duplicate submit. On `204`, it clears password fields, announces localized success, and preserves the current authenticated state and stored refresh token.
- [ ] **AC-PWC-17 — Field/API errors:** `INVALID_CURRENT_PASSWORD` is shown next to the current-password field; validation/server/network errors have a clear recovery path; a failed request does not sign the user out.
- [ ] **AC-PWC-18 — Reveal/autofill:** Each password can be shown/hidden accessibly without losing focus or value; password-manager hints and paste are supported.
- [ ] **AC-PWC-19 — RTL/LTR and themes:** The complete screen and states render in Persian RTL and English LTR, in light and dark themes, using existing providers and semantic tokens.
- [ ] **AC-PWC-20 — Accessibility/responsiveness:** Visible labels, accessible error/status announcements, semantic button/input state, touch targets, safe areas, keyboard handling, and dynamic text remain usable on small and large screens.

---

## 5. Dependencies, assumptions, and decisions

### 5.1 Approved dependencies

- Main specification §1.2 / Authentication OQ-05: password policy.
- Main specification §1.4 and §2.2 / Authentication OQ-17: password-change transaction and other-session revocation; current-session exclusion.
- Authentication OQ-10: existing Argon2id hashing and encoded parameters.
- Main specification §2.1 / Authentication OQ-20: access-token validity through `exp`; no active-user/session lookup in token validation.
- Main specification §2.7 / Authentication OQ-13: shared JSON error envelope.
- Shared frontend `I18nProvider`, `ThemeProvider`, API client, and existing auth state/storage.

### 5.2 Engineering assumptions (not additional product requirements)

- The frontend's confirmation field is a local UX safeguard; it is not added to the API request.
- The current valid access token remains the identity source even if its session's refresh capability has already been revoked; this follows the approved access-token window. The current `sid` must still identify a session row owned by the token subject when applying the transaction.
- A concurrent password change that makes the pre-verified hash stale is reported as `INVALID_CURRENT_PASSWORD` and requires a retry with the currently valid password.
- The backend may reuse the existing provisional per-route IP rate limiter on this credential-checking endpoint as defense in depth. Its threshold is not a new approved product policy; Authentication OQ-21 remains open and must be reported as provisional.
- No schema or migration is needed: password hashes, session revocation reasons, refresh-token revocation reasons, and `PASSWORD_CHANGE` enum values already exist.

### 5.3 Unresolved/deferred decisions

No Product Owner decision blocks Feature 05 implementation. Authentication OQ-11 (durable audit storage) and OQ-21 (approved brute-force/rate-limit policy and deployment behavior) remain open at the project level; Feature 05 must not claim these broader production controls are resolved. This feature does not add a new audit model, account lockout, email delivery, or password-history policy.

---

## 6. Explicit non-duplication and change control

- Search and filtering remain part of Feature 03 Tasks and are not part of Password Change.
- Feature 04 Dashboard formulas, metrics, queries, data flow, and UI business logic are not dependencies of this feature and must not be altered.
- Password recovery and advanced session management are approved and specified separately in Feature 06. Any future additions to those flows require their own approval and do not inherit a presumed priority from Feature 05.
- Any change to the accepted endpoint contract, password policy, current-session exclusion, or access-token lifetime requires an explicit Product Owner decision and synchronized updates to the main specification and this feature's documents.
