# Password Change — Product Decision Brief

| Field | Value |
|---|---|
| Feature | `05-password-change` |
| Status | **Feature selected; blocking contract decision recorded** |
| Product source of truth | [`docs/specification.md`](../../specification.md) |
| Feature requirements | [`specification.md`](specification.md) |
| Technical Design | [`technical-design.md`](technical-design.md) |
| Decision owner | Product Owner |
| Purpose | Record why Password Change is Feature 05 and freeze the endpoint outcomes that were missing from approved project documentation. |

> **Authority notice.** Existing approved authentication decisions remain binding. This brief records only the Feature 05 selection and the password-change outcomes explicitly confirmed by the Product Owner; engineering assumptions remain labeled separately in the Technical Design.

---

## 1. Feature 05 selection

**Decision:** Prioritize **Password Change** as the next independent feature (Feature 05).

**Status:** Decided by the Product Owner in response to the feature-priority clarification, 2026-12-12.

**Context:** Authentication OQ-17 confirms password change, password reset, and advanced session management are separate feature slices. At selection time, the approved documentation did not rank those candidates. The Product Owner selected Password Change; this is a priority decision, not approval to include password reset or session management in Feature 05. Recovery and session management were separately approved and specified in Feature 06.

**Documents updated:** A dedicated Feature 05 Specification and Technical Design are added under `docs/features/05-password-change/`. The main API specification is updated only to reflect the accepted Password Change contract. Authentication Feature 01 continues to treat these flows as outside its core scope.

---

## 2. OQ-PWC-01 — Password-change success, mismatch, and no-op outcomes

**Decision needed:** Freeze outcomes that the main specification previously left incomplete for `POST /api/v1/auth/password/change`.

**Approved context already present:** Bearer-authenticated endpoint; request `{ currentPassword, newPassword }`; existing password policy; other sessions revoked while the current session remains; existing access tokens remain valid until TTL.

**Missing before this decision:** Success status/body, wrong-current-password status/code, and behavior when the requested new password equals the current password.

**Recommended option presented:**

- Success → `204 No Content`, empty body.
- Incorrect current password → `400 INVALID_CURRENT_PASSWORD` in the standard JSON error envelope; this is not a bearer-token authentication failure and must not sign the user out.
- New password exactly equal to current password → `400 VALIDATION_ERROR`; do not update the password or revoke sessions.

**Product Owner decision:** **Approved exactly as recommended.**

**Rationale:** A bodyless success avoids returning unnecessary account data or secrets. A distinct 400 code lets the authenticated client provide inline correction without treating the bearer access token as invalid. Rejecting an exact no-op avoids reporting a password change or revoking other sessions when the stored credential would remain unchanged.

**Contract impact:** Add `INVALID_CURRENT_PASSWORD` (HTTP 400) to the main error-code table, specify the `204` success and mismatch/no-op outcomes for the endpoint, and record the same behavior in the Feature 05 Specification. No database schema or migration change is needed.

**Documents updated:** Main specification §2.2 and §2.7; Feature 05 Specification §§3–4; Feature 05 Technical Design.

---

## 3. Inherited approved decisions (not reopened)

| Source decision | Feature 05 consequence |
|---|---|
| Authentication OQ-05 / main specification §1.2 | Passwords are 12–128 Unicode code points; Unicode is allowed; no composition rules, trimming/alteration, or periodic rotation. |
| Authentication OQ-10 | Use the existing Argon2id password service and its stored parameters. |
| Authentication OQ-17 | Password change is separate from core Authentication, password reset, and advanced session management. |
| Main specification §1.4 / Authentication §10.4 | Password update and other-session/refresh-token revocations are one transaction; current-session exclusion applies. |
| Main specification §§2.1, 2.2, 6 / Authentication OQ-20 | Existing access tokens remain valid until their original `exp`; the current session is not signed out by this operation. |
| Authentication OQ-13 / main specification §2.7 | Errors use `{ error: { code, message, details? } }`; no error may echo a password or hash. |
| Main specification §1.1 | Existing `PASSWORD_CHANGE` session and refresh-token reason values are used. |

---

## 4. Remaining project-level open decisions

No decision in this brief blocks the Feature 05 contract. The following Authentication decisions remain open for their stated broader scope and are not silently resolved here:

- **OQ-11 — durable audit mechanism:** no new audit table/retention policy is approved by this feature.
- **OQ-21 — brute-force/rate-limit policy:** the current IP limiter and threshold remain provisional; a technical reuse on Password Change is not a finalized product policy.
- Other Authentication OQs remain as recorded in Feature 01. This feature does not decide them by implication.

Do not claim that broader production security decisions are resolved merely because Password Change is implemented.
