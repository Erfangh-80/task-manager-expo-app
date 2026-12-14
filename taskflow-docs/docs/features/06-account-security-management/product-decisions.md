# Account Security Management — Product Decisions

| Field | Value |
|---|---|
| Feature | `06-account-security-management` |
| Status | **Session-management and password-recovery decisions approved; implementation tracked in the feature specification and technical design** |
| Product source of truth | [`docs/specification.md`](../../specification.md) |
| Feature requirements | [`specification.md`](specification.md) |
| Technical design | [`technical-design.md`](technical-design.md) |
| Decision owner | Product Owner |

> Decisions in this document record explicit Product Owner responses. No code behavior, security convention, industry practice, or implementation detail is itself a product approval.

---

## 1. Feature 06 scope

**Decision:** Feature 06 is Account Security Management: advanced session listing/revocation and an end-to-end password-recovery flow.

**Basis:** Authentication OQ-17 separates password reset and session management from core Authentication and Feature 05 Password Change. On 2026-12-12, the Product Owner approved the recovery delivery, lifecycle, public response, and test-seam decisions recorded below. Those decisions supersede the earlier explicit deferral.

**Implementation consequence:** Implement both the approved session-management slice and password recovery. The main specification remains the source of shared API/authentication contracts; this file records Feature 06-specific outcomes.

---

## 2. Password recovery — approved 2026-12-12

### OQ-AS-01 — Delivery channel and user flow

**Decision needed:** How does the user receive the reset token, and how does it reach the confirmation endpoint?

**Decision (Product Owner, 2026-12-12):** Send password-reset links by email through a provider-neutral Nodemailer SMTP adapter. SMTP host, port, TLS mode, optional authentication, sender address/name, and the reset-link base URL are environment configuration; do not choose or hardcode a provider or credentials. Deliver both HTML and plain-text templates. The app handles the link on its existing `taskflow` custom scheme at `/password-reset-confirm` (default base `taskflow://password-reset-confirm`); the request route is `/password-reset`. An HTTPS link base is permitted when the deployment configures its own app/web association. The unauthenticated app provides email-request, generic confirmation, link handling, password/confirmation entry, and recovery navigation in Persian-first RTL and English LTR using existing themes.

**Implementation consequence:** A syntactically valid email request always receives the same `202` response body and status whether or not an active account exists. Known active accounts are sent a link asynchronously so SMTP latency/failure is not reflected in the public response; delivery failures are logged only as a generic event, without email addresses, tokens, hashes, or SMTP error details. The client displays the same localized confirmation for every valid request. SMTP credentials are never required by automated tests.

### OQ-AS-02 — Token lifecycle and storage

**Decision needed:** What are the reset token TTL, storage representation, single-use/reuse behavior, multiple-outstanding-token policy, and invalidation/replacement rules?

**Decision (Product Owner, 2026-12-12):** Generate 256-bit cryptographically random tokens; store only their SHA-256 hashes. Tokens expire after 30 minutes by default; `AUTH_PASSWORD_RESET_TOKEN_TTL` may configure 1 minute through 24 hours. Each new request invalidates all previous unused tokens for that account before creating one replacement, leaving at most one active token. Confirmation is single-use. Invalid, expired, used, invalidated, and unknown tokens share `400 INVALID_PASSWORD_RESET_TOKEN`; success is `204 No Content`.

**Implementation consequence:** Issuance invalidation and token creation occur atomically. Confirmation atomically consumes the token, replaces the password hash, invalidates remaining unused reset tokens, and revokes every session plus state-active refresh-token capability with `PASSWORD_RESET`. Reset and login/refresh/password-change operations share the existing user-scoped advisory-lock discipline. Already-issued access tokens remain valid until `exp`; clients must sign in again when refresh fails or access expires.

### Approved recovery API outcomes retained and completed

- Request body `{ email }`; `202 { "message": "If an account exists for that email address, a reset link will be sent." }` for every syntactically valid email.
- Confirmation body `{ token, newPassword }`; the existing 12–128 Unicode-code-point password policy applies without trimming or alteration.
- Successful confirmation returns `204` with an empty body. All invalid/expired/used/invalidated/unknown tokens return the same `400 INVALID_PASSWORD_RESET_TOKEN` envelope.
- Schema-invalid requests continue to use the shared `400 VALIDATION_ERROR` envelope.

These decisions supersede the prior deferral recorded earlier on 2026-12-12; no provider or SMTP credential is selected by this product decision.

---

## 3. Session-management decisions

### OQ-AS-03 — Individual session DELETE behavior

**Decision needed:** Success response, idempotency, expired/revoked target behavior, missing/foreign result, and current-session handling.

**Decision (Product Owner, 2026-12-12):**

- Return `204 No Content` for an owned target.
- If the target is not already revoked, an explicit DELETE records a user-initiated revocation with `REVOKE`, including when the session is time-expired but not previously revoked; revoke the target's state-active refresh capability in the same transaction.
- DELETE of an already-revoked owned session is idempotent `204` and preserves its original session revocation reason.
- Missing and foreign valid IDs both return `404 NOT_FOUND`; do not reveal ownership.
- If the target is the current session, the existing main-spec exception applies: use logout semantics and `LOGOUT`, then clear local authentication. This exception was confirmed by the Product Owner after reconciling the Feature 06 proposal with main spec §2.2.
- Invalid UUIDs return `400 VALIDATION_ERROR`.
- `POST /sessions/revoke-all` returns the count of active, non-current session rows transitioned; current, expired, and already-revoked sessions are excluded.

**Status derivation clarification:** Expiry alone remains derived from `expires_at` and does not mutate a session row (Authentication OQ-23 remains open for any expiry-cleanup policy). An explicit DELETE of an expired session is a distinct user revocation with reason `REVOKE`; it may therefore change the displayed status to `revoked`.

### OQ-AS-04 — TDD public test seams

**Decision needed:** Agree on public behavior boundaries before writing Feature 06 tests.

**Decision (Product Owner, 2026-12-12):** **Approved.**

- Backend HTTP contract tests exercise mounted authenticated routes using real verified bearer claims. Service behavior is tested through an injectable repository boundary. Database atomicity/concurrency/ownership tests use the existing guarded PostgreSQL integration setup only when its dedicated test target is live-verified.
- Frontend tests exercise the typed API request boundary and rendered screens under existing providers; assert payloads, visible states, navigation, locale, theme, and auth effects rather than private helper call order.
- Keep tests public-behavior-focused; do not weaken prior tests. If PostgreSQL is not verified, mark integration cases not run rather than treating mocks as DB evidence.

---

## 4. Existing project decisions not reopened

- Authentication OQ-05: passwords are 12–128 Unicode code points and are not trimmed or altered.
- Authentication OQ-13: errors use the shared `{ error: { code, message, details? } }` envelope.
- Authentication OQ-16/OQ-20: revoked-session refresh returns `401 INVALID_REFRESH_TOKEN`; already-issued access tokens remain valid until `exp`.
- Main specification §0 / §2.2: revoke-all excludes the current session.
- Main specification §2.3: session-list status filters, item fields, current-session identity, and status derivation.
- Authentication OQ-11 and OQ-21 remain open; this feature does not decide durable audit storage or a production brute-force/rate-limit policy.

---

## 5. Resolution checklist

- [x] OQ-AS-01 — SMTP email delivery, provider-neutral configuration, link destination, generic request behavior, and localized app flow.
- [x] OQ-AS-02 — 30-minute configurable expiry, hash-at-rest, single-use, one active token per user, and prior-token invalidation.
- [x] Freeze request/confirmation status, body, validation, anti-enumeration, and token-error outcomes.
- [x] OQ-AS-03 — individual DELETE, expired/revoked, ownership, current-session, and count semantics.
- [x] OQ-AS-04 — backend/frontend public test seams.
