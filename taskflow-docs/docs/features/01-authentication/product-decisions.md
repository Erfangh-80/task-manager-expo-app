# Authentication — Product Decision Brief

| Field | Value |
|---|---|
| Feature | `01-authentication` |
| Status | **Prioritized decisions complete — 13 recorded; `OQ-20` resolved** |
| Source of truth | [`docs/specification.md`](../../specification.md) |
| Feature requirements | [`specification.md`](specification.md) |
| Architecture context | [`docs/architecture/system-architecture.md`](../../architecture/system-architecture.md) |
| Decision owner | Product Owner |
| Technical Design | [`technical-design.md`](technical-design.md) |
| Purpose | Give the Product Owner enough information to make explicit decisions on the unresolved questions in the Authentication Feature Specification (`§17.3`) |

> **Authority notice.** The main specification remains the source of truth. The Authentication Feature Specification remains the approved feature requirements. Decisions recorded in the Decision Log (`§7`) are authoritative for the scope they cover. Existing locked decisions are preserved.

> **No silent resolution.** An OQ is decided only when the Product Owner records an explicit decision in the Decision Log (`§7`). The 13 prioritized decisions recorded there were reflected back into the main specification and the Authentication Feature Specification. `OQ-20` is now **Decided**; the remaining lower-priority questions keep their existing status and must not be treated as decided.
>
> **Approved follow-up (2026-12-12):** Registration omits timezone from both UI and request; the strict backend schema rejects any supplied timezone; new users keep the server default `Asia/Tehran`. This follow-up supersedes the earlier optional-timezone registration statements below without changing the `User.timezone` field or its default.

---

## 0. How to use this brief

### 0.1 Decision states

| State | Meaning |
|---|---|
| **Open** | No explicit Product Owner decision exists. The question is unresolved. No prioritized question remains Open; the remaining Open items are lower-priority follow-ups. |
| **Decided** | The Product Owner has recorded an explicit decision, date, and rationale in the Decision Log (`§7`). Only then does the decision become authoritative input for Technical Design. |
| **Deferred** | The Product Owner has explicitly accepted deferral until a stated milestone. The related behavior must remain unimplemented or contract-neutral until decided. |

### 0.2 Blocking legend used in this brief

| Label | Meaning |
|---|---|
| **P0 — Blocks Technical Design** | Technical Design cannot finalize the endpoint contract, error contract, token model, validation schema, or security design for the affected area without this decision. |
| **P1 — Blocks sub-feature completion** | Technical Design may start, but the affected behavior cannot be completed, tested, or declared done until this decision is made. |
| **P2 — Deferrable** | Development may proceed using documented approved behavior; decide before production hardening or before the related polish work. |

The tiering in the Authentication Feature Specification (`§17.4`) is the baseline. This brief may treat a P1 item as P0 for planning where it affects a contract that Technical Design must freeze early; that is called out per entry.

### 0.3 Rules for recording a decision

1. State the chosen option (or an explicitly modified option).
2. State the rationale.
3. Name the affected documents that must be updated (main specification and/or feature specification).
4. If the decision adds or changes an error code, HTTP status, request field, or response field, mark the contract change for main-specification review.
5. Do not mark an OQ decided merely because a recommendation exists in this brief.

---

## 1. Executive summary

The Authentication Feature Specification contained **23 open questions** (`OQ-01` … `OQ-23`). The Product Owner has now decided all 13 prioritized questions, including `OQ-20`.

**Decided:** `OQ-01`, `OQ-02`, `OQ-03`, `OQ-04`, `OQ-05`, `OQ-06`, `OQ-09`, `OQ-10`, `OQ-12`, `OQ-13`, `OQ-16`, `OQ-17`, `OQ-20`.

**Still open (lower priority):**

- Before the related sub-feature is complete: `OQ-07`, `OQ-11`, `OQ-14`, `OQ-15`, `OQ-23`.
- Deferrable / before production: `OQ-08`, `OQ-18`, `OQ-19`, `OQ-21`, `OQ-22`.

**Accepted contract additions** (now approved and reflected in the main specification):

| Decision | Contract addition |
|---|---|
| `OQ-02` | `409 EMAIL_TAKEN` duplicate-email error |
| `OQ-03` | `401 INVALID_CREDENTIALS` invalid-login error |
| `OQ-04` | Same `401 INVALID_CREDENTIALS` for inactive users; no account-state disclosure |
| `OQ-01` | Registration `201 { user }`; no auto-login |
| `OQ-12` | Explicit login `user` / `session` field sets |
| `OQ-13` | Error envelope `{ error: { code, message, details? } }` |
| `OQ-20` | Inactive users cannot refresh (`401 INVALID_REFRESH_TOKEN`); already-issued access tokens remain valid until `exp` |
| `OQ-05`, `OQ-06`, `OQ-09`, `OQ-10`, `OQ-16`, `OQ-17` | Password/email validation, 30-day session lifetime, Argon2id, revoked/expired-session refresh code, and scope split |

### 1.1 Approved decisions that are **not** open

The following are already fixed by `docs/specification.md` and are listed only so they are not reopened by accident:

- Access token is a JWT with `sub`, `sid`, `iat`, `exp`, maximum 15 minutes in MVP (`§2.1`).
- Refresh tokens are opaque random strings, returned in JSON only, stored only as `HMAC-SHA256(server_secret, raw_token)` server-side, and stored only in Expo SecureStore on device (`§1.4`, `§2.1`, `§6`).
- Refresh revocation is immediate; an already-issued access token remains valid until its TTL, maximum 15 minutes (`§6`).
- Deactivating a user does not invalidate an unexpired access token; it remains valid until its original `exp`. An inactive user cannot refresh and receives `401 INVALID_REFRESH_TOKEN` (`OQ-20`; main spec `§1.2`, `§2.1`, `§2.7`, `§6`).
- Revoke-all excludes the current session (`§0`, `§2.2`).
- No `users.locale`; language preference is local to the app and defaults to Persian (`fa`) regardless of device locale (`§0`, `§1.2`).
- `User.timezone` remains a server-managed valid IANA timezone and defaults to `Asia/Tehran`; registration does not accept a timezone field (approved follow-up, 2026-12-12).
- Email uniqueness is case-insensitive through `UNIQUE INDEX ... ON users (lower(email))` (`§1.2`).
- Registration accepts only `email`, `password`, and `displayName`; it rejects timezone and all other unknown fields, and does not accept a locale field (approved follow-up, 2026-12-12; §2.2).
- Login creates the session and initial refresh token in one transaction and returns `{ accessToken, refreshToken, session, user }` (`§1.4`, `§2.2`).
- Refresh rotation uses the ordered locked transaction and reuse detection procedure (`§1.4`).
- Reuse of a used, revoked, or replaced refresh token returns `401 SESSION_COMPROMISED` (`§1.4`, `§2.7`).
- The approved error codes are `VALIDATION_ERROR`, `UNAUTHORIZED`, `INVALID_CREDENTIALS`, `INVALID_REFRESH_TOKEN`, `SESSION_COMPROMISED`, `FORBIDDEN`, `NOT_FOUND`, `CATEGORY_NAME_TAKEN`, and `EMAIL_TAKEN` (`§2.7`). `INVALID_CREDENTIALS` and `EMAIL_TAKEN` were added by the decisions below.

---

## 2. Decision dashboard

The “PO decision” column records the Product Owner’s decision. The recommendation column remains for context only.

| OQ | Topic | Tier | Recommended option (proposal only) | PO decision |
|---|---|---|---|---|
| `OQ-01` | Registration response / auto-login | **P0** | User only, `201 { user }`, no auto-login | **Decided:** user only, `201 { user }`, no auto-login |
| `OQ-02` | Duplicate-email error | **P0** | `409 EMAIL_TAKEN` (new code; needs main-spec approval) | **Decided:** `409 EMAIL_TAKEN` |
| `OQ-03` | Invalid-login error | **P0** | `401 INVALID_CREDENTIALS`, identical for unknown email and wrong password | **Decided:** `401 INVALID_CREDENTIALS`, identical cases |
| `OQ-04` | Inactive-user login error | **P0** | Same generic `401 INVALID_CREDENTIALS` as `OQ-03` | **Decided:** same `401 INVALID_CREDENTIALS` as `OQ-03` |
| `OQ-05` | Password policy | **P0** | Length-first: min 12, max 128, no composition, no rotation, no trimming | **Decided:** 12–128, no composition/rotation/trimming, Unicode allowed |
| `OQ-06` | Email format/length/trimming | **P0** | Pragmatic ASCII check, trim, max 254, lowercase identity | **Decided:** pragmatic ASCII check, trim, max 254, lowercase identity |
| `OQ-09` | Refresh/session lifetimes | **P0** | 30-day absolute session; refresh expires at session expiry | **Decided:** 30-day absolute session; refresh expires with it |
| `OQ-10` | Argon2id vs bcrypt | **P0** | Argon2id with stored parameters | **Decided:** Argon2id with stored parameters and rehash-on-login |
| `OQ-12` | Login `user` / `session` fields | **P0** | Minimal explicit fields; no revoked fields on a new session | **Decided:** minimal explicit fields as specified |
| `OQ-13` | Error envelope | **P0** | `{ error: { code, message, details? } }` | **Decided:** `{ error: { code, message, details? } }` |
| `OQ-16` | Revoked/expired session refresh code | **P0** | `401 INVALID_REFRESH_TOKEN` | **Decided:** `401 INVALID_REFRESH_TOKEN` |
| `OQ-17` | Scope split for other auth flows | **P0** | Confirm separate features | **Decided:** separate features confirmed |
| `OQ-20` | Inactive-user token behavior | **P0** | Access token valid until TTL; refresh rejected with `401 INVALID_REFRESH_TOKEN` | **Decided:** access token valid until `exp`; inactive refresh → `401 INVALID_REFRESH_TOKEN` |
| `OQ-07` | `displayName` limits | P1 | 1–100 code points, reject control characters | |
| `OQ-11` | Audit mechanism | P1 | In-app `security_events` table plus structured logs | |
| `OQ-14` | Logout status/idempotency/retry | P1 | `204`, idempotent, client clears locally regardless | |
| `OQ-15` | Device metadata validation | P1 | Strict lengths + approved platform enum | |
| `OQ-23` | Session-expiry marking | P1 | Derive expiry from `expires_at`; do not mutate the session row | |
| `OQ-08` | Exact access-token TTL | P2 | 15 minutes (within the approved maximum) | |
| `OQ-18` | Grace for lost refresh response | P2 | Keep strict reuse detection for MVP | |
| `OQ-19` | `ROTATED` enum usage | P2 | Do not use it; keep the enum value reserved | |
| `OQ-21` | Rate limiting / lockout | P2 | App-level limits + `429`, no hard lockout | |
| `OQ-22` | Unknown fields / content type | P2 | Reject unknown fields; require JSON | |

---

## 3. Dependency map

Some decisions constrain others. Decide these first, or decide them as a set.

| Dependency | Effect |
|---|---|
| `OQ-13` → `OQ-02`, `OQ-03`, `OQ-04`, `OQ-16`, `OQ-20` | The error envelope must be fixed before the meaning and shape of individual error responses can be frozen. |
| `OQ-10` → `OQ-05` | If bcrypt is chosen, the 72-byte input limit forces an explicit long-password rule; Argon2id avoids that constraint. |
| `OQ-09` → `OQ-16`, `OQ-20` | Session/refresh expiry semantics determine when a refresh attempt is “expired” rather than “revoked.” |
| `OQ-01` → `OQ-02` | If registration auto-logs in, duplicate handling and response shape change. |
| `OQ-17` → scope of all other decisions | Password change/recovery and session management remain in Features 05/06; moving them into core Authentication would require a separate scope review. |
| `OQ-23` ↔ `OQ-16` | How session expiry is represented affects whether a refresh against an expired session is an “invalid token” or a distinct state. |
| `OQ-05` + `OQ-06` | Both define registration validation and must be implemented together. |
| `OQ-21` ↔ `OQ-03`, `OQ-04` | Anti-enumeration and brute-force decisions interact with login error messaging. |

---

## 4. Priority decisions — blocking Technical Design

The entries in this section formed the minimum decision set for freezing the Authentication Technical Design. All thirteen are now decided and recorded in the Decision Log (`§7`).

---

### OQ-01 — Registration response and auto-login

**Source:** Feature specification `§17.3` `OQ-01`; `§5.3`; `FR-AUTH-008`; `AC-REG-07`.

**Decision needed:** Does `POST /api/v1/auth/register` create only the user, or also a session and initial refresh token (auto-login)? What are the success status and body?

**Why it matters:** This fixes the registration contract, the mobile navigation flow, whether registration creates `user_sessions` / `refresh_tokens` rows, and how duplicate/error handling composes. It also determines whether the client stores a refresh token during registration.

**Options:**

- **A. User only, `201 { user }`, no tokens.** The client routes to login after success.
- **B. Auto-login, `201 { accessToken, refreshToken, session, user }`.** The server creates the user, session, and initial refresh token atomically.
- **C. User only, `201 { user }`, then the client explicitly calls login.** The server contract stays registration-only; the client performs a second request.

**Trade-offs:**

- **A** is the smallest change from the approved text (“Creates user”), keeps registration and session establishment separate, and avoids duplicating the login transaction. It adds one user step.
- **B** gives the best first-run UX and fewer requests, but expands the approved registration contract, duplicates login transaction/error semantics, and creates session state before the client has necessarily stored the token. It is not authorized by the current main specification.
- **C** preserves the simple server contract and can still feel seamless if the client immediately calls login. It is effectively A with an extra request and does not make registration itself session-creating.

**Recommendation:** **A — user only, `201 { user }`, no auto-login.** Justification: it matches the approved “Creates user” behavior, avoids inventing session issuance on an endpoint the main specification does not describe that way, and keeps registration and login independently testable. If seamless UX is required, C is the lower-risk alternative because it does not change the server's registration semantics. B should be chosen only by an explicit product decision that expands the registration contract.

**Technical Design impact:** **Blocking (P0).** The endpoint contract and the mobile post-registration flow cannot be finalized without this.

---

### OQ-02 — Duplicate-email error

**Source:** Feature specification `§17.3` `OQ-02`; `§5.2`; `FR-AUTH-007`; `§12.2`; `AC-REG-04`.

**Decision needed:** What HTTP status, error code, and body are returned when registration uses an email that already exists (including a different letter case)?

**Why it matters:** The client must show a correct message and offer login; contract tests need a stable branch; the approved error table has no email-conflict code; the choice affects API consistency and how much the endpoint reveals about existing accounts.

**Options:**

- **A. `409 Conflict` with a new code such as `EMAIL_TAKEN` (or `EMAIL_ALREADY_EXISTS`).** The message is generic and contains no account data.
- **B. `400 VALIDATION_ERROR` with a field-level detail indicating the email is already registered.**
- **C. Reuse an existing code that is semantically wrong (for example `FORBIDDEN` or `NOT_FOUND`).**

**Trade-offs:**

- **A** uses correct resource-conflict semantics and mirrors the existing `409 CATEGORY_NAME_TAKEN` precedent. It requires explicitly adding a new error code to the approved error table, and it still reveals that the email exists (an inherent property of duplicate-registration checks).
- **B** requires no new code and fits the existing validation envelope, but conflates syntax validation with uniqueness and gives monitoring a less precise signal.
- **C** is semantically wrong and should not be selected.

**Recommendation:** **A — `409` with `EMAIL_TAKEN`.** Justification: it is the clearest contract for “the request is valid but conflicts with existing state,” and the API already uses `409` for the analogous category-name conflict. If the Product Owner wants zero new error codes, B is the fallback. In either case, the response must not include account details, and the behavior must be identical for case variants.

**Technical Design impact:** **Blocking (P0).** Registration error handling and tests depend on it; accepting a new code also requires main-specification review.

---

### OQ-03 — Invalid-login error

**Source:** Feature specification `§17.3` `OQ-03`; `§6.4`; `§12.4`; `AC-LOG-04`.

**Decision needed:** What status, code, and message are returned for an unknown email or a wrong password? Must the two cases be indistinguishable? What timing behavior is required?

**Why it matters:** This is the login failure contract and the primary account-enumeration surface. It affects client branching, support messaging, security testing, logging, and interaction with rate limiting (`OQ-21`).

**Options:**

- **A. `401` with a new `INVALID_CREDENTIALS` code.** Use an identical body for unknown email and wrong password. Perform a dummy password-hash verification for unknown emails to reduce timing differences.
- **B. `401 UNAUTHORIZED` reused with a generic message.**
- **C. `400 VALIDATION_ERROR`, or `403` for a wrong password.**

**Trade-offs:**

- **A** is precise, supports anti-enumeration, and keeps `UNAUTHORIZED` reserved for access-token failures. It adds a new code and requires care to equalize timing and messaging.
- **B** avoids a new code, but `UNAUTHORIZED` is defined for a missing/invalid/expired access token; overloading it makes logs, tests, and client handling ambiguous.
- **C** is semantically wrong and, for `403`, can disclose that the email exists.

**Recommendation:** **A — `401 INVALID_CREDENTIALS`, identical for unknown email and wrong password.** Justification: it gives the client one stable, non-enumerating branch and preserves the approved meaning of `UNAUTHORIZED`. Combine it with the rate-limiting decision (`OQ-21`) and with a dummy hash verification for unknown accounts.

**Technical Design impact:** **Blocking (P0).** Login error handling, client branching, and security tests depend on it; a new code requires main-specification review.

---

### OQ-04 — Inactive-user login error

**Source:** Feature specification `§17.3` `OQ-04`; `§6.4`; `§10.8`; `FR-AUTH-010`; `AC-LOG-03`.

**Decision needed:** What status, code, and message are returned when an otherwise valid login belongs to an inactive user? Should it be distinguishable from invalid credentials?

**Why it matters:** The answer determines whether the API discloses account state, how support handles deactivated users, and whether login error handling can share one branch with `OQ-03`.

**Options:**

- **A. Same generic `401 INVALID_CREDENTIALS` as `OQ-03`.** Do not disclose that the account exists but is inactive. Log the reason server-side.
- **B. `403 FORBIDDEN` with a new `ACCOUNT_INACTIVE` code.** Clear user-facing reason; discloses account state.
- **C. `401` with a new `ACCOUNT_INACTIVE` code.** Discloses state while using an authentication status.

**Trade-offs:**

- **A** gives the strongest anti-enumeration behavior and the simplest client logic, but legitimate deactivated users receive no explanation and support must investigate.
- **B** gives the best support/UX clarity, but confirms to any caller that the email exists and is deactivated, which is a privacy/security trade-off.
- **C** has the same disclosure as B without the cleaner `403` semantics.

**Recommendation:** **A — same generic `401 INVALID_CREDENTIALS` as `OQ-03`.** Justification: it avoids account-state disclosure and keeps all login failures on one branch. If the Product Owner prioritizes user support over non-disclosure, B is the explicit alternative, with the disclosure accepted and rate limiting applied. In no case should the response reveal whether the password was correct for an inactive account.

**Technical Design impact:** **Blocking (P0).** Login error handling and tests depend on it.

---

### OQ-05 — Password policy

**Source:** Feature specification `§17.3` `OQ-05`; `§11`; `FR-AUTH-006`; `SEC-AUTH-02`.

**Decision needed:** What are the minimum and maximum password lengths, composition rules, Unicode handling, trimming behavior, breach-check requirements, and rotation policy?

**Why it matters:** Password policy is enforced at registration and applies to password change/recovery. It affects validation schemas, UX, hashing cost, denial-of-service resistance, and the interaction with the chosen hash algorithm (`OQ-10`).

**Options:**

- **A. Length-first, NIST-aligned:** minimum 12 characters, maximum 128 characters, no upper/lower/digit/symbol composition rules, no periodic rotation, allow Unicode, do not trim or alter the input, and defer breached-password screening.
- **B. Composition rules:** minimum 12 characters with required upper/lower/digit/symbol classes.
- **C. Passphrase-first:** minimum 16 characters, no composition rules, maximum 128.

**Trade-offs:**

- **A** is usable, evidence-aligned, and avoids composition rules that often produce predictable patterns. A 128-character maximum prevents hashing DoS; a 12-character minimum is a reasonable step above the common 8-character minimum for a consumer app without MFA.
- **B** is familiar to users and auditors, but worsens UX and has not been shown to produce stronger passwords than a length-first policy.
- **C** is stronger against guessing but adds friction and may reduce registration completion.

**Recommendation:** **A — minimum 12, maximum 128, no composition, no rotation, no trimming, Unicode allowed.** Justification: a length-first policy is the modern baseline, reduces weak-pattern behavior, and pairs cleanly with Argon2id. Breached-password screening can be added later without changing the core rule. If bcrypt is chosen in `OQ-10`, the 72-byte input limit must be handled explicitly (see that entry).

**Technical Design impact:** Blocking (P0) at decision time. The policy is resolved and is now shared by registration and the separate Feature 05 password-change and Feature 06 recovery slices.

---

### OQ-06 — Email format, length, and trimming

**Source:** Feature specification `§17.3` `OQ-06`; `§11`; `FR-AUTH-002`; `AC-REG-01`…`AC-REG-06`.

**Decision needed:** What syntax is accepted, what is the maximum length, is surrounding whitespace trimmed, and are Unicode/IDN addresses allowed?

**Why it matters:** Email is the account identifier and the unique key. Validation affects registration success rates, canonicalization, case-insensitive uniqueness, and future email delivery. It must be consistent between registration and login.

**Options:**

- **A. Pragmatic ASCII check:** trim surrounding whitespace; require exactly one `@`; require a non-empty local part and domain; require a dot in the domain; reject spaces and control characters; maximum 254 characters; canonicalize to lowercase for identity.
- **B. Full RFC 5322 parsing:** quoted local parts, comments, and other rare forms.
- **C. Minimal check:** contains `@` and fits within 254 characters.

**Trade-offs:**

- **A** covers the overwhelming majority of real addresses, is easy to test, and matches the approved `lower(email)` uniqueness rule. It rejects rare but technically valid addresses.
- **B** is maximally correct but complex, hard to test, and usually unnecessary for a consumer app.
- **C** is too permissive and allows invalid data that would complicate email delivery and account recovery.

**Recommendation:** **A — pragmatic ASCII, trimmed, maximum 254 characters, lowercase identity.** Justification: it is interoperable, testable, and consistent with the approved uniqueness rule. Do not trim internal characters, and do not implement full RFC parsing in MVP. The approved spec mandates lowercase canonicalization even though the local part is technically case-sensitive.

**Technical Design impact:** **Blocking (P0).** Registration/login validation and uniqueness tests depend on it.

---

### OQ-09 — Refresh-token and absolute session lifetimes

**Source:** Feature specification `§17.3` `OQ-09`; `§7.2`; `§10.6`; `FR-AUTH-012`; `AC-TOK-01`.

**Decision needed:** What is the refresh-token lifetime, what is the absolute session lifetime, and does refresh extend the session?

**Why it matters:** These values populate `user_sessions.expires_at` and `refresh_tokens.expires_at`, drive cleanup and re-authentication frequency, and define the security exposure window. The current `.env.example` values are placeholders, not approved requirements.

**Options:**

- **A. 30-day absolute session; refresh token expires at session expiry.** A rotated refresh token inherits the session's remaining lifetime; refresh never extends the absolute session.
- **B. 7-day absolute session and 7-day refresh.** Shorter exposure; more frequent re-login.
- **C. 90-day absolute session; 30-day refresh, never beyond the session.** Longer convenience; larger exposure and more complex invariants.

**Trade-offs:**

- **A** balances mobile convenience and security: rotation plus reuse detection makes a 30-day refresh lifetime defensible, and the absolute cap is simple to reason about.
- **B** is more conservative but may annoy users of a daily task app and increase login support.
- **C** maximizes convenience but widens the theft window and adds a second expiry dimension that must be tested carefully.

**Recommendation:** **A — 30-day absolute session, refresh token expiring with the session.** Justification: it fits a personal productivity app, keeps a single absolute boundary, and relies on rotation/reuse detection plus the 15-minute access-token cap for defense in depth. Access-token TTL remains `≤15` minutes.

**Technical Design impact:** **Blocking (P0).** Login/refresh expiry values and cleanup/test fixtures depend on it.

---

### OQ-10 — Argon2id vs bcrypt

**Source:** Feature specification `§17.3` `OQ-10`; `§13`; `FR-AUTH-006`; `SEC-AUTH-02`; main spec `§1.2`.

**Decision needed:** Which password-hashing algorithm and parameters are approved, and how are parameter upgrades/rehashes handled?

**Why it matters:** This is a security ADR decision. It determines dependencies, native-build requirements, hash-string format, maximum supported password length, test fixtures, and operational cost.

**Options:**

- **A. Argon2id** with memory/iteration/parallelism parameters recorded with the hash, and rehash-on-login when parameters change.
- **B. bcrypt** with a cost factor of at least 12, plus an explicit rule for passwords longer than 72 bytes (reject, or pre-hash with a documented scheme).
- **C. bcrypt via a pure-JavaScript implementation** for build portability, with the same 72-byte handling.

**Trade-offs:**

- **A** is memory-hard, OWASP-preferred, and has no 72-byte truncation problem, at the cost of native-module/build and per-request memory cost.
- **B** is mature and widely deployed, but has lower memory hardness and a hard 72-byte input limit that must not be handled by silent truncation.
- **C** avoids native builds but is slower, more CPU-bound, and still has the 72-byte limit.

**Recommendation:** **A — Argon2id with parameters stored in the hash string and a rehash-on-login path.** Justification: it provides the strongest practical resistance, avoids bcrypt's length trap, and supports future parameter upgrades. If native builds are a hard constraint, choose B with an explicit long-password rule; never silently truncate.

**Technical Design impact:** **Blocking (P0).** Security ADR, dependencies, and hash-format tests depend on it.

---

### OQ-12 — Login `user` and `session` payload fields

**Source:** Feature specification `§17.3` `OQ-12`; `§14.4`; `FR-AUTH-013`; `AC-LOG-01`; `AC-LOG-06`.

**Decision needed:** What exact fields belong in the `user` and `session` objects returned by login?

**Why it matters:** The client must model the response, tests must assert it, and the shape must not leak secrets. It also affects consistency with the separate Feature 06 `GET /sessions` contract.

**Options:**

- **A. Minimal explicit fields:**
  - `user`: `id`, `email`, `displayName`, `timezone`, `isActive`, `createdAt`, `updatedAt`.
  - `session`: `id`, `createdAt`, `lastSeenAt`, `expiresAt`, `device { deviceId, label, platform, appVersion }`.
  - Omit revoked fields because a newly created session is active.
- **B. Reuse the full `GET /sessions` item shape:** add `isCurrent`, `status`, `revokedAt`, `revokedReason` (always active/null at login).
- **C. Return only identifiers and tokens; the client fetches profile data separately.** No `/me` endpoint is currently approved.

**Trade-offs:**

- **A** is small, stable, and avoids always-null fields; it slightly diverges from the session-list shape and requires explicit client mapping.
- **B** gives one shared shape and future-proofing, but sends fields that are meaningless at login and couples the login contract to session management.
- **C** minimizes the response but adds an unapproved endpoint and an extra round trip.

**Recommendation:** **A — minimal explicit fields.** Justification: it matches the approved top-level keys and the feature specification's proposed shape, keeps the payload lean, and avoids inventing an endpoint. Nullability must be explicit, and the payload must never include password hashes, token hashes, raw secrets, or locale.

**Technical Design impact:** **Blocking (P0).** Response schemas, client models, and contract tests depend on it.

---

### OQ-13 — Error response envelope

**Source:** Feature specification `§17.3` `OQ-13`; `§12.3`; `FR-AUTH-034`; `SEC-AUTH-10`.

**Decision needed:** What is the JSON error envelope, including field names, optional validation details, and content type?

**Why it matters:** The mobile client must parse errors reliably, tests must assert a stable shape, and all auth endpoints must behave consistently. The existing backend already returns `{ error: { code, message } }`.

**Options:**

- **A. `{ "error": { "code": "CODE", "message": "...", "details"?: ... } }`** with `application/json`.
- **B. Flat `{ "code": "...", "message": "..." }`.**
- **C. RFC 7807 `application/problem+json`** with `type`, `title`, `status`, `detail`, `instance`, and a code extension.

**Trade-offs:**

- **A** matches the current backend convention, is extensible for field-level validation, and keeps a stable machine-readable `code`. It requires careful sanitization of `details`.
- **B** is simplest but has less room for structured details and differs from the existing backend.
- **C** is a recognized standard but departs from the current backend, adds content-type handling, and requires more client changes.

**Recommendation:** **A — `{ error: { code, message, details? } }`.** Justification: it is already the implemented convention, the stable `code` is sufficient for client branching, and optional `details` can carry validation field paths without changing the top-level shape. Messages must remain human-readable and contain no secrets or internals.

**Technical Design impact:** **Blocking (P0).** All auth error responses and client parsing depend on it.

---

### OQ-16 — Refresh error for a revoked or expired session

**Source:** Feature specification `§17.3` `OQ-16`; `§8.2`; `§12.2`; `§14.5`; `AC-REF-05`.

**Decision needed:** What status/code is returned when refresh is attempted against a revoked or expired session and the presented token is not a reuse case?

**Why it matters:** The client needs one reliable branch for “re-authenticate,” and the server must not confuse ordinary revocation with a compromise signal. The choice affects monitoring and security alerts.

**Options:**

- **A. `401 INVALID_REFRESH_TOKEN`.** Reuse the approved code for invalid refresh credentials.
- **B. `401 SESSION_COMPROMISED`.** Use the reuse/attack code.
- **C. A new `401 SESSION_REVOKED` code.** Precise, but adds a client branch.

**Trade-offs:**

- **A** keeps the client behavior identical to other refresh failures, requires no new code, and avoids implying an attack. The approved meaning of `INVALID_REFRESH_TOKEN` already covers revoked refresh tokens, and session revocation revokes those tokens.
- **B** conflates revocation with compromise, can trigger unnecessary alerts, and may show a misleading “session compromised” message.
- **C** has precise semantics but expands the error contract for no client-visible benefit, since the action is the same.

**Recommendation:** **A — `401 INVALID_REFRESH_TOKEN`.** Justification: the client action is identical (clear local state and re-authenticate), and the approved code already covers invalid/revoked refresh credentials. Record the session revocation reason server-side. Do not use `SESSION_COMPROMISED` unless reuse is actually detected.

**Technical Design impact:** **Blocking (P0).** Refresh error handling and client branching depend on it.

---

### OQ-17 — Scope split for password change, password reset, and session management

**Source:** Feature specification `§17.3` `OQ-17`; `§2.3`; `§10.4`; `§14.8`.

**Question at the time:** Confirm whether password change, password reset, and advanced session management are separate feature slices rather than part of Authentication.

**Current status:** Resolved. Password change is Feature 05; password recovery and advanced session management are separately approved in Feature 06. The Product Owner's 2026-12-12 OQ-AS-01/OQ-AS-02 decisions supersede the earlier recovery deferral; OQ-17 remains only the core Authentication scope boundary.

**Why it mattered at decision time:** Scope determined what the Authentication Technical Design should cover and whether core Authentication remained reviewable as one slice. The main specification lists the endpoints together, while the core Authentication feature excludes the separately scoped flows.

**Options:**

- **A. Separate features.** Authentication covers registration, login, refresh, logout, and token validation only. Password change/reset and session listing/revocation get their own specifications and Technical Designs.
- **B. One combined Authentication feature.** Include all auth/session endpoints in this feature.
- **C. Hybrid.** Include password change in Authentication; keep password reset and session management separate.

**Trade-offs:**

- **A** keeps the feature small and reviewable, avoids duplicating future feature specs, and preserves the documented revocation dependencies. It requires additional specifications before those endpoints can be implemented.
- **B** keeps the whole auth domain together but greatly expands scope, mixes core lifecycle with UX-heavy flows, and delays the first implementation.
- **C** groups related password flows but leaves session management split and is less clean than A.

**Decision:** **A — keep separate features.** The original rationale remains: preserve a reviewable core Authentication design and avoid duplicating feature contracts. Features 05 and 06 now define the separate change-password, recovery, and session-management behavior; the shared revocation effects remain dependencies of core Authentication.

**Technical Design impact:** This was a P0 blocker at decision time and is resolved. The core Authentication scope remains separate from Features 05 and 06.

---

### OQ-20 — Inactive-user token behavior

**Source:** Feature specification `§17.3` `OQ-20`; `§10.8`; `§8.2`; `FR-AUTH-024`; `AC-REF-06`.

**Status:** **Decided** (Product Owner, 2026-12-05).

**Decision:** Two coupled points are decided together:

1. **Access-token validity after deactivation.** An already-issued access token remains valid until its original expiration time, even if its user becomes inactive. Access-token validation remains stateless: it verifies signature and `exp` and does not consult user active state.
2. **Refresh response for an inactive user.** An inactive user cannot refresh. A refresh attempt returns `401 INVALID_REFRESH_TOKEN` and issues no new access or refresh token. The user’s refresh tokens/sessions must not permit further token renewal while the user is inactive.

**Rationale:** This preserves the approved access-token revocation window, avoids a per-request database lookup on every protected endpoint, and gives the client one refresh-failure branch. It also prevents a deactivated account from extending its session while accepting the documented maximum access-token window.

**Contract impact:** No new error code or HTTP status is introduced. `INVALID_REFRESH_TOKEN` (401) now explicitly covers the inactive-user refresh case. The existing access-token contract is unchanged apart from making the deactivation case explicit.

**Session-row note:** OQ-20 does not require a specific session-row revocation event or reason on deactivation. The required outcome is enforced by rejecting refresh while `is_active` is false. Whether a future deactivation/admin flow also marks sessions revoked is outside this decision and this feature scope.

**Documents updated:** Main spec `§1.2`, `§2.1`, `§2.2`, `§2.7`, `§6`, `§7`; feature spec `§4.3`, `§7.1`, `§7.3`, `§7.5`, `§8.1`, `§8.2`, `§10.2`, `§10.4`, `§10.8`, `§12`, `§13`, `§14.5`, `§14.7`, `§15`, `§17.3`, `§17.4`, `§20`.

**Technical Design impact:** **Resolved.** Technical Design may implement the inactive-user behavior without a per-request active-user check for access tokens and with `401 INVALID_REFRESH_TOKEN` on refresh.

---

## 5. Remaining decisions

These are detailed to the same standard but can be staged after the priority set.

---

### OQ-07 — `displayName` length and character rules

**Source:** Feature specification `§17.3` `OQ-07`; `§11`; `FR-AUTH-003`.

**Decision needed:** What is the maximum `displayName` length, and are any characters restricted?

**Why it matters:** Validation, storage, UI rendering, and tests. PostgreSQL `text` has no practical limit, so the product rule is the only guard.

**Options:**

- **A. 1–100 Unicode code points after trimming; reject control characters; allow Unicode letters, marks, spaces, and punctuation.**
- **B. 1–50 code points.** Tighter UI fit; more likely to reject legitimate names.
- **C. 1–255 code points.** Very permissive; risks layout/abuse issues.

**Trade-offs:**

- **A** fits most names, avoids abusive lengths, and does not impose a fragile character whitelist.
- **B** is safer for narrow layouts but may reject real names.
- **C** is unnecessarily permissive for a display label.

**Recommendation:** **A — 1–100 code points after trim, reject control characters.** Justification: generous enough for real names, bounded for UI safety, and simple to validate and test.

**Technical Design impact:** **P1 — deferrable for Technical Design start; blocks the final registration validation schema and UI constraints.**

---

### OQ-08 — Exact access-token TTL

**Source:** Feature specification `§17.3` `OQ-08`; `§7.1`; `FR-AUTH-016`.

**Decision needed:** What exact access-token lifetime is used, within the approved maximum of 15 minutes?

**Why it matters:** Refresh frequency, network load, and the stolen-token window.

**Options:**

- **A. 15 minutes.**
- **B. 10 minutes.**
- **C. 5 minutes.**

**Trade-offs:**

- **A** minimizes refresh churn and is the approved maximum; the stolen-token window is largest but still bounded.
- **B** balances load and exposure.
- **C** minimizes exposure but increases refresh traffic and failure surface on poor networks.

**Recommendation:** **A — 15 minutes.** Justification: it is within the approved bound, reduces mobile refresh churn, and the refresh rotation/reuse-detection controls carry the main security load. The value should still be recorded as a configuration decision.

**Technical Design impact:** **P2 — deferrable.** Any value at or below 15 minutes conforms to the approved maximum.

---

### OQ-11 — Audit mechanism

**Source:** Feature specification `§17.3` `OQ-11`; `§8.6`; `FR-AUTH-036`; `SEC-AUTH-08`.

**Decision needed:** What does “audit” mean for reuse detection and related security events: which entity/table or destination, which fields, what retention, and which events are in scope?

**Why it matters:** Reuse detection must record an audit event, but the approved data model defines no audit entity. The mechanism affects the database schema, transactional behavior, privacy, retention, and testability.

**Options:**

- **A. In-app `security_events` table** with event type, `user_id`, `session_id`, token family/token identifiers, IP, user agent, timestamp, and sanitized metadata; optionally mirrored to structured logs.
- **B. Structured application logs only**, shipped to the deployment's log pipeline/SIEM.
- **C. External audit/security service.**

**Trade-offs:**

- **A** is queryable, durable, testable, and can participate in the same transaction as revocation. It adds schema, retention, and PII-handling obligations.
- **B** is simple and avoids schema work, but retention/query/immutability depend on infrastructure and may not be transactional with the revocation.
- **C** gives strong separation/immutability but adds infrastructure, cost, and vendor coupling.

**Recommendation:** **A — a small in-app security-events table plus structured logs.** Justification: the approved reuse behavior requires a durable, reviewable trail; a minimal table is proportionate for MVP. Record token/session identifiers only, never raw tokens or hashes; confirm retention (for example 90–180 days) with privacy/legal input.

**Technical Design impact:** **P1 — deferrable for Technical Design skeleton; blocks reuse-detection completion.**

---

### OQ-14 — Logout status, idempotency, and retry policy

**Source:** Feature specification `§17.3` `OQ-14`; `§9.1`–`§9.3`; `FR-AUTH-030`; `AC-OUT-04`.

**Decision needed:** What is the logout success status/body? Is logout idempotent for a repeated call or an already-revoked session? What retry policy applies when the client cannot reach the server?

**Why it matters:** The client must clear local state correctly, tests need a stable response, and the server must define behavior for repeated or expired calls.

**Options:**

- **A. `204 No Content`; idempotent for a valid access token; client clears local state regardless and makes a single best-effort attempt.**
- **B. `200 { "success": true }`; idempotent; same client behavior.**
- **C. `401` or `409` when the session is already revoked/expired; client still clears local state.**

**Trade-offs:**

- **A** is standard and body-free; idempotency requires treating an already-revoked current session as success.
- **B** gives an explicit body for clients that prefer one, at the cost of a slightly larger response.
- **C** reports strict state but can make a successful prior logout appear as a failure and complicates the client.

**Recommendation:** **A — `204`, idempotent, best-effort client call.** Justification: logout is a local security action; a clean, body-free success plus idempotency avoids false failures. The client must clear SecureStore and in-memory state regardless, using a short timeout and no UI-blocking automatic retry. Residual risk: if the device is offline, the server refresh token remains valid until expiry or another revocation; accept this unless a queued-revocation requirement is approved.

**Technical Design impact:** **P1 — deferrable for Technical Design start; blocks the final logout contract.**

---

### OQ-15 — Device metadata validation

**Source:** Feature specification `§17.3` `OQ-15`; `§10.7`; `FR-AUTH-009`.

**Decision needed:** What validation applies to `deviceId`, `label`, `platform`, and `appVersion`?

**Why it matters:** Input validation, storage, the separate Feature 06 session-list contract, and abuse resistance. The `platform` enum is already exposed in the `GET /sessions` contract.

**Options:**

- **A. Strict:** `deviceId` opaque up to 128 characters; `label` trimmed up to 100 characters; `platform` in `ios | android | unknown` (absent/null allowed); `appVersion` up to 32 characters with a loose version pattern; reject control characters.
- **B. Permissive:** free-text up to 255 characters; platform not strictly validated.
- **C. Ignore device metadata in MVP; store nulls.**

**Trade-offs:**

- **A** keeps stored metadata clean and compatible with the session-list contract; it may reject unusual client values.
- **B** is tolerant but invites junk data and inconsistent analytics.
- **C** is simplest but loses device differentiation in the planned session list.

**Recommendation:** **A — strict, with the approved platform enum.** Justification: the session-list contract already fixes the platform values; strict validation now avoids a later migration. Publish the exact limits in the API schema.

**Technical Design impact:** **P1 — deferrable for Technical Design start; blocks strict request validation and final session metadata.**

---

### OQ-23 — Session-expiry representation

**Source:** Feature specification `§17.3` `OQ-23`; `§7.4`; `§10.4`; `§10.6`; `AC-SESS-03`.

**Decision needed:** On session expiry, is the session row explicitly marked with `revoked_at` and reason `EXPIRED`, or is expiry derived only from `expires_at`?

**Why it matters:** It affects session status semantics, `GET /sessions` filtering/display, auditability, and whether a background cleanup job is needed. The approved `GET /sessions` status derivation is: revoked if `revoked_at` is set; otherwise expired if `expires_at <= now()`; otherwise active.

**Options:**

- **A. Derive expiry only from `expires_at`.** Do not mutate the session row on expiry; status derivation already exposes “expired.”
- **B. Lazily mark the session row** `revoked_at = now(), revoked_reason = 'EXPIRED'` when an expired session is observed (for example on refresh).
- **C. Scheduled job marks expired sessions.**

**Trade-offs:**

- **A** is the simplest and most faithful to the approved display derivation; no session-row mutation is implied. `revoked_reason` stays null for expired sessions, so an explicit audit trail requires a separate event if needed.
- **B** gives an explicit reason and audit row, but under the approved status logic setting `revoked_at` would change the displayed status from “expired” to “revoked,” unless status logic special-cases `EXPIRED`; it also mutates on an observation path.
- **C** gives explicit audit history but adds job/idempotency complexity and has the same status-display conflict as B.

**Recommendation:** **A — derive expiry from `expires_at`; do not mutate the session row.** Justification: the approved status derivation treats `revoked_at` and `expires_at` as distinct signals. Mutating `revoked_at` for expiry would imply an unapproved revocation event and change the displayed status. If an explicit expiry audit event is required, record it as an audit event rather than changing the session's revocation state.

**Technical Design impact:** **P1 — deferrable for Technical Design start; blocks the session-expiry implementation.**

---

### OQ-18 — Grace or idempotency for a lost refresh response

**Source:** Feature specification `§17.3` `OQ-18`; `§8.5`; `AC-REF-09`.

**Decision needed:** Is strict reuse detection final, or is a grace/idempotency mechanism allowed when the server rotated successfully but the client never received the new pair?

**Why it matters:** Strict reuse detection can revoke a legitimate session on a flaky network. A grace mechanism weakens the reuse-detection guarantee and adds state/protocol complexity.

**Options:**

- **A. Strict reuse detection.** No grace; a replay of the old token is treated as reuse.
- **B. Short idempotency window.** A replay of the same token within a short window returns the same new pair (or at least does not revoke).
- **C. Attempt-count tolerance.** Allow the old token one additional use before treating it as reuse.

**Trade-offs:**

- **A** is simplest and strongest against token theft; it has the worst UX on lost responses and can create support burden.
- **B** improves UX but creates a window in which a stolen old token can be used, and it requires storing/replaying the issued pair or a safe equivalent.
- **C** also weakens detection and is less precise than B.

**Recommendation:** **A — keep strict reuse detection for MVP.** Justification: the approved specification defines strict reuse detection and no grace mechanism; adding one changes the security model and requires a main-specification change. Revisit B after MVP with telemetry on reuse-triggered logouts.

**Technical Design impact:** **P2 — deferrable; resolve before production hardening.**

---

### OQ-19 — `ROTATED` revocation reason

**Source:** Feature specification `§17.3` `OQ-19`; `§7.4`; main spec `§1.1`, `§1.4`.

**Decision needed:** When is `refresh_token_revoked_reason.ROTATED` used, given that the approved rotation procedure says a rotated token must set `used_at` and `replaced_by_token_id` and must not set `revoked_at` or `revoked_reason`?

**Why it matters:** Enum/schema consistency and query/reporting clarity. The value exists but the approved procedure never sets it.

**Options:**

- **A. Do not use `ROTATED`.** Rotation is represented by `used_at` and `replaced_by_token_id`; the enum value remains reserved/unused.
- **B. Use `ROTATED` instead of** `used_at`/`replaced_by_token_id`.
- **C. Set `revoked_at`/`revoked_reason = 'ROTATED'` in addition to** `used_at`/`replaced_by_token_id`.

**Trade-offs:**

- **A** follows the approved procedure and preserves the partial unique index semantics; the enum value is unexplained but harmless.
- **B** contradicts the approved procedure and breaks the rotation-state queries.
- **C** contradicts “do not set `revoked_at` or `revoked_reason`” and can interfere with the state-active predicate/index semantics.

**Recommendation:** **A — do not use `ROTATED` in MVP.** Justification: it is the only option consistent with the approved rotation procedure and the deterministic partial index. Document the value as reserved and revisit only through a specification change.

**Technical Design impact:** **P2 — deferrable; clarification only.**

---

### OQ-21 — Rate limiting, lockout, and brute-force protection

**Source:** Feature specification `§17.3` `OQ-21`; `SEC-AUTH-14`.

**Decision needed:** Are rate limiting, lockout, and brute-force protections required for MVP? At what layer, with what thresholds, and with what API error contract?

**Why it matters:** Login, registration, and refresh are the highest-risk endpoints. The decision affects production security, infrastructure, client handling of throttling, and whether a new error code/status is needed.

**Options:**

- **A. Application-level limits** per IP and per identifier (email) on login/register/refresh, returning `429 TOO_MANY_REQUESTS` with `Retry-After`; no hard account lockout.
- **B. Infrastructure/WAF limits only.** The edge returns 429; the API defines no contract.
- **C. Account lockout after N failures**, with timed or email-based unlock.

**Trade-offs:**

- **A** is portable, testable, and consistent across deployments; it needs shared state (for example a store) and a new error code.
- **B** requires no application code but makes behavior deployment-dependent and hard to test locally.
- **C** resists brute force but enables denial of service against a known email, adds support load, and may require email delivery.

**Recommendation:** **A — application-level limits with `429`, no hard lockout.** Justification: it protects the highest-risk endpoints without creating a lockout-based denial-of-service vector. Choose conservative thresholds and use generic login errors (`OQ-03`/`OQ-04`) so throttling does not become an enumeration oracle.

**Technical Design impact:** **P2 — deferrable for Technical Design; blocks production readiness.**

---

### OQ-22 — Unknown request fields and content type

**Source:** Feature specification `§17.3` `OQ-22`; `§11`.

**Decision needed:** Should unknown request fields be rejected or ignored? What happens with a wrong or missing `Content-Type`?

**Why it matters:** Validation strictness, forward compatibility, attack surface, and the error contract.

**Options:**

- **A. Strict:** reject unknown fields with `400 VALIDATION_ERROR` (details list field paths); require `Content-Type: application/json`; wrong type → `415` if a new code is approved, otherwise `400`.
- **B. Ignore unknown fields; require JSON;** wrong type → `400`.
- **C. Lenient:** accept unknown fields and missing/incorrect content type.

**Trade-offs:**

- **A** catches client bugs, typos, and malformed probing; it may break older clients and may add a new error code.
- **B** is forward-compatible and simpler; it silently ignores mistakes.
- **C** is the weakest and is not recommended for auth endpoints.

**Recommendation:** **A — strict for auth endpoints.** Justification: the auth client is under product control, and strict schemas reduce ambiguity and attack surface. Use `400 VALIDATION_ERROR` for unknown fields; use `415` only if the Product Owner approves an `UNSUPPORTED_MEDIA_TYPE` code, otherwise return `400`.

**Technical Design impact:** **P2 — deferrable; resolve before strict validation.**

---

## 6. Minimum decision set to start Technical Design

Technical Design for Authentication may rely on the decided items. No prioritized item remains open.

| Order | OQ | Why it matters | Status |
|---:|---|---|---|
| 1 | `OQ-17` | Defines the feature boundary and therefore the design scope. | Decided |
| 2 | `OQ-13` | Defines the error envelope used by every other error decision. | Decided |
| 3 | `OQ-01` | Defines the registration endpoint. | Decided |
| 4 | `OQ-02` | Defines the duplicate-email failure. | Decided |
| 5 | `OQ-03` | Defines the invalid-login failure. | Decided |
| 6 | `OQ-04` | Defines the inactive-user login failure. | Decided |
| 7 | `OQ-05` | Defines password validation and hashing inputs. | Decided |
| 8 | `OQ-06` | Defines email validation and canonical identity. | Decided |
| 9 | `OQ-09` | Defines session/refresh expiry values. | Decided |
| 10 | `OQ-10` | Defines the password-hash implementation. | Decided |
| 11 | `OQ-12` | Defines the login response schema. | Decided |
| 12 | `OQ-16` | Defines the revoked/expired-session refresh failure. | Decided |
| 13 | `OQ-20` | Defines inactive-user token behavior and refresh failure. | Decided |

These can proceed in parallel or be decided later:

- `OQ-07`, `OQ-11`, `OQ-14`, `OQ-15`, `OQ-23` — before the related sub-feature is complete.
- `OQ-08`, `OQ-18`, `OQ-19`, `OQ-21`, `OQ-22` — deferrable / before production.

---

## 7. Decision log

Record only explicit Product Owner decisions here. An empty row means the question remains **Open**.

| OQ / follow-up | Decision (option or modified option) | Rationale | Documents to update | Decided by | Date |
|---|---|---|---|---|---|
| `OQ-01` | Registration creates only the user and returns `201 { user }`; no session, tokens, or auto-login. | Smallest contract consistent with “Creates user”; keeps registration and login independently testable. | Main spec §2.2; feature spec §4.1, §5, §14.3, §15.1 | Product Owner | 2026-12-05 |
| `OQ-02` | Duplicate email (any case) returns `409 EMAIL_TAKEN`; no second account and no mutation. | Correct resource-conflict semantics; mirrors the existing `409 CATEGORY_NAME_TAKEN` precedent. | Main spec §2.7; feature spec §4.1, §5.2, §12, §14.3, §15.1 | Product Owner | 2026-12-05 |
| `OQ-03` | Unknown email and wrong password both return `401 INVALID_CREDENTIALS` with an identical response; unknown email performs a dummy hash verification. | Prevents account enumeration while preserving `UNAUTHORIZED` for access-token failures. | Main spec §2.7; feature spec §4.2, §6.4, §12, §14.4, §15.2 | Product Owner | 2026-12-05 |
| `OQ-04` | Inactive user at login returns the same `401 INVALID_CREDENTIALS` response as `OQ-03`. | Avoids account-state disclosure and keeps login failures on one client branch. | Main spec §2.7; feature spec §4.2, §6.4, §10.8, §12, §14.4, §15.2 | Product Owner | 2026-12-05 |
| `OQ-05` | Password policy: 12–128 characters, Unicode allowed, no composition rules, no periodic rotation, no trimming or alteration; breached-password screening deferred. | Length-first policy is usable and evidence-aligned; the maximum bounds hashing cost. | Main spec §1.2; feature spec §4.1, §5.1, §11 | Product Owner | 2026-12-05 |
| `OQ-06` | Email: trim surrounding whitespace; exactly one `@`; non-empty local part and domain; dot in domain; no spaces/control characters; maximum 254 characters; lowercase identity. | Pragmatic, testable, and consistent with the approved `lower(email)` uniqueness rule. | Main spec §1.2; feature spec §4.1, §5.1, §6.1, §11 | Product Owner | 2026-12-05 |
| `OQ-07` | | | | | |
| `OQ-08` | | | | | |
| `OQ-09` | Absolute session lifetime is 30 days; refresh tokens expire at session expiry; rotation does not extend the session. | Balances mobile convenience with rotation/reuse detection and a single absolute boundary. | Main spec §1.3, §1.4, §2.1; feature spec §4.2, §6.2, §7.2, §10.6 | Product Owner | 2026-12-05 |
| `OQ-10` | Password hashing uses Argon2id with parameters encoded in the stored hash; rehash on successful login when parameters change. | Memory-hard, avoids bcrypt’s 72-byte limit, and supports parameter upgrades. | Main spec §1.2; feature spec §4.1, §5.4, §11, §13 | Product Owner | 2026-12-05 |
| `OQ-11` | | | | | |
| `OQ-12` | Login returns the minimal explicit `user` and `session` fields defined in §14.4; no revoked fields on a new session; no hashes, raw secrets, or locale. | Keeps the payload lean and stable while satisfying the approved top-level keys. | Main spec §2.2.2; feature spec §4.2, §14.4, §15.2 | Product Owner | 2026-12-05 |
| `OQ-13` | Error envelope is `{ error: { code, message, details? } }` with `application/json`. | Matches the existing backend convention and gives the client a stable machine-readable code. | Main spec §2.7; feature spec §4.5, §12.3 | Product Owner | 2026-12-05 |
| `OQ-14` | | | | | |
| `OQ-15` | | | | | |
| `OQ-16` | A revoked or expired session on a non-reuse refresh attempt returns `401 INVALID_REFRESH_TOKEN`; revocation reason is recorded server-side. | Client action is identical to other refresh failures; avoids falsely signaling compromise. | Main spec §2.7; feature spec §4.3, §8.2, §12, §14.5, §15.4 | Product Owner | 2026-12-05 |
| `OQ-17` | Password change, password recovery, and advanced session management are separate from core Authentication; Features 05 and 06 own their approved contracts. | Keeps the Authentication slice reviewable; shared revocation effects remain documented dependencies. | Main spec §2.2; feature spec §2.3, §14.8; Feature 06 OQ-AS-01/OQ-AS-02 | Product Owner | 2026-12-05 (scope; recovery delivery/lifecycle 2026-12-12) |
| `OQ-18` | | | | | |
| `OQ-19` | | | | | |
| `OQ-20` | An already-issued access token remains valid until its original `exp` after user deactivation; access-token validation does not consult user active state. An inactive user cannot refresh: `401 INVALID_REFRESH_TOKEN`, no new pair, and no token renewal while inactive. | Preserves the approved access-token window and keeps access-token validation stateless; gives the client one refresh-failure branch. No new code/status. | Main spec §1.2, §2.1, §2.2, §2.7, §6, §7; feature spec §4.3, §7, §8.1–8.2, §10, §12, §13, §14.5, §14.7, §15, §17.3–17.4, §20 | Product Owner | 2026-12-05 |
| `OQ-21` | | | | | |
| `OQ-22` | | | | | |
| `OQ-23` | | | | | |
| Registration timezone follow-up | Registration UI and request omit `timezone`; the strict registration schema rejects a supplied timezone; new users receive the server-managed `Asia/Tehran` default. | Keeps timezone server-managed without changing the stored `User.timezone` field/default. | Main spec §1.2/§2.2; feature spec §4.1/§14.3; frontend registration and backend schema tests. | Product Owner | 2026-12-12 |

### 7.1 Sign-off checklist

- [x] Every prioritized OQ has an explicit decision or an explicit deferral.
- [x] No decision contradicts `docs/specification.md`.
- [x] Any new error code or HTTP status has been approved for the main specification.
- [x] Any change to request/response fields has been reflected in the feature specification.
- [x] The selected password policy is compatible with the selected hashing algorithm (`OQ-05` and `OQ-10`).
- [x] The session/refresh lifetimes are compatible with the revoked/expired-session error decision (`OQ-09`, `OQ-16`, `OQ-20`).
- [x] The scope split is confirmed (`OQ-17`).
- [x] Technical Design can proceed without inventing product behavior.

---

**End of Product Decision Brief.**
