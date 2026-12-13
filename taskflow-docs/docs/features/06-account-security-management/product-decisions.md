# Account Security Management — Product Decisions

| Field | Value |
|---|---|
| Feature | `06-account-security-management` |
| Status | **Session-management decisions recorded; password-recovery decisions explicitly deferred** |
| Product source of truth | [`docs/specification.md`](../../specification.md) |
| Feature requirements | [`specification.md`](specification.md) |
| Technical design | [`technical-design.md`](technical-design.md) |
| Decision owner | Product Owner |

> Decisions in this document record explicit Product Owner responses. No code behavior, security convention, industry practice, or implementation detail is itself a product approval.

---

## 1. Feature 06 scope

**Decision:** Feature 06 is Account Security Management: advanced session listing and revocation, plus password reset/recovery only after its missing delivery and lifecycle decisions are approved.

**Basis:** Authentication OQ-17 separates password reset and session management from core Authentication and Feature 05 Password Change. The main specification already contains endpoint sketches and revocation dependencies for both capabilities, but does not fully specify recovery.

**Implementation consequence:** Implement the approved session-management slice. Do not implement or expose a partial password-recovery flow until the decisions in §§2–3 are resolved. The main specification remains the source of approved contracts; this file records Feature 06-specific outcomes and blockers.

---

## 2. Password recovery — explicitly deferred

### OQ-AS-01 — Delivery channel and user flow

**Decision needed:** How does the user receive the reset token, and how does it reach the confirmation endpoint?

**Decision (Product Owner, 2026-12-12):** **Defer recovery delivery and UI.** No delivery channel, sender/provider, link/code UX, or destination route is approved. Do not add email delivery or an alternative delivery mechanism. The endpoint sketches in the main specification are not sufficient to make recovery usable end to end.

**Blocking impact:** No reset-request UI, delivery adapter, email/provider integration, deep link, code-entry screen, or reset endpoint is implemented in Feature 06.

### OQ-AS-02 — Token lifecycle and storage

**Decision needed:** What are the reset token TTL, storage representation, single-use/reuse behavior, multiple-outstanding-token policy, and invalidation/replacement rules?

**Decision (Product Owner, 2026-12-12):** **Defer token-lifecycle decisions.** The proposed 30-minute, single-use, hash-at-rest, previous-token-invalidation default was not selected. No reset-token lifecycle may be inferred or implemented.

**Blocking impact:** Do not add a reset-token table/model/migration, token issuance/consumption, confirmation behavior, or lifecycle-dependent tests until the exact rules are approved.

### Approved recovery dependencies retained

The following existing main-spec contracts are not reopened:

- Request body `{ email }` with a generic success response.
- Confirmation body `{ token, newPassword }`.
- The existing password policy applies to `newPassword`.
- On successful reset, password update and revocation of all sessions/state-active refresh-token capability use `PASSWORD_RESET` in one transaction. Already-issued access tokens remain valid until `exp`.

These dependencies do not resolve OQ-AS-01 or OQ-AS-02. Request/confirm response statuses, generic-response shape, anti-enumeration details, delivery UX, and token lifecycle must be completed in an approved decision update before recovery ships.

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

- [ ] OQ-AS-01 — recovery delivery channel, provider/sender, and app/web link or code flow.
- [ ] OQ-AS-02 — token TTL, storage, single-use/reuse, outstanding-token, and invalidation rules.
- [ ] Freeze remaining reset request/confirmation response and anti-enumeration outcomes.
- [x] OQ-AS-03 — individual DELETE, expired/revoked, ownership, current-session, and count semantics.
- [x] OQ-AS-04 — backend/frontend public test seams.
