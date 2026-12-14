# TaskFlow — Authentication Feature Specification

| Field | Value |
|---|---|
| Feature ID | `01-authentication` |
| Status | Approved for implementation; lower-priority follow-ups remain |
| Feature owner | Product Owner |
| Source of truth | [`docs/specification.md`](../../specification.md) |
| Related architecture | [`docs/architecture/system-architecture.md`](../../architecture/system-architecture.md) |
| Implementation status | Core lifecycle is implemented in source; validation status is recorded in `technical-design.md` and the architecture document. This status is not a claim that tests passed. |
| Technical design | [`technical-design.md`](technical-design.md) |

> **Authority note.** This document defines the product behavior of the Authentication feature. It is subordinate to the approved main specification in `docs/specification.md`. If this document and the main specification conflict, the main specification wins and this document must be corrected. This document does not replace the main specification and does not restate unrelated Task, Category, Dashboard, or session-management features.

> **Scope note.** The approved main specification defines authentication-related endpoints including password change, password reset, and session listing/revocation. This feature specification covers the core authentication lifecycle only. Password recovery, password change, and advanced session management remain outside this core scope as separate feature slices, per §2.3. Password change is specified in Feature 05; recovery is approved and specified in Feature 06 (superseding its earlier deferral); session management is also owned by Feature 06.

---

## 0. Terminology and Conventions

| Term | Meaning in this document |
|---|---|
| Account / User | A TaskFlow user record. Authentication proves control of an account and binds a session to it. |
| Session | A server-side login context belonging to one user. A session has an absolute expiry and a revocation state. |
| Access token | A short-lived bearer token used on authenticated API requests. |
| Refresh token | An opaque credential used only to obtain a new access/refresh token pair. |
| Token family | The lineage of refresh tokens created by one login and its subsequent rotations. Reuse detection applies to the affected family/session. |
| Rotation | Replacing a used refresh token with a newly issued refresh token in the same family. |
| Reuse detection | Detecting an attempt to use a refresh token that has already been used, replaced, or revoked, and treating it as a compromised session. |
| Current session | The session identified by the `sid` claim of the access token used for the request. |
| Revocation | Server-side invalidation of a session and/or its refresh tokens. |
| Auth-required endpoint | An API endpoint that requires a valid access token. |
| Compromised session | A session for which refresh-token reuse has been detected. |

**Conventions**

- `MUST`, `MUST NOT`, `SHOULD`, and `MAY` are requirement keywords.
- Endpoint paths use the approved API base `/api/v1`. Prose sometimes uses the short form (`/auth/...`) for readability; the full paths in §14 are normative.
- Normative references point to `docs/specification.md` sections (for example “main spec §2.2”).
- Requirements derived from the main specification but not stated verbatim are marked **derived**.
- Open product decisions are listed in §17.3 and are not silently decided by this document.
- Implementation mechanisms (frameworks, libraries, module layout, SQL, crypto library selection) belong to Technical Design and are intentionally excluded.

---

## 1. Feature Overview and Goals

### 1.1 Overview

Authentication is the entry point to TaskFlow. It allows a person to create an account, prove ownership of that account, establish a server-side session, receive a short-lived access token and a rotating refresh token, maintain the session across app restarts, and end the session by logging out.

Authentication also defines how TaskFlow behaves when credentials or tokens are invalid, expired, revoked, or reused. The security model is deliberately asymmetric:

- Refresh capability is revoked immediately on logout, revocation, compromise detection, password change, or password reset.
- An already-issued access token remains usable until its short expiry (maximum 15 minutes in MVP). This is an explicit approved decision (main spec §6).

The core authentication lifecycle is present in source: the backend provides registration, login, refresh, logout, and access-token middleware; the Expo app provides auth screens, token refresh coordination, guarded routes, and native refresh-token storage. This describes implementation existence only—not successful verification or approval of open questions. See the technical design and system architecture for current limitations and validation status.

### 1.2 Goals

| Goal | Description |
|---|---|
| G1 — Secure account creation | Allow a person to create a TaskFlow account with a unique email, a password, and a display name; timezone is server-managed and defaults to `Asia/Tehran`. |
| G2 — Secure login | Verify credentials according to the approved error contract. Unknown email, wrong password, and inactive user all return the same `401 INVALID_CREDENTIALS` response to prevent account enumeration (decided OQ-03, OQ-04). |
| G3 — Durable sessions | Create a server-side session and an initial refresh token in one atomic operation. |
| G4 — Short-lived access | Issue a JWT access token with claims `sub`, `sid`, `iat`, `exp` and a lifetime of at most 15 minutes. |
| G5 — Safe refresh rotation | Rotate refresh tokens on every successful refresh, ensure a used token cannot be reused, and detect reuse as a compromise. |
| G6 — Immediate refresh revocation | Make logout, session revocation, password change, password reset, and reuse detection invalidate refresh capability immediately. |
| G7 — Predictable client behavior | Require the mobile client to keep refresh tokens only in Expo SecureStore, keep access tokens in memory, and clear local auth state on unrecoverable refresh failure. |
| G8 — No sensitive leakage | Never store or return raw refresh tokens, password hashes, or other secrets in logs, URLs, analytics, error reports, or API responses. |

### 1.3 Non-goals

Authentication does not define product features outside login/session lifecycle, including task/category/dashboard authorization rules, profile editing, email change, account deletion, social login, multi-factor authentication, or email verification. These require separate approved specifications if desired.

---

## 2. Scope

### 2.1 In Scope

| Area | Included behavior |
|---|---|
| Registration | Create an account from `email`, `password`, and `displayName`; reject unknown fields (including `timezone`) and apply server defaults and uniqueness rules. |
| Login | Validate credentials, require an active user, create a session and initial refresh token, and return the approved login payload. |
| Access token | Issue, validate, and expire short-lived JWT access tokens with the approved claims and maximum lifetime. |
| Refresh token | Issue opaque refresh tokens, store only a server-side hash, and enforce one active token per session. |
| Refresh rotation | Rotate tokens atomically on refresh, return a new pair, and prevent reuse of the old token. |
| Reuse detection | Detect reuse, return `401 SESSION_COMPROMISED`, revoke the affected family/session, and record the audit event. |
| Logout | Revoke the current session’s refresh tokens with reason `LOGOUT`; leave the access token valid until its TTL. |
| Session semantics used by auth | Session identity (`sid`), validity (owned, not revoked, not expired), active-user checks, absolute expiry, revocation reasons, and the locked revoke-all current-session exclusion constraint. |
| Validation | Server-side validation of auth inputs and approved error codes. |
| Security | Password hashing requirement, token transport/storage rules, no-secret-leak rules, and server-side enforcement. |
| API contract | In-scope auth endpoints, request/response shapes, error codes, and client-visible behavior. |
| Acceptance and testing | Testable acceptance criteria and test requirements. |

### 2.2 Out of Scope

The following are **not** specified by this feature document:

- Password recovery/reset: `POST /auth/password/reset/request` and `POST /auth/password/reset/confirm`, reset-token delivery, reset UX, and reset-specific messages (specified and implemented as the separate Feature 06 recovery slice).
- Password change: `POST /auth/password/change`, including its user-facing flow; the separate Feature 05 specification now defines the approved request outcomes and applies the existing password policy.
- Advanced session management: `GET /sessions`, `DELETE /sessions/:sessionId`, `POST /sessions/revoke-all`, session-list UI, per-device revocation UI, and pagination/cursor behavior.
- Profile/account settings, email change, account deletion, avatar, and display-name editing after registration.
- Email verification, social/OAuth/SSO login, multi-factor authentication, biometrics, device trust, CAPTCHA, and account lockout flows.
- Authorization/ownership rules for tasks, categories, trash, search, and dashboard.
- UI design, navigation structure, Persian/English localization, and Jalali date presentation.
- Database schema, Prisma models/migrations, module structure, library selection, cryptographic implementation, rate-limiting implementation, audit storage implementation, and deployment/TLS termination (Technical Design).
- Any endpoint or behavior not defined in the approved main specification.

### 2.3 Confirmed Scope Split

The main specification places password change, password reset, and session listing/revocation under its “Auth / Session Endpoints” table. That does not make them part of this core Authentication feature. Password change is specified separately in [`../05-password-change/specification.md`](../05-password-change/specification.md); password reset/recovery and session listing/revocation are implemented in Feature 06. The approved recovery contract supersedes the earlier Feature 06 deferral.

This document therefore treats them as separate feature slices because:

1. The requested Authentication scope covers registration, login, token lifecycle, rotation/reuse detection, logout, and auth-related session behavior.
2. The request explicitly asks to keep password recovery and advanced session management out of scope where they are separate features.
3. Including them here would duplicate their standalone feature specifications and expand this document beyond its approved slice.

**Confirmed (OQ-17):** The Product Owner confirmed that password change, password reset, and advanced session management are separate features, not part of this core Authentication feature. Password change is covered by Feature 05; password recovery and approved session listing/revocation are covered by Feature 06. The Product Owner approved recovery delivery and token-lifecycle decisions on 2026-12-12, superseding the earlier deferral. The main specification’s endpoint contracts remain authoritative; only their authentication-side revocation effects are dependencies here.

Authentication still defines the **revocation effects** that those separate flows depend on:

- Password change must revoke all other sessions and their refresh tokens with reason `PASSWORD_CHANGE`, while keeping the current session valid (main spec §2.2).
- Password reset must revoke all sessions and refresh tokens with reason `PASSWORD_RESET` (main spec §2.2).
- Revoke-all must revoke every active session except the current session (locked decision, main spec §0 and §2.2).
- In all cases, existing access tokens remain valid until their TTL (main spec §6).

---

## 3. User Stories

| ID | User story | Primary acceptance criteria |
|---|---|---|
| US-AUTH-01 | As a new user, I want to create an account with my email, password, and display name so that I can start using TaskFlow; account timezone is assigned by the server. | AC-REG-01 … AC-REG-07 |
| US-AUTH-02 | As a registered user, I want to log in with my email and password so that I receive a session and can use the app. | AC-LOG-01 … AC-LOG-06 |
| US-AUTH-03 | As a user, I want my session to survive an app restart without asking for my password again, by using a securely stored refresh token. | AC-REF-01, AC-REF-07, AC-SEC-04 |
| US-AUTH-04 | As a user, I want my access to remain short-lived so that a stolen access token has limited value. | AC-TOK-01 … AC-TOK-03 |
| US-AUTH-05 | As a user, I want refresh tokens to rotate so that a stolen refresh token cannot be reused indefinitely. | AC-REF-01 … AC-REF-06 |
| US-AUTH-06 | As a security-conscious user, I want TaskFlow to detect refresh-token reuse and terminate the compromised session. | AC-REF-02, AC-SEC-07 |
| US-AUTH-07 | As a user, I want to log out and have my refresh capability revoked immediately. | AC-OUT-01 … AC-OUT-03 |
| US-AUTH-08 | As a user, I want to be sent back to login when my refresh token is invalid, expired, revoked, or compromised. | AC-REF-07, AC-ERR-05 |
| US-AUTH-09 | As a user with multiple devices, I want each login to have its own session so that one device does not silently replace another. | AC-SESS-01, AC-SESS-02 |
| US-AUTH-10 | As a user whose session is revoked by a Feature 05 or Feature 06 security action, I want the app to require re-authentication when refresh is no longer possible. | AC-SESS-05, AC-SESS-06 |

---

## 4. Functional Requirements

### 4.1 Account and Registration

| ID | Requirement | Source |
|---|---|---|
| FR-AUTH-001 | Registration MUST accept only `email`, `password`, and `displayName`. It MUST reject `timezone` and all other unknown fields, and MUST NOT accept, store, infer, or return a user locale preference. | Approved follow-up decision (2026-12-12); main spec §1.2, §2.2 |
| FR-AUTH-002 | The server MUST canonicalize `email` to lowercase for identity comparison. Email uniqueness MUST be case-insensitive via the approved database uniqueness rule on `lower(email)`. | Main spec §1.2 |
| FR-AUTH-003 | `displayName` MUST be trimmed and MUST be non-empty. The exact maximum length is not defined by the approved spec (OQ-07). | Main spec §1.2 |
| FR-AUTH-004 | A new user’s server-managed `timezone` MUST default to `Asia/Tehran`. Registration MUST NOT accept a timezone field; a request containing it is an unknown-field validation error (`400 VALIDATION_ERROR`). | Approved follow-up decision (2026-12-12); main spec §1.2, §2.2, §2.7 |
| FR-AUTH-005 | A successful registration MUST create an active user (`is_active = true`). The approved spec defines no email-verification step. | Main spec §1.2 (derived) |
| FR-AUTH-006 | A password MUST be stored only as a one-way Argon2id hash. Hash parameters MUST be encoded in the stored hash string, and a successful login MUST rehash the password when the current configured parameters differ from the stored parameters (decided OQ-10). | Main spec §1.2 |
| FR-AUTH-007 | Registration MUST NOT create a second account for an email that differs only by letter case. A duplicate-registration attempt MUST be rejected with `409 EMAIL_TAKEN` and MUST NOT create another account, update the existing account, or overwrite it (decided OQ-02). | Main spec §1.2, §2.7 |
| FR-AUTH-008 | Registration MUST create only the user. It MUST return `201 { user }` and MUST NOT create a session, issue tokens, or auto-login the user (decided OQ-01). | Main spec §2.2 |

### 4.2 Login and Session Establishment

| ID | Requirement | Source |
|---|---|---|
| FR-AUTH-009 | Login MUST accept `email`, `password`, and optional `device` metadata (`deviceId`, `label`, `platform`, `appVersion`). | Main spec §2.2 |
| FR-AUTH-010 | Login MUST validate credentials and MUST reject users whose `is_active` is false. Unknown email, wrong password, and inactive user MUST all return the same `401 INVALID_CREDENTIALS` response. For an unknown email, the server MUST still perform a dummy password-hash verification to reduce timing differences (decided OQ-03, OQ-04). | Main spec §1.2, §1.4, §2.7 |
| FR-AUTH-011 | A successful login MUST create a new `user_sessions` row and an initial `refresh_tokens` row in a single database transaction. The initial token MUST start a new token family with null parent/replaced references. On a uniqueness/index conflict the transaction MUST roll back and fail safely with no partial state. | Main spec §1.4 |
| FR-AUTH-012 | The new session MUST have a server-managed absolute expiry (`expires_at`) set to 30 days from login. Refresh tokens MUST expire at session expiry, and rotation MUST NOT extend the absolute session (decided OQ-09). | Main spec §1.3, §1.4, §2.1 |
| FR-AUTH-013 | Login MUST return `{ accessToken, refreshToken, session, user }` on success, with the exact `session` and `user` field sets defined in §14.4 (decided OQ-12). | Main spec §2.2, §2.2.2 |
| FR-AUTH-014 | A successful login MUST NOT revoke existing sessions unless the approved spec says so. Multiple sessions per user are supported by the approved model. | Main spec §1.3, §2.2 (derived) |

### 4.3 Access and Refresh Tokens

| ID | Requirement | Source |
|---|---|---|
| FR-AUTH-015 | The access token MUST be a JSON Web Token (JWT) containing `sub`, `sid`, `iat`, and `exp`. It MUST be accepted only as `Authorization: Bearer <accessToken>` on auth-required endpoints. | Main spec §2.1 |
| FR-AUTH-016 | The access-token lifetime MUST NOT exceed 15 minutes in MVP. The exact value is a configuration/design choice within that maximum (OQ-08). | Main spec §2.1, §6 |
| FR-AUTH-017 | The refresh token MUST be an opaque random string, returned in the JSON response body on login and refresh. It MUST NOT be accepted from or placed in a URL query parameter. | Main spec §2.1, §6 |
| FR-AUTH-018 | The server MUST store only `HMAC-SHA256(server_secret, raw_token)` for a refresh token. The raw refresh token MUST NOT be stored. | Main spec §1.4, §2.1 |
| FR-AUTH-019 | A session MUST have at most one state-active refresh token (not revoked, not used, not replaced). Expired state-active tokens MUST be marked revoked with reason `EXPIRED` in the same transaction before a new state-active token is issued. | Main spec §1.4 |
| FR-AUTH-020 | Refresh MUST rotate the token: the old token becomes used and linked to its replacement, and a new access/refresh pair is returned. The old token MUST NOT be usable again. | Main spec §1.4, §2.2 |
| FR-AUTH-021 | Rotation MUST be atomic. If issuing the replacement fails, the old token’s used/replaced transition MUST roll back; no partially rotated state may be committed. | Main spec §1.4 |
| FR-AUTH-022 | Reuse of a used, revoked, or replaced refresh token MUST be treated as compromise: return `401 SESSION_COMPROMISED`, revoke the affected family/session refresh tokens as `REUSE_DETECTED`, revoke the session as `REUSE_DETECTED`, and record the required audit event. | Main spec §1.4, §2.7 |
| FR-AUTH-023 | A missing, unknown, expired, or revoked refresh token that is not reuse MUST be rejected with `401 INVALID_REFRESH_TOKEN`. An expired state-active token MUST be marked `EXPIRED` before rejection. | Main spec §1.4, §2.7 |
| FR-AUTH-024 | Refresh MUST reject a session that is not owned by the token’s user, is revoked, or is expired. A non-reuse revoked or expired session MUST return `401 INVALID_REFRESH_TOKEN` (decided OQ-16). Refresh MUST also reject an inactive user with the same `401 INVALID_REFRESH_TOKEN`, issuing no new pair; inactive users MUST NOT be able to renew tokens (decided OQ-20). | Main spec §1.4, §2.1 |

### 4.4 Logout, Revocation, and Client Behavior

| ID | Requirement | Source |
|---|---|---|
| FR-AUTH-025 | Logout MUST require a valid access token and MUST revoke the current session’s refresh tokens with reason `LOGOUT` in a single transaction. Other sessions MUST NOT be affected. | Main spec §1.4, §2.2 |
| FR-AUTH-026 | Logout MUST leave the current access token valid until its TTL. Immediate revocation applies to refresh capability only. | Main spec §2.2, §6 |
| FR-AUTH-027 | The client MUST store refresh tokens only in Expo SecureStore. It MUST NOT use AsyncStorage, plain files, logs, analytics, or error reports for refresh tokens. | Main spec §6 |
| FR-AUTH-028 | The client MUST keep access tokens in memory (or short-lived secure runtime state) and MUST NOT persist them in AsyncStorage. On app restart it MUST use the SecureStore refresh token to obtain a new access token. | Main spec §6 |
| FR-AUTH-029 | On refresh success, the client MUST atomically replace the stored refresh token and update the in-memory access token. On any `401` from refresh (the approved cases are `INVALID_REFRESH_TOKEN` and `SESSION_COMPROMISED`), it MUST clear the stored refresh token and in-memory auth state and require re-authentication. | Main spec §6 |
| FR-AUTH-030 | On logout, the client MUST call the logout endpoint with the access token when available and MUST clear the SecureStore refresh token and in-memory tokens locally regardless of the API response, except where a retry policy applies. The retry policy is not defined (OQ-14). | Main spec §6 |

### 4.5 Security and Contract Requirements

| ID | Requirement | Source |
|---|---|---|
| FR-AUTH-031 | Authentication and token validation MUST be enforced on the server. Client-side checks MUST NOT be treated as authorization. | Main spec §2.1; AGENTS.md |
| FR-AUTH-032 | Auth endpoints MUST use HTTPS. Tokens MUST NOT be transmitted over plaintext HTTP in production. | Main spec §2.1, §6 |
| FR-AUTH-033 | API responses MUST NOT expose password hashes, raw refresh tokens, refresh-token hashes, signing secrets, or locale preference (which is not stored). | Main spec §1.2, §2.3, §6 |
| FR-AUTH-034 | Auth failures MUST use the approved error codes and the approved envelope `{ "error": { "code", "message", "details"? } }` with `application/json` (decided OQ-13). | Main spec §2.7 |
| FR-AUTH-035 | Protected endpoints MUST reject missing, invalid, or expired access tokens with `401 UNAUTHORIZED`. | Main spec §2.7 |
| FR-AUTH-036 | Reuse detection MUST produce an audit event. The audit storage/format/retention is not defined by the approved data model (OQ-11). | Main spec §1.4 |

---

## 5. Registration Behavior

### 5.1 Inputs

| Field | Required | Rules | Notes |
|---|---:|---|---|
| `email` | Yes | Trim surrounding whitespace; require exactly one `@`, a non-empty local part and domain, a dot in the domain, and no spaces or control characters; maximum 254 characters; canonicalize to lowercase; unique case-insensitively (decided OQ-06). | Must not accept a locale field. |
| `password` | Yes | 12–128 characters; Unicode allowed; no composition rules; input is not trimmed or altered; stored only as an Argon2id hash (decided OQ-05, OQ-10). | Never returned or logged. |
| `displayName` | Yes | Trimmed; non-empty. Maximum length is not defined (OQ-07). | User-visible name. |
| `timezone` | Not accepted | Registration is strict and rejects this unknown field with `400 VALIDATION_ERROR`. The server sets a new user’s timezone to `Asia/Tehran`. | Server-managed; no client-supplied timezone. |

No `locale` field exists. The server MUST NOT store, infer, or return locale preference. Language preference is local to the mobile application and defaults to Persian (`fa`) regardless of device locale (main spec §0, §1.2).

### 5.2 Required Behavior

1. Validate the request. Invalid fields MUST produce `400 VALIDATION_ERROR`; no account is created.
2. Trim surrounding whitespace and canonicalize the email to lowercase for identity comparison.
3. Enforce case-insensitive uniqueness through the approved `lower(email)` unique rule. A duplicate-registration attempt MUST be rejected with `409 EMAIL_TAKEN`; it MUST NOT create a second account or modify the existing account (decided OQ-02).
4. Create the user with:
   - `password_hash` from Argon2id, with parameters encoded in the hash string;
   - trimmed `display_name`;
   - `timezone` defaulting to `Asia/Tehran`;
   - `is_active = true`;
   - server-managed `created_at` / `updated_at`.
5. Return `201 { user }`. Registration MUST NOT create a session, issue tokens, or auto-login the user (decided OQ-01).

### 5.3 Registration and Login Relationship

Registration creates the account only. It does not create a session and does not issue tokens (decided OQ-01). After a successful registration, the client routes the user to login, which creates the session and initial refresh token. Auto-login is not part of the approved contract.

### 5.4 Registration Security Rules

- Password plaintext MUST NOT be stored, returned, logged, or included in error details.
- Password hashing MUST use Argon2id with parameters encoded in the stored hash and rehash-on-login when parameters change (decided OQ-10).
- The response MUST NOT include `password_hash`, locale, tokens, or internal metadata not approved for client use.
- Duplicate-email handling MUST NOT create a partially initialized user.
- A duplicate-email response MUST NOT contain account details beyond the error envelope.

---

## 6. Login Behavior

### 6.1 Inputs

| Field | Required | Rules | Notes |
|---|---:|---|---|
| `email` | Yes | Same trimming and canonicalization as registration (trim, lowercase identity, pragmatic format rules, maximum 254 characters). Login MUST resolve accounts case-insensitively to stay consistent with the unique `lower(email)` rule (decided OQ-06). | Derived. |
| `password` | Yes | Non-empty string; verified against the stored hash. | Never logged. |
| `device` | No | Object with optional `deviceId`, `label`, `platform`, `appVersion`. `platform` is `ios`, `android`, or `unknown` per the session-list contract. Exact validation rules are not defined (OQ-15). | Stored as session metadata. |

### 6.2 Required Behavior

1. Validate the request. Invalid input MUST produce `400 VALIDATION_ERROR`.
2. Resolve the account by canonicalized email.
3. Verify the password against the stored hash.
4. Require the user to be active (`is_active = true`). Inactive users MUST NOT receive a new session.
5. Create a new session with:
   - a new session id (the future access-token `sid`);
   - `user_id`;
   - `expires_at` = login time + 30 days (decided OQ-09);
   - `last_seen_at = now()`;
   - optional device metadata and server-observed IP information;
   - non-revoked state.
6. Create the initial refresh token in the same transaction:
   - new token family;
   - `parent_token_id = null`;
   - `replaced_by_token_id = null`;
   - server-stored HMAC-SHA256 hash only.
7. If the transaction conflicts on a uniqueness/index constraint, roll back and fail safely; no partial session or token state may remain.
8. Return `{ accessToken, refreshToken, session, user }`.

### 6.3 Login Semantics

- Each successful login creates a distinct session. Existing sessions remain valid unless separately revoked; the approved model supports multiple sessions per user (derived from main spec §1.3 and the locked revoke-all rule).
- A new login MUST NOT silently revoke older sessions.
- The access token `sid` MUST identify the newly created session.
- The refresh token returned at login MUST be the session’s initial active refresh token.

### 6.4 Login Failure Behavior

Login failure uses `401 INVALID_CREDENTIALS` for all three cases (decided OQ-03, OQ-04):

- unknown email;
- wrong password;
- inactive user.

The response body, status, and timing behavior MUST be indistinguishable across these cases. The server MUST perform a dummy password-hash verification for an unknown email so that response timing does not disclose whether the account exists. The generic response MUST NOT reveal which condition occurred; the specific reason is recorded only in server-side logs. `UNAUTHORIZED` remains reserved for missing/invalid/expired access tokens.

---

## 7. Access Token and Refresh Token Lifecycle

### 7.1 Access Token Requirements

| Aspect | Requirement |
|---|---|
| Type | JWT bearer token. |
| Claims | `sub` (user id), `sid` (session id), `iat`, `exp`. No other claims are required by the approved spec; additional claims require approval. |
| Lifetime | Maximum 15 minutes in MVP (exact value unresolved, OQ-08). |
| Transport | `Authorization: Bearer <accessToken>`. |
| Client storage | In memory or short-lived secure runtime state only; not persisted in AsyncStorage. |
| Expiry behavior | An expired/invalid/missing token on an auth-required endpoint → `401 UNAUTHORIZED`. |
| Revocation window | Logout, session revocation, password change, password reset, and reuse detection do **not** invalidate an unexpired access token. It remains valid until `exp`. |
| Deactivation | Deactivating a user does **not** invalidate an already-issued, unexpired access token. It remains valid until its original `exp`; access-token validation does not consult user active state (decided OQ-20). |

### 7.2 Refresh Token Requirements

| Aspect | Requirement |
|---|---|
| Type | Opaque random string. |
| Transport | Returned in the JSON body on login/refresh; sent in the JSON body `{ "refreshToken": "..." }` for refresh. Never in a URL query parameter. |
| Server storage | Only `HMAC-SHA256(server_secret, raw_token)`. Raw token never stored. |
| Client storage | Expo SecureStore only. Never AsyncStorage, plain files, logs, analytics, or error reports. |
| Active-token rule | At most one state-active refresh token per session. |
| Expiry | Refresh tokens expire at the session’s absolute expiry (30 days from login); rotation does not extend it (decided OQ-09). |
| Rotation | Every successful refresh consumes the presented token and issues a replacement in the same family. |
| Reuse | A used, revoked, or replaced token is a compromise signal. |

### 7.3 Lifecycle Overview

```mermaid
flowchart LR
    R[Registration] --> A[Active account]
    A --> L[Login]
    L --> S[Session + token pair]
    S --> AT[Access token\nmax 15 minutes]
    S --> RT[Refresh token\nSecureStore]
    AT --> P[Auth-required requests]
    RT --> RF{Refresh}
    RF -->|valid and active| N[New access + refresh pair]
    N --> S
    RF -->|reused| C[Session compromised\nre-authenticate]
    RF -->|invalid/expired/revoked| E[401 INVALID_REFRESH_TOKEN\nre-authenticate]
    L --> LO[Logout]
    LO --> V[Refresh revoked\naccess valid until TTL]
    A --> D[User deactivated]
    D --> AV[Access token valid until original exp]
    D --> DR[Refresh rejected\n401 INVALID_REFRESH_TOKEN]
```

### 7.4 Revocation Reasons

The approved enums are authoritative (main spec §1.1). Authentication uses them as follows:

| Event | Session reason | Refresh-token reason | Notes |
|---|---|---|---|
| Logout | `LOGOUT` | `LOGOUT` | Current session only. |
| Explicit session revocation (Feature 06) | `REVOKE` | `REVOKE` | Implemented outside core Authentication; effect defined by main spec. |
| Revoke-all (Feature 06) | `REVOKE_ALL` | `REVOKE_ALL` | Implemented separately; current session excluded (locked decision). |
| Password change (Feature 05) | `PASSWORD_CHANGE` | `PASSWORD_CHANGE` | Implemented separately; other sessions only; current remains. |
| Password reset/recovery (Feature 06; approved) | `PASSWORD_RESET` | `PASSWORD_RESET` | All sessions atomically revoked on successful reset; access JWTs remain valid until expiry. |
| Reuse detected | `REUSE_DETECTED` | `REUSE_DETECTED` | Affected family/session. |
| Administrative action | `ADMIN` | `ADMIN` | No admin flow is defined in MVP. |
| Refresh-token expiry | No approved session revocation event | `EXPIRED` | The approved spec marks expired state-active **refresh tokens** as `EXPIRED` (`main spec §1.4`). It does not explicitly authorize mutating a session row or recording an `EXPIRED` session revocation solely because the session expired (see §10.6, OQ-23). |

Session expiry is therefore distinct from an explicit revocation event. Session display status is derived from `revoked_at` and `expires_at` (`main spec §2.3`); whether the session row is ever explicitly marked as expired remains unresolved (§10.6, OQ-23). This section does not authorize a session-row mutation or an `EXPIRED` session revocation event on expiry.

User deactivation is likewise not tied to an approved session revocation reason by OQ-20. The required outcome is enforced by rejecting refresh while `is_active` is false; a future admin/deactivation flow may add a specific revocation event only after approval.

**Known inconsistency (OQ-19):** `refresh_token_revoked_reason` includes `ROTATED`, but the approved rotation procedure says a rotated token must set `used_at` and `replaced_by_token_id` and must **not** set `revoked_at` or `revoked_reason`. This document follows the rotation procedure; whether/when `ROTATED` is used remains unresolved.

### 7.5 Access-Token Revocation Window

This is a locked behavior:

- Refresh revocation is immediate.
- Existing access tokens remain valid until their TTL (maximum 15 minutes in MVP).
- Clients MUST NOT assume that a revoked session immediately invalidates an access token.
- Deactivation follows the same access-token window: an unexpired token remains valid until `exp`, while refresh is rejected with `401 INVALID_REFRESH_TOKEN` (decided OQ-20).
- Clients MUST re-authenticate when refresh is no longer possible.

---

## 8. Token Rotation and Reuse Detection

### 8.1 Normal Rotation

The steps below restate the approved behavioral requirements; concrete SQL, locking mechanics, and library choices belong to Technical Design.

On `POST /auth/refresh`:

1. The server resolves the presented refresh token by its stored hash.
2. The server locks the token row and its session row for the transaction.
3. The server validates that the session is owned, not revoked, and not expired, and that the user is active. An inactive user is rejected with `401 INVALID_REFRESH_TOKEN` before any rotation (decided OQ-20).
4. If the token is state-active, unexpired, and unused, the server:
   - runs stale-active cleanup for the session, excluding the current token;
   - generates the replacement token id;
   - marks the current token used and links it to the replacement;
   - inserts the replacement in the same session and family with `parent_token_id = current_token.id`;
   - updates session `last_seen_at`, `ip_last_seen`, `updated_at`, and allowed device metadata;
   - commits;
   - returns a new `{ accessToken, refreshToken }`.
5. The client atomically replaces the stored refresh token and updates the in-memory access token.

The old token and new token transition MUST occur in one transaction. A failure to insert the replacement MUST roll back the old token’s transition.

### 8.2 Invalid, Expired, or Revoked Refresh Tokens

- Missing, unknown, expired, or revoked refresh tokens MUST produce `401 INVALID_REFRESH_TOKEN`.
- If the token is state-active but time-expired, it MUST be marked revoked with reason `EXPIRED` in the same transaction.
- Expired tokens remain in history for audit/retention until policy cleanup; they MUST NOT permanently block a new token.
- A revoked or expired session on a non-reuse refresh attempt MUST return `401 INVALID_REFRESH_TOKEN` (decided OQ-16). This keeps the client action identical to other refresh failures and avoids implying a compromise.
- An inactive user MUST cause refresh rejection with `401 INVALID_REFRESH_TOKEN`; no new access/refresh pair may be issued, and the inactive user MUST NOT be able to renew tokens (decided OQ-20). The client clears local auth state and re-authenticates, exactly as for other non-reuse refresh failures.

### 8.3 Reuse Detection

A refresh token is reused when it is already used, revoked, or replaced. On reuse:

1. Return `401 SESSION_COMPROMISED`.
2. Revoke the affected refresh tokens in the token family/session with reason `REUSE_DETECTED`.
3. Revoke the session with reason `REUSE_DETECTED`.
4. Record the required audit event.
5. Commit the security state before/with returning the failure.
6. The client MUST clear SecureStore and in-memory auth state and require re-authentication.

Reuse detection MUST NOT be downgraded to a generic `INVALID_REFRESH_TOKEN` response. The distinction is part of the approved contract.

**Scope ambiguity (OQ-18):** The approved spec says to revoke “affected family/session refresh tokens”. Since each login creates one session and one token family, this document treats the affected session’s refresh tokens as the revocation scope. If multiple families can exist within one session, the exact scope needs confirmation.

### 8.4 Concurrency and Atomicity

- Concurrent refresh attempts with the same token MUST be serialized by the required transaction/locking behavior.
- At most one attempt may successfully rotate the token.
- A competing attempt that observes the token as used MUST follow the reuse-detection path as defined by the approved procedure.
- The server MUST NOT leave a state where an old token is consumed but no replacement exists, or where two active refresh tokens exist for a session.
- The approved spec does not define a client single-flight rule. Whether the client serializes refresh calls is a Technical Design decision, not a product requirement in this document.

### 8.5 Lost-Response Risk

The approved spec defines strict reuse detection and no grace window or idempotency key for a lost refresh response. If the server rotates successfully but the client never receives the new pair, the client’s next attempt with the old token is a reuse and can revoke the session.

This is a consequence of the approved rules, not a defect introduced here. Whether a grace period, retry token, or other accommodation is allowed is an open product/security decision (OQ-18). This document MUST NOT add one without approval.

### 8.6 Audit

Reuse detection MUST produce an audit event (main spec §1.4). The approved data model does not define an audit table, event schema, retention period, or destination. Those are unresolved (OQ-11). The audit event MUST NOT contain raw refresh tokens or secrets.

---

## 9. Logout Behavior

### 9.1 Endpoint Behavior

- `POST /auth/logout` requires a valid access token.
- It revokes the **current session’s** refresh tokens with reason `LOGOUT`.
- It does not revoke other sessions.
- The current access token remains valid until its TTL.
- The response status/body is not defined by the approved spec; a `204 No Content` response is proposed for Technical Design (OQ-14).

### 9.2 Client Behavior

1. Call logout with the access token when one is available.
2. Regardless of the API response (except where a retry policy applies), clear the SecureStore refresh token.
3. Clear the in-memory access token and auth state.
4. Route the user to login.
5. A subsequent refresh attempt with the revoked token MUST fail with `401 INVALID_REFRESH_TOKEN`.

The retry policy referenced by the main spec is not defined (OQ-14). Until approved, the client MUST prioritize local clearing so a network failure does not leave the user apparently authenticated.

### 9.3 Idempotency

The approved spec does not define logout idempotency for an already-revoked session or an expired access token. The client clearing rule is explicit; the server response for repeated/expired logout requires confirmation (OQ-14).

---

## 10. Session Behavior Directly Related to Authentication

### 10.1 Session Creation and Identity

- A session is created on every successful login.
- The session id is the `sid` claim in the access token.
- A session belongs to exactly one user (`user_id`).
- The session stores an absolute expiry, revocation state/reason, last-seen time, and optional device/IP metadata.
- Session records are server-authoritative. The client cannot create, extend, or revive a session by editing local state.

### 10.2 Session Validity

For authentication purposes, a session is valid for refresh only when all of the following hold:

1. It exists and belongs to the refresh token’s user.
2. `revoked_at` is null.
3. `expires_at` is in the future.
4. The user is active.

Access-token validation is separate: an unexpired access token remains usable until its TTL even if its session is revoked or its user becomes inactive (main spec §6; decided OQ-20). Access-token validation does not consult user active state.

### 10.3 Multiple Sessions and Current Session

- Multiple sessions per user are supported (derived from the approved model and revoke-all rule).
- The current session is the one whose id matches the access token’s `sid`.
- The Feature 06 `GET /sessions` response uses `isCurrent = true` when `session.id == accessToken.sid` (main spec §2.3). The endpoint itself remains outside this core feature.
- Each session has its own refresh-token family/lineage.

### 10.4 Revocation Effects

| Revocation source | Refresh capability | Existing access token | Session record |
|---|---|---|---|
| Logout (current session) | Revoked immediately with `LOGOUT`. | Valid until TTL. | Revoked with `LOGOUT`. |
| Reuse detection | Family/session tokens revoked with `REUSE_DETECTED`. | Valid until TTL. | Revoked with `REUSE_DETECTED`. |
| Explicit session revoke (Feature 06) | Revoked with `REVOKE`. | Valid until TTL. | Revoked. |
| Revoke-all (Feature 06) | All sessions except current revoked with `REVOKE_ALL`. | Valid until TTL. | Other sessions revoked. |
| Password change (Feature 05) | Other sessions revoked with `PASSWORD_CHANGE`. | Valid until TTL. | Current session remains. |
| Password reset (Feature 06) | All sessions revoked with `PASSWORD_RESET`. | Valid until TTL. | All sessions revoked. |
| User deactivation | Rejected with `401 INVALID_REFRESH_TOKEN`; no new pair may be issued while the user is inactive (OQ-20). | Valid until access-token TTL. | Must not renew tokens; OQ-20 does not require a session-row revocation event or reason. |
| Session expiry | Refresh rejected with `INVALID_REFRESH_TOKEN` for non-reuse (OQ-16); expired state-active token marked `EXPIRED`. | Valid until access-token TTL. | Expired by `expires_at`; session revocation marking remains unresolved (OQ-23). |

### 10.5 Locked Revoke-All Constraint

The revoke-all endpoint is owned by Feature 06 and remains outside this core feature. Its implementation MUST preserve the locked decision: **revoke-all sessions revokes every session except the current session** (main spec §0, §2.2).

### 10.6 Session Expiry

- `user_sessions.expires_at` is an absolute expiry set to 30 days from login (decided OQ-09).
- Refresh tokens expire at session expiry; rotation does not extend the absolute session (decided OQ-09).
- When a session is expired, refresh MUST be rejected with `401 INVALID_REFRESH_TOKEN` for a non-reuse attempt (decided OQ-16).
- Whether the session row is explicitly marked with `revoked_at`/`EXPIRED` on expiry, or only treated as expired through `expires_at`, is not fully defined. The stale-active cleanup explicitly marks **refresh tokens** as `EXPIRED`; session expiry marking requires confirmation.

### 10.7 Device Metadata

- Login may supply `deviceId`, `label`, `platform`, and `appVersion`.
- The session stores these when supplied and may record server-observed IP information (`ip_first_seen`, `ip_last_seen`) and user agent.
- The approved `GET /sessions` contract exposes device fields with `platform` values `ios | android | unknown | null`. Exact validation, requiredness, and length limits for login device metadata are not defined (OQ-15).
- Device metadata MUST NOT contain secrets.

### 10.8 Inactive Users

- Registration creates active users by default.
- Login and refresh MUST reject inactive users.
- Login for an inactive user MUST return the same `401 INVALID_CREDENTIALS` response as unknown email and wrong password (decided OQ-04).
- An already-issued, unexpired access token for a subsequently deactivated user MUST remain valid until its original `exp`; access-token validation MUST NOT consult user active state (decided OQ-20).
- Refresh for an inactive user MUST fail with `401 INVALID_REFRESH_TOKEN`; no new access/refresh pair may be issued, and refresh tokens/sessions MUST NOT permit token renewal while the user is inactive (decided OQ-20).
- The client treats inactive-user refresh like any other non-reuse refresh failure: it clears SecureStore and in-memory auth state and requires re-authentication.

---

## 11. Validation Rules

Validation MUST happen on the server. Client-side validation is advisory only. Unless stated otherwise, a validation failure returns `400 VALIDATION_ERROR` (main spec §2.7).

| Field / Input | Approved rule | Failure behavior | Open points |
|---|---|---|---|
| `email` | Required string; trim surrounding whitespace; exactly one `@`; non-empty local part and domain; dot in domain; no spaces or control characters; maximum 254 characters; canonicalized to lowercase; unique case-insensitively via `lower(email)`. Duplicate registration → `409 EMAIL_TAKEN` (decided OQ-02, OQ-06). | `400 VALIDATION_ERROR` for missing/invalid format; `409 EMAIL_TAKEN` for a duplicate. | Unicode/IDN addresses are not supported in MVP. |
| `password` | Required string; 12–128 characters; Unicode allowed; no composition rules; no trimming or alteration; stored as an Argon2id hash (decided OQ-05, OQ-10). | `400 VALIDATION_ERROR` when absent or outside the length bounds. | Breached-password screening deferred. |
| `displayName` | Required; trimmed; non-empty. | `400 VALIDATION_ERROR` if empty after trim. | Maximum length and allowed characters (OQ-07). |
| `timezone` | Not accepted on registration; new users receive the server default `Asia/Tehran`. | `400 VALIDATION_ERROR` for the unexpected field. | The default remains server-side; no client selection is part of registration. |
| `device.deviceId` | Optional string. | Unspecified. | Type/length/format (OQ-15). |
| `device.label` | Optional string. | Unspecified. | Maximum length (OQ-15). |
| `device.platform` | Optional enum `ios \| android \| unknown`. | Unspecified for invalid values. | Whether `null` is accepted and whether invalid values are rejected (OQ-15). |
| `device.appVersion` | Optional string. | Unspecified. | Maximum length/format (OQ-15). |
| `refreshToken` (refresh body) | Required non-empty string. Missing/unknown/expired/revoked → `401 INVALID_REFRESH_TOKEN`. | `401 INVALID_REFRESH_TOKEN`. | Whether an absent body/field is `400 VALIDATION_ERROR` or `401 INVALID_REFRESH_TOKEN`; the approved table treats “missing” as invalid refresh token. |
| `Authorization` header | Required on auth-required endpoints; `Bearer <accessToken>`. | `401 UNAUTHORIZED`. | None. |
| Timestamps | ISO 8601 in API responses. | N/A | None. |
| Unknown request fields | Not specified. | Unspecified. | Reject vs ignore (OQ-22). |
| Request content type | JSON. | Unspecified. | Whether non-JSON is rejected with `400`/`415`. |

**Validation notes**

- Email normalization for registration and login MUST be consistent. A login for `User@Example.com` must resolve the same account as `user@example.com`.
- Display-name trimming is required; the stored value must be the trimmed value.
- Password input MUST NOT be trimmed or otherwise altered. The password is used exactly as supplied, subject only to the 12–128 character length rule (decided OQ-05).
- Validation errors MUST NOT echo the password or raw refresh token.
- Argon2id parameters are stored with the hash; a successful login rehashes when parameters change (decided OQ-10).

---

## 12. Error Scenarios and Expected Behavior

### 12.1 Approved Error Codes

| Code | HTTP | Approved meaning |
|---|---:|---|
| `VALIDATION_ERROR` | 400 | Schema/format/enum/date/timezone/UUID validation failure. |
| `UNAUTHORIZED` | 401 | Missing/invalid/expired **access token**. |
| `INVALID_CREDENTIALS` | 401 | Login rejected. Identical response for unknown email, wrong password, and inactive user (decided OQ-03, OQ-04). |
| `INVALID_REFRESH_TOKEN` | 401 | Missing/unknown/expired/revoked refresh token; a revoked or expired session on a non-reuse refresh attempt (decided OQ-16); or an inactive user on refresh (decided OQ-20). |
| `SESSION_COMPROMISED` | 401 | Refresh reuse detected; session/family revoked. |
| `FORBIDDEN` | 403 | Not allowed; ownership normally mapped to 404. |
| `NOT_FOUND` | 404 | Missing, not owned, or wrong state. |
| `CATEGORY_NAME_TAKEN` | 409 | Category canonical-name conflict. |
| `EMAIL_TAKEN` | 409 | Registration email already exists, case-insensitively (decided OQ-02). |

### 12.2 Auth Scenario Matrix

| Scenario | HTTP | Code | Required behavior | Status |
|---|---:|---|---|---|
| Registration payload invalid | 400 | `VALIDATION_ERROR` | Reject; no account created. | Approved |
| Registration includes unexpected `timezone` | 400 | `VALIDATION_ERROR` | Reject; no account created. | Approved follow-up (2026-12-12) |
| Registration email already exists (any case) | 409 | `EMAIL_TAKEN` | Reject; no second account is created and the existing account is unchanged. Do not silently overwrite or return a silent no-op. | **Resolved** (OQ-02) |
| Login invalid credentials | 401 | `INVALID_CREDENTIALS` | Reject; no session created. Identical response for unknown email and wrong password; dummy hash verification for unknown email. | **Resolved** (OQ-03) |
| Login inactive user | 401 | `INVALID_CREDENTIALS` | Reject; no session created. Response identical to invalid credentials; do not disclose account state. | **Resolved** (OQ-04) |
| Login validation failure | 400 | `VALIDATION_ERROR` | Reject; no session created. | Approved |
| Auth-required request missing/invalid/expired access token | 401 | `UNAUTHORIZED` | Reject. | Approved |
| Refresh token missing/unknown/expired/revoked (not reuse) | 401 | `INVALID_REFRESH_TOKEN` | Reject; expired state-active token marked `EXPIRED`. | Approved |
| Refresh token reused | 401 | `SESSION_COMPROMISED` | Revoke family/session tokens and session as `REUSE_DETECTED`; audit. | Approved |
| Refresh with revoked/expired session (non-reuse) | 401 | `INVALID_REFRESH_TOKEN` | Reject; client clears local state and re-authenticates. Record the revocation reason server-side; do not return `SESSION_COMPROMISED`. | **Resolved** (OQ-16) |
| Refresh with inactive user | 401 | `INVALID_REFRESH_TOKEN` | Reject; no new pair is issued; the user’s sessions/refresh tokens cannot renew tokens while inactive; client clears local state and re-authenticates. | **Resolved** (OQ-20) |
| Logout without valid access token | 401 | `UNAUTHORIZED` | Client still clears local tokens. | Approved for access-token rejection; local clearing from main spec §6 |
| Logout success | 204 (proposed) | — | Revoke current refresh tokens as `LOGOUT`; access valid until TTL. | **Response unresolved** (OQ-14) |
| Unexpected server error | 500 | `INTERNAL_SERVER_ERROR` | Generic error; log server-side; never leak internals. | Existing backend convention; not in main spec error table |

### 12.3 Error Response Envelope

The error envelope is `{ "error": { "code", "message", "details"? } }` with `application/json` (decided OQ-13):

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable message",
    "details": {}
  }
}
```

`details` is optional and carries structured validation information (for example field paths). The machine-readable `code` is the stable client branch key, including for clearing tokens on `INVALID_REFRESH_TOKEN` or `SESSION_COMPROMISED`. `message` is human-readable and MUST NOT contain secrets, internals, or raw input values.

### 12.4 Error Message Security

- Error responses MUST NOT contain password values, password hashes, raw refresh tokens, refresh-token hashes, signing secrets, SQL, stack traces, or internal identifiers beyond approved ids.
- Invalid-login responses MUST be identical for unknown email, wrong password, and inactive user (decided OQ-03, OQ-04). Account enumeration protection is required.
- Password-reset “generic success” is defined by the main spec §2.2 and Feature 06; it remains outside this core Authentication feature.

---

## 13. Security Requirements

| ID | Requirement | Source |
|---|---|---|
| SEC-AUTH-01 | All auth endpoints and token transport MUST use HTTPS. | Main spec §2.1, §6 |
| SEC-AUTH-02 | Passwords MUST be hashed with Argon2id; plaintext/reversible storage is forbidden. Parameters MUST be encoded in the stored hash, and a successful login MUST rehash when parameters change (decided OQ-10). | Main spec §1.2 |
| SEC-AUTH-03 | Refresh tokens MUST be opaque random strings; the server stores only `HMAC-SHA256(server_secret, raw_token)`. | Main spec §1.4, §2.1 |
| SEC-AUTH-04 | Raw refresh tokens MUST NOT appear in URLs, logs, analytics, crash reports, error messages, or database rows. | Main spec §6 |
| SEC-AUTH-05 | The client MUST store refresh tokens only in Expo SecureStore and access tokens only in memory/short-lived runtime state. AsyncStorage is forbidden for both. | Main spec §6 |
| SEC-AUTH-06 | The server MUST enforce authentication and authorization; client-side checks are not trusted. | Main spec §2.1; AGENTS.md |
| SEC-AUTH-07 | Refresh rotation MUST be atomic and reuse MUST revoke the affected session/family immediately. | Main spec §1.4 |
| SEC-AUTH-08 | Reuse detection MUST be audited without storing raw tokens/secrets. Audit mechanism is unresolved (OQ-11). | Main spec §1.4 |
| SEC-AUTH-09 | Access tokens MUST be short-lived (≤15 minutes) and MUST NOT be persisted in AsyncStorage. | Main spec §2.1, §6 |
| SEC-AUTH-10 | Error responses MUST NOT leak token values, hashes, signing secrets, or internal errors. Login errors MUST hide account existence by returning identical `401 INVALID_CREDENTIALS` responses (decided OQ-03, OQ-04). | Main spec §2.7 (derived) |
| SEC-AUTH-11 | Session and refresh-token records MUST be scoped to one user; cross-user use MUST be rejected. | Main spec §1.3, §1.4 |
| SEC-AUTH-12 | Access tokens remain valid until TTL after refresh revocation and after user deactivation; the client MUST treat refresh failure as the signal to re-authenticate. Access-token validation MUST NOT consult user active state (OQ-20). | Main spec §6, §2.1 |
| SEC-AUTH-13 | Secrets used for JWT signing and refresh-token HMAC MUST come from server-side configuration/secret management and MUST NOT be committed or exposed to the client. | AGENTS.md; main spec §2.1 |
| SEC-AUTH-14 | Rate limiting, brute-force lockout, and abuse controls are NOT specified by the approved spec. They require a Product Owner/security decision before production (OQ-21). | None in approved spec |

**Security boundary note:** This document states required outcomes. It does not prescribe JWT libraries, crypto packages, key rotation, storage backends, or rate-limiting implementation. Those belong to Technical Design and the security ADR.

---

## 14. API Behavior and Expected Contracts

### 14.1 Global Conventions

- Base path: `/api/v1` (main spec §2.1).
- Transport: HTTPS; JSON request/response bodies.
- Auth header: `Authorization: Bearer <accessToken>` on auth-required endpoints.
- Timestamps: ISO 8601.
- Access token: JWT with `sub`, `sid`, `iat`, `exp`; lifetime ≤15 minutes.
- Refresh token: opaque string; JSON body only.
- Error codes: machine-readable code from §12.1.
- Current backend source mounts the registration, login, refresh, and logout routes under `/api/v1/auth`. The endpoint definitions below remain the approved **product contract**, not a claim that every behavior is fully verified; current test/build/database limitations are recorded in `technical-design.md` and the system architecture.

### 14.2 In-Scope Endpoint Summary

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/v1/auth/register` | No | Create an account. |
| POST | `/api/v1/auth/login` | No | Authenticate and create a session with an initial refresh token. |
| POST | `/api/v1/auth/refresh` | No (refresh token in body) | Rotate the refresh token and issue a new pair. |
| POST | `/api/v1/auth/logout` | Yes | Revoke the current session’s refresh tokens. |

### 14.3 `POST /api/v1/auth/register`

**Request**

```json
{
  "email": "user@example.com",
  "password": "plain-text-password",
  "displayName": "User Name"
}
```

Registration MUST NOT include `timezone`; strict validation rejects it as an unknown field with `400 VALIDATION_ERROR`. New users receive the server-managed default `Asia/Tehran`. A `locale` field is not part of the contract and MUST NOT be stored or returned.

**Success response** (decided OQ-01, OQ-12)

`201 Created` with the `user` object only. No session or tokens are returned.

```json
{
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "displayName": "User Name",
    "timezone": "Asia/Tehran",
    "isActive": true,
    "createdAt": "ISO-8601",
    "updatedAt": "ISO-8601"
  }
}
```

Registration MUST NOT auto-login and MUST NOT create a session or refresh token (decided OQ-01).

**Failure responses**

| Condition | Status | Code |
|---|---:|---|
| Invalid payload/email/password or unexpected field (including `timezone`) | 400 | `VALIDATION_ERROR` |
| Duplicate email (any case) | 409 | `EMAIL_TAKEN` (decided OQ-02) |

### 14.4 `POST /api/v1/auth/login`

**Request**

```json
{
  "email": "user@example.com",
  "password": "plain-text-password",
  "device": {
    "deviceId": "optional-stable-id",
    "label": "optional-label",
    "platform": "ios",
    "appVersion": "optional-version"
  }
}
```

**Success response** (decided OQ-12)

The approved contract is `{ accessToken, refreshToken, session, user }` with exactly these nested fields:

```json
{
  "accessToken": "jwt",
  "refreshToken": "opaque-random-string",
  "session": {
    "id": "uuid",
    "createdAt": "ISO-8601",
    "lastSeenAt": "ISO-8601",
    "expiresAt": "ISO-8601",
    "device": {
      "deviceId": "string|null",
      "label": "string|null",
      "platform": "ios|android|unknown|null",
      "appVersion": "string|null"
    }
  },
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "displayName": "User Name",
    "timezone": "Asia/Tehran",
    "isActive": true,
    "createdAt": "ISO-8601",
    "updatedAt": "ISO-8601"
  }
}
```

The `session` shape intentionally omits revoked fields because a new session is active. `device` fields are nullable when not supplied. The response MUST NOT include password hashes, token hashes, raw secrets, or locale.

**Failure responses**

| Condition | Status | Code |
|---|---:|---|
| Invalid payload | 400 | `VALIDATION_ERROR` |
| Invalid credentials (unknown email or wrong password) | 401 | `INVALID_CREDENTIALS` (decided OQ-03) |
| Inactive user | 401 | `INVALID_CREDENTIALS` (decided OQ-04) |

### 14.5 `POST /api/v1/auth/refresh`

**Request** (no access-token auth header required; refresh token is in the body)

```json
{
  "refreshToken": "opaque-random-string"
}
```

**Success response** (defined by the approved spec)

```json
{
  "accessToken": "jwt",
  "refreshToken": "new-opaque-random-string"
}
```

**Behavior:** Rotate atomically; return a new pair; client atomically replaces the SecureStore value.

**Failure responses**

| Condition | Status | Code |
|---|---:|---|
| Missing/unknown/expired/revoked token (not reuse) | 401 | `INVALID_REFRESH_TOKEN` (approved) |
| Reuse detected | 401 | `SESSION_COMPROMISED` (approved) |
| Revoked/expired session (non-reuse) | 401 | `INVALID_REFRESH_TOKEN` (decided OQ-16) |
| Inactive user | 401 | `INVALID_REFRESH_TOKEN` (decided OQ-20) |

All rows above are normative refresh failure contracts. Inactive-user rejection issues no new access or refresh token; the authenticated access token is unaffected until its own `exp`.

On any `401` from refresh (including `INVALID_REFRESH_TOKEN` or `SESSION_COMPROMISED`), the client MUST clear the SecureStore refresh token and in-memory auth state and require re-authentication.

### 14.6 `POST /api/v1/auth/logout`

**Request:** no body. **Auth:** Bearer access token.

**Behavior:** Revoke the current session’s refresh tokens with reason `LOGOUT`. Other sessions remain. The access token remains valid until TTL.

**Response:** not defined by the approved spec. Proposed `204 No Content` (OQ-14).

**Failure:** missing/invalid/expired access token → `401 UNAUTHORIZED`; the client still clears local tokens per the approved client rule.

### 14.7 Auth-Required Endpoint Behavior

For any future protected endpoint:

- A valid, unexpired access token with `sub`/`sid` is required.
- Missing/invalid/expired token → `401 UNAUTHORIZED`.
- The server MUST NOT rely on client-declared identity or client-side authorization.
- Access tokens remain valid until TTL even if the session’s refresh capability was revoked or the user becomes inactive (decided OQ-20).
- The endpoint’s domain authorization (for example task ownership) is defined by that feature, not here.

### 14.8 Out-of-Scope Endpoints Referenced by the Main Specification

These are **not specified here** and must not be treated as part of the core Authentication feature:

- `POST /api/v1/auth/password/change` — standalone Feature 05.
- `POST /api/v1/auth/password/reset/request` — approved Feature 06.
- `POST /api/v1/auth/password/reset/confirm` — approved Feature 06.
- `GET /api/v1/sessions` — Feature 06 session management.
- `DELETE /api/v1/sessions/:sessionId` — Feature 06 session management.
- `POST /api/v1/sessions/revoke-all` — Feature 06 session management.

The core Authentication feature does not own these separate flows. Their approved contracts and feature status are tracked in the main specification and [`../06-account-security-management/specification.md`](../06-account-security-management/specification.md). Authentication-side revocation effects remain dependencies in §2.3 and §10.4. Recovery delivery and token lifecycle were approved by the Product Owner on 2026-12-12, superseding the earlier deferral.

---

## 15. Acceptance Criteria

All criteria are written from the user/product perspective and must be verifiable by automated or manual tests. Criteria marked **blocked** depend on an open product decision and cannot be implemented until resolved.

### 15.1 Registration

- [ ] **AC-REG-01** Given valid `email`, `password`, and `displayName` with no timezone field, when the user registers, then an active account is created with `timezone = Asia/Tehran` and the response contains no locale field.
- [ ] **AC-REG-02** Given a registration request containing any `timezone` value, when submitted, then it fails with `400 VALIDATION_ERROR` and no account is created.
- [ ] **AC-REG-03** Given the registration screen, when a user submits valid details, then no timezone control is shown and the request omits `timezone`.
- [ ] **AC-REG-04** Given an existing account, when a registration uses the same email with different letter case, then the request is rejected with `409 EMAIL_TAKEN`, the existing account is unchanged, and no second account is created.
- [ ] **AC-REG-05** Given a registration with a display name containing surrounding whitespace, when the account is created, then the stored/returned display name is trimmed and non-empty. Empty-after-trim is rejected with `400 VALIDATION_ERROR`.
- [ ] **AC-REG-06** Given a successful registration, when examining stored data and responses, then the password is present only as a one-way hash and never in plaintext, and no locale is stored.
- [ ] **AC-REG-07** Given a successful registration, then the response is `201 { user }` with no `accessToken`, `refreshToken`, or `session`, and no session or refresh-token row is created.

### 15.2 Login

- [ ] **AC-LOG-01** Given valid credentials for an active user, when the user logs in, then a new session and its initial refresh token are created atomically and the response contains `accessToken`, `refreshToken`, `session`, and `user`.
- [ ] **AC-LOG-02** Given valid credentials for an active user, when the user logs in, then the access token contains `sub`, `sid`, `iat`, and `exp`, and `sid` matches the returned/created session.
- [ ] **AC-LOG-03** Given an inactive user, when the user attempts to log in, then no session is created and the server returns `401 INVALID_CREDENTIALS` with the same body as invalid credentials.
- [ ] **AC-LOG-04** Given wrong credentials or an unknown email, when login is attempted, then no session is created and the server returns `401 INVALID_CREDENTIALS`; the response is indistinguishable from the inactive-user case, and an unknown email still performs a dummy hash verification.
- [ ] **AC-LOG-05** Given an existing active session, when the same user logs in again, then a distinct new session is created and the existing session is not revoked.
- [ ] **AC-LOG-06** Given optional device metadata, when the user logs in, then the metadata is associated with the new session and returned in the approved `session.device` fields (`deviceId`, `label`, `platform`, `appVersion`, nullable when absent). *(Exact validation limits remain blocked by OQ-15.)*
- [ ] **AC-LOG-07** Given a login request that omits required fields, when submitted, then the server returns `400 VALIDATION_ERROR` and creates no session.

### 15.3 Access and Refresh Tokens

- [ ] **AC-TOK-01** Given a successful login/refresh, then the access-token lifetime is greater than zero and no greater than 15 minutes.
- [ ] **AC-TOK-02** Given an auth-required request with a missing, malformed, invalid-signature, or expired access token, then the server returns `401 UNAUTHORIZED`.
- [ ] **AC-TOK-03** Given a valid access token, then the server accepts it as `Authorization: Bearer <token>` and does not require the refresh token.
- [ ] **AC-TOK-04** Given the server’s stored state and logs, then refresh tokens are stored only as HMAC-SHA256 hashes and raw refresh tokens do not appear in logs or responses other than the token-issuing response body.
- [ ] **AC-TOK-05** Given a session with one state-active refresh token, when a new state-active token is about to be issued, then the system ensures at most one state-active token exists and expired state-active rows are handled as `EXPIRED`.
- [ ] **AC-TOK-06** Given an access token that is still unexpired after logout or session revocation, then a protected endpoint still accepts it until its TTL. *(This is the approved revocation-window behavior.)*
- [ ] **AC-TOK-07** Given an access token issued before its user is deactivated, when the token is still unexpired, then a protected endpoint still accepts it until its original `exp`; access-token validation does not consult user active state (decided OQ-20).

### 15.4 Refresh and Rotation

- [ ] **AC-REF-01** Given a valid unused refresh token and a valid session, when the client refreshes, then the response contains a new `accessToken` and a new `refreshToken`, and the old refresh token can no longer be used.
- [ ] **AC-REF-02** Given a refresh token that has already been used/replaced, when it is presented again, then the server returns `401 SESSION_COMPROMISED`, revokes the affected family/session refresh tokens and session with `REUSE_DETECTED`, and records an audit event.
- [ ] **AC-REF-03** Given a missing, unknown, expired, or revoked refresh token that is not a reuse case, when the client refreshes, then the server returns `401 INVALID_REFRESH_TOKEN`; an expired state-active token is marked `EXPIRED`.
- [ ] **AC-REF-04** Given a rotation where the replacement cannot be inserted, then the transaction rolls back and the old token is not left consumed.
- [ ] **AC-REF-05** Given a revoked or expired session and a non-reuse refresh attempt, then the server returns `401 INVALID_REFRESH_TOKEN` and the client clears local auth state and re-authenticates.
- [ ] **AC-REF-06** Given an inactive user, when the client refreshes, then the server returns `401 INVALID_REFRESH_TOKEN`, no new pair is issued, and no session/refresh token can renew tokens while the user is inactive (decided OQ-20).
- [ ] **AC-REF-07** Given successful refresh on the client, then the SecureStore refresh token is replaced atomically with the new value and the in-memory access token is updated.
- [ ] **AC-REF-08** Given any `401` from refresh (including `INVALID_REFRESH_TOKEN` or `SESSION_COMPROMISED`) on the client, then the SecureStore refresh token and in-memory auth state are cleared and the user is routed to login.
- [ ] **AC-REF-09** Given concurrent refresh attempts with the same token, then at most one rotation succeeds and no state with two active tokens or a consumed token without a replacement is committed. *(Exact competing-request response follows the approved reuse procedure.)*
- [ ] **AC-REF-10** Given successful rotation, then the replacement token belongs to the same session and token family with `parent_token_id` pointing to the consumed token.

### 15.5 Logout

- [ ] **AC-OUT-01** Given an authenticated current session, when the user logs out, then the current session’s refresh tokens are revoked with `LOGOUT` and other sessions are unaffected.
- [ ] **AC-OUT-02** Given a successful logout, when the old refresh token is used, then refresh fails with `401 INVALID_REFRESH_TOKEN`.
- [ ] **AC-OUT-03** Given a successful logout, then the previously issued access token remains valid until its TTL.
- [ ] **AC-OUT-04** Given a logout call that fails or times out on the client, then the client still clears the SecureStore refresh token and in-memory tokens, except for an approved retry policy. *(Response/retry policy blocked by OQ-14.)*
- [ ] **AC-OUT-05** Given a logout request with an invalid/expired access token, then the server rejects it with `401 UNAUTHORIZED` while the client still clears local auth state.

### 15.6 Session Behavior

- [ ] **AC-SESS-01** Given a successful login, then the session id matches the access-token `sid` and the session belongs to the authenticated user.
- [ ] **AC-SESS-02** Given multiple logins for one user, then each has a distinct session and refresh-token family; none silently replaces another.
- [ ] **AC-SESS-03** Given a session that is revoked or expired, when refresh is attempted, then the request is rejected and no new access/refresh pair is issued.
- [ ] **AC-SESS-04** Given an authentication/session operation for one user, then no session or refresh token belonging to another user can be used or observed.
- [ ] **AC-SESS-05** Given Feature 06's revoke-all operation, then every active session **except the current session** is revoked, and the current session remains valid. *(Endpoint is owned by Feature 06; the locked constraint is a dependency here.)*
- [ ] **AC-SESS-06** Given a successful Feature 05 password change, then other sessions are revoked with `PASSWORD_CHANGE` and the current session remains. Given a successful Feature 06 password reset, then all sessions are revoked with `PASSWORD_RESET`. *(Separate feature contracts; revocation effects are dependencies here.)*
- [ ] **AC-SESS-07** Given a session whose refresh tokens are revoked, then existing access tokens remain valid until TTL and the client re-authenticates when refresh fails.

### 15.7 Validation and Errors

- [ ] **AC-ERR-01** Given any invalid auth input defined in §11, then the server returns `400 VALIDATION_ERROR` with a machine-readable code and no sensitive values.
- [ ] **AC-ERR-02** Given a missing/malformed access token, then the server returns `401 UNAUTHORIZED`.
- [ ] **AC-ERR-03** Given a refresh failure, then the response distinguishes `INVALID_REFRESH_TOKEN` from `SESSION_COMPROMISED` exactly as approved.
- [ ] **AC-ERR-04** Given an unexpected server error, then the response is a generic `500 INTERNAL_SERVER_ERROR` and internal details are not exposed to the client.
- [ ] **AC-ERR-05** Given any `401` from refresh (including `INVALID_REFRESH_TOKEN` or `SESSION_COMPROMISED`), then the client clears auth state and requires re-authentication.
- [ ] **AC-ERR-06** Given a duplicate registration, the response is `409 EMAIL_TAKEN`. Given invalid credentials or an inactive user at login, the response is the identical `401 INVALID_CREDENTIALS`.

### 15.8 Security

- [ ] **AC-SEC-01** Given production transport, then auth endpoints and tokens are served only over HTTPS.
- [ ] **AC-SEC-02** Given stored password data, then only a one-way hash is present and no plaintext/reversible password is stored.
- [ ] **AC-SEC-03** Given stored refresh-token data, then only HMAC-SHA256 hashes are present and no raw token is stored.
- [ ] **AC-SEC-04** Given the mobile client, then refresh tokens are stored in Expo SecureStore and access tokens are kept only in memory; AsyncStorage is not used for either.
- [ ] **AC-SEC-05** Given logs, analytics, crash reports, and error responses, then no raw refresh tokens, passwords, hashes, or signing secrets appear.
- [ ] **AC-SEC-06** Given an auth-required endpoint, then the server enforces authentication and never trusts a client-declared user identity or client-side authorization.
- [ ] **AC-SEC-07** Given refresh-token reuse, then the session is revoked promptly and an audit event is recorded without secrets.
- [ ] **AC-SEC-08** Given API responses for users and sessions, then they contain no `password_hash`, no locale, and no token hashes.
- [ ] **AC-SEC-09** Given a request for refresh, then the refresh token is sent in the JSON body and never in a URL query parameter.

---

## 16. Testing Requirements

Testing follows the repository rules in `AGENTS.md`: do not skip tests, do not weaken tests to pass, and do not claim a pass without executing the tests. Authentication is high-risk; tests must cover both success and failure paths, authorization boundaries, concurrency, and secret handling.

### 16.1 Backend Tests

| Area | Required tests |
|---|---|
| Registration | Valid registration with server default timezone; unexpected timezone field rejected; timezone omitted by registration UI/request; trimmed/empty display name; case-insensitive duplicate email; no locale stored/returned; password stored as hash. |
| Login | Valid credentials; wrong password; unknown email; inactive user; missing fields; device metadata persistence; new session does not revoke existing sessions; response top-level keys/contract. |
| Access tokens | Claims `sub`/`sid`/`iat`/`exp`; TTL ≤15 minutes; missing/malformed/invalid/expired token → `401 UNAUTHORIZED`; bearer enforcement. |
| Refresh | Valid rotation; old token unusable; expired token; unknown token; revoked token; expired state-active token marked `EXPIRED`; session revoked; session expired; inactive user; atomically rolled-back insertion failure. |
| Reuse detection | Used token reuse; revoked token reuse; replaced token reuse; `401 SESSION_COMPROMISED`; family/session refresh tokens revoked with `REUSE_DETECTED`; session revoked; audit event recorded; no raw token in audit. |
| Logout | Current refresh tokens revoked with `LOGOUT`; other sessions unaffected; old refresh token rejected; access token remains valid until TTL; invalid access token rejected. |
| Concurrency | Parallel refresh with the same token; only one success; no two active tokens; no consumed token without replacement; consistent reuse handling. |
| Ownership | A session/refresh token for user A cannot be used to access user B’s session; cross-user attempts rejected. |
| Errors | Exact approved codes/statuses; generic 500; no sensitive leakage; envelope stability. |
| Security | Password hash only; HMAC-SHA256 refresh hashes only; no raw token in logs/responses; HTTPS assumption documented; server-side enforcement. |

### 16.2 Frontend Tests

| Area | Required tests |
|---|---|
| Token storage | Refresh token read/write goes through SecureStore; no AsyncStorage usage; access token remains in memory; no sensitive values in logs. |
| Login flow | Successful login stores refresh token, keeps access token in memory, and updates auth state. |
| Refresh flow | Refresh reads SecureStore, calls `/auth/refresh`, atomically replaces the stored token, updates the access token. |
| Refresh failure | `401 INVALID_REFRESH_TOKEN` and `401 SESSION_COMPROMISED` clear SecureStore and in-memory state and route to login. |
| Logout | Calls logout with access token when available; clears local state on success, failure, and timeout (subject to approved retry policy). |
| App restart | With a stored refresh token, the app obtains a new access token via refresh; without one, it requires login. |
| Validation/UX guards | Client-side validation does not replace server validation; server `VALIDATION_ERROR` is surfaced by code, not by parsing free text. Registration sends only email, password, and display name; the server rejects timezone input and applies the `Asia/Tehran` default. |

### 16.3 Contract and Integration Tests

- Request/response contract tests for registration, login, refresh, and logout, including top-level keys and error codes.
- Tests must fail if a response exposes `password_hash`, token hashes, raw refresh tokens outside the issuing response, or locale.
- Tests must cover both `INVALID_REFRESH_TOKEN` and `SESSION_COMPROMISED` client branching.
- Backend integration tests should use the approved PostgreSQL setup and verify the required transaction behaviors; unit-only mocks are insufficient for rotation/reuse correctness.
- Frontend tests must mock the API boundary, not bypass the auth/session logic.

### 16.4 Manual / End-to-End Checks

- Register, log in, restart the app, and confirm the session continues via refresh.
- Log out and confirm the refresh token is cleared and cannot be reused.
- Revoke a session (via future flow or test helper) and confirm refresh fails while the unexpired access token still works until TTL.
- Trigger reuse detection (for example by replaying an old token) and confirm `SESSION_COMPROMISED`, local clearing, and re-authentication.
- Verify multiple devices create independent sessions.
- Verify no refresh token appears in URLs, logs, analytics, or error screens.

### 16.5 Quality Gates

Before an authentication implementation is considered complete:

- Tests are written first where practical (TDD: Red → Green → Refactor).
- Backend and frontend lint, typecheck, tests, and build pass independently.
- No tests are skipped or weakened.
- Security-sensitive tests are reviewed independently.
- Documentation and API contracts are updated if an open question is resolved.

---

## 17. Dependencies, Assumptions, and Open Questions

### 17.1 Dependencies

| Dependency | Why it matters | Current state |
|---|---|---|
| Approved main specification | Normative source for schema, contracts, error codes, security decisions, and locked decisions. | Present: `docs/specification.md`. |
| Security ADR | Must select Argon2id vs bcrypt and define password/security policy. | Algorithm decided as Argon2id (OQ-10); parameter values remain a Technical Design/security ADR detail. |
| Auth data model | Requires `users`, `user_sessions`, and `refresh_tokens` with the approved constraints/indexes. | Prisma models and committed migrations exist; client generation and database validation remain unverified in this mission. |
| Audit mechanism | Reuse detection must be audited. | Structured security/reuse logs exist; no durable audit entity/store is defined; OQ-11 remains open. |
| Expo SecureStore | Required refresh-token storage on device. | Present as a frontend dependency and used for native refresh-token storage; native/device runtime was not tested in this mission. |
| HTTPS / deployment | Required for token transport. | Not part of the local bootstrap; must be provided by deployment. |
| PostgreSQL | Server-side session/token state and transaction/locking requirements. | Local Docker Compose and product migrations exist; no database connection or integration test ran in this mission. |
| Time source | Session/token expiry and audit timestamps. | Server time; clock-skew policy not defined. |
| Error envelope decision | Client must reliably branch on `INVALID_REFRESH_TOKEN` vs `SESSION_COMPROMISED`. | Decided: `{ error: { code, message, details? } }` (OQ-13). |
| TTL configuration | Access token (≤15m), refresh token, and absolute session lifetime. | Session/refresh lifetime decided as 30 days (OQ-09); exact access-token TTL remains unresolved within the 15-minute maximum (OQ-08). |
| Rate limiting / abuse controls | Production protection of login/refresh. | The approved product policy remains unspecified (`OQ-21`). Current source has a provisional per-process, per-route IP limit of 10 requests/60 seconds with `429`/`Retry-After`; this does not resolve or amend the product contract. |

### 17.2 Assumptions

These are **derived** from the approved spec or explicitly marked as assumptions. They are not new product decisions. Any that the Product Owner rejects must be corrected in this document before implementation.

| ID | Assumption | Basis |
|---|---|---|
| A-01 | Login resolves email case-insensitively. | Required for consistency with `UNIQUE (lower(email))`; derived. |
| A-02 | Multiple sessions per user are allowed. | Approved session model and revoke-all semantics; derived. |
| A-03 | A new login does not revoke existing sessions. | No such revocation is defined for login; derived. |
| A-04 | Registration creates an active user and has no email-verification step. | `is_active` default true; no verification flow in the spec; derived. |
| A-05 | An unexpired access token remains valid until TTL after logout/revocation/password change/reset/reuse. | Explicit in main spec §6. |
| A-06 | Each login starts a new refresh-token family and its own session. | Login procedure creates a new session and initial family; derived. |
| A-07 | Each rotation stays in the same session and token family. | Explicit in main spec §1.4. |
| A-08 | Registration returns `201 { user }` only and does not auto-login. | Decided OQ-01. |
| A-09 | The approved spec does not define client serialization of refresh calls. | No single-flight rule in the main spec; Technical Design consideration. |
| A-10 | Session status is active when not revoked and not expired, revoked when `revoked_at` is set, expired when `expires_at <= now()`. | Main spec §2.3 status derivation. |
| A-11 | `platform` values are `ios`, `android`, `unknown`, or null in session responses. | Main spec §2.3. |
| A-12 | The server returns a generic 500 for unexpected errors and does not expose internals. | Existing backend behavior; consistent with security expectations. |
| A-13 | Error envelopes are `{ error: { code, message, details? } }` with a stable machine-readable code. | Decided OQ-13. |

### 17.3 Open Questions Requiring Product-Owner Approval

The following ambiguities were found in the approved specification or arise from applying it to this feature. Resolved items record the Product Owner’s explicit decision; unresolved items remain questions. No prioritized question remains open; the remaining items are lower-priority follow-ups (see §17.4).

| ID | Question | Why it matters | Decision / proposed handling | Status / blocking |
|---|---|---|---|---|
| OQ-01 | Does successful registration return only a user, or also tokens/session (auto-login)? What status/body? | Defines the registration contract and client flow. | **Decided:** `201 { user }`, no auto-login; registration creates no session or tokens. | **Resolved.** |
| OQ-02 | What status/code is returned for a duplicate email? | User-facing error and client handling; approved error table has no email-conflict code. | **Decided:** `409 EMAIL_TA error table has no email-conflict code. | **Decided:** `409 EMAIL_TAKEN`, identical for case variants; added to main spec §2.7. | **Resolved.** |
| OQ-03 | What status/code/message is returned for invalid login credentials? Must unknown email and wrong password be indistinguishable? | Login error contract and account-enumeration protection. | **Decided:** `401 INVALID_CREDENTIALS`; identical for unknown email and wrong password; dummy hash verification for unknown email. | **Resolved.** |
| OQ-04 | What status/code is returned for an inactive user at login? | Login failure contract. | **Decided:** the same `401 INVALID_CREDENTIALS` as OQ-03; do not disclose account state. | **Resolved.** |
| OQ-05 | What is the password policy (minimum length, complexity, maximum, breach checks)? | Validation and security; applies to registration and the separate password-change/recovery flows. | **Decided:** 12–128 characters; Unicode allowed; no composition rules; no rotation; no trimming/alteration; breached-password screening deferred. | **Resolved.** |
| OQ-06 | What email format, maximum length, and trimming rules apply? | Validation and canonicalization; affects uniqueness. | **Decided:** trim surrounding whitespace; exactly one `@`; non-empty local part/domain; dot in domain; no spaces/control characters; max 254; lowercase identity. | **Resolved.** |
| OQ-07 | What is the maximum `displayName` length and are there character restrictions? | Validation and storage. | No approved limit. Proposed 1–100 code points after trim; reject control characters. | Before UI validation. |
| OQ-08 | What is the exact access-token TTL? | Client refresh scheduling and security. | Any value ≤15 minutes (approved max); design may select within the bound. | No — bounded by 15m. |
| OQ-09 | What are the refresh-token TTL and absolute session lifetime? | Session durability and re-auth frequency; required to set `expires_at`. | **Decided:** 30-day absolute session; refresh tokens expire at session expiry; rotation does not extend the session. | **Resolved.** |
| OQ-10 | Argon2id or bcrypt? | Password hashing implementation and security ADR. | **Decided:** Argon2id with parameters encoded in the hash; rehash on successful login when parameters change. | **Resolved.** |
| OQ-11 | What does “audit” mean for reuse detection (entity, fields, retention, destination)? | Required behavior but no approved audit model. | Define an audit event/table or equivalent; must not store raw tokens. | Before reuse-detection completion. |
| OQ-12 | What exact fields belong in the login `session` and `user` objects? | Contract stability and client models. | **Decided:** minimal explicit fields defined in §14.4; no revoked fields on a new session; no hashes/locale. | **Resolved.** |
| OQ-13 | What is the error response envelope? | Client must parse codes reliably. | **Decided:** `{ error: { code, message, details? } }` with `application/json`. | **Resolved.** |
| OQ-14 | What is the logout success status/body, retry policy, and idempotency behavior? | Client local-clearing behavior and network-failure handling. | Proposed `204`; client clears locally regardless. | Before logout completion. |
| OQ-15 | What validation applies to `deviceId`, `label`, `platform`, `appVersion`? | Request validation and session metadata. | Platform enum `ios/android/unknown`; other lengths/formats need approval. | Before strict validation. |
| OQ-16 | What code is returned when refresh is attempted for a revoked or expired session (not token reuse)? | Client branching. | **Decided:** `401 INVALID_REFRESH_TOKEN`; record the revocation reason server-side; do not use `SESSION_COMPROMISED` unless reuse is detected. | **Resolved.** |
| OQ-17 | Are password change, password reset, and advanced session management separate features? | Scope boundary; avoids duplicate specifications. | **Decided:** yes, they are separate feature slices; their authentication-side revocation effects remain dependencies. | **Resolved.** |
| OQ-18 | Is any grace/idempotency allowed for a lost refresh response, or is strict reuse detection final? | False-positive session revocation risk. | Approved spec is strict; no grace is added without approval. | Before production hardening. |
| OQ-19 | When is `refresh_token_revoked_reason.ROTATED` used, given rotation must not set `revoked_at`/`revoked_reason`? | Enum/schema consistency. | Follow rotation procedure; clarify enum usage. | No — clarification. |
| OQ-20 | For an inactive user, does an existing unexpired access token remain valid until TTL? What status/code is returned when that user attempts refresh? | Security vs the approved access-token window; determines whether access-token validation must consult user state and what the client does on refresh. | **Decided:** (1) an already-issued access token remains valid until its original `exp`, even after deactivation; access-token validation does not consult user active state; (2) refresh by an inactive user returns `401 INVALID_REFRESH_TOKEN`, issues no new pair, and cannot renew tokens. | **Resolved.** |
| OQ-21 | Are rate limiting, lockout, and brute-force protections required for MVP? | Production security. | Not specified; PO/security decision needed. | Before production. |
| OQ-22 | Should unknown request fields be rejected or ignored? What about wrong content type? | Validation strictness and client compatibility. | Not specified; needs approval. | Before strict validation. |
| OQ-23 | On session expiry, is the session row marked `revoked_at = now()`/`EXPIRED`, or is expiry derived only from `expires_at`? | Audit/status consistency and cleanup. | Approved spec defines refresh-token `EXPIRED` cleanup but not session marking; confirm. | Before session-expiry implementation. |

### 17.4 Blocking Summary

**Resolved by Product Owner decisions:** OQ-01, OQ-02, OQ-03, OQ-04, OQ-05, OQ-06, OQ-09, OQ-10, OQ-12, OQ-13, OQ-16, OQ-17, OQ-20.

**Should be resolved before the related sub-feature is considered complete:** OQ-07, OQ-11, OQ-14, OQ-15, OQ-23.

**Can proceed with documented approved behavior; resolve before production hardening:** OQ-08 (within 15m bound), OQ-18, OQ-19, OQ-21, OQ-22.

**OQ-20 is resolved.** Authentication Technical Design may implement the inactive-user behavior: unexpired access tokens remain valid until `exp`, and refresh returns `401 INVALID_REFRESH_TOKEN` without renewal.

---

## 18. Technical Design Boundary

This document deliberately stops at product behavior, security requirements, and contract expectations. The following belong to Technical Design and MUST NOT be treated as decided here:

- Prisma models, migrations, SQL constraints/indexes, and database access patterns.
- Backend module/folder structure, route/controller/service split, middleware wiring, and dependency injection.
- JWT library, signing algorithm details, key management, and key rotation.
- Password-hashing library, parameters, and migration/rehash strategy.
- Refresh-token generation length/entropy, HMAC secret management, and token format.
- Audit storage schema, retention, and query implementation.
- Rate-limiting/lockout implementation and infrastructure.
- Frontend state management, SecureStore wrapper, API client typing, navigation guards, and screen design.
- Test database strategy, fixtures, and concurrency-test tooling.
- Deployment, TLS termination, observability, and alerting.

Technical Design MUST conform to this document and the approved main specification. If design work finds a product-level conflict or an unresolved decision, it must return to the Product Owner rather than silently choosing behavior.

---

## 19. Traceability to the Approved Specification

| Approved main-spec area | Coverage in this document |
|---|---|
| §0 Locked decisions (revoke-all excludes current session) | §2.3, §10.5, AC-SESS-05 |
| §1.1 Auth enums | §7.4 |
| §1.2 `users` (email, password hash, display name, timezone, active, no locale) | §5, §11, §13, AC-REG-01 … AC-REG-07 |
| §1.3 `user_sessions` (session identity, expiry, revocation, device, IP) | §10, AC-SESS-01 … AC-SESS-07 |
| §1.4 `refresh_tokens` (hash, family, rotation, reuse, active-token rule, transaction behavior) | §7, §8, AC-TOK-04/05, AC-REF-01 … AC-REF-10 |
| §2.1 Global API conventions (base, bearer, JWT claims, TTL, refresh transport, timestamps) | §7, §14.1 |
| §2.2 Auth endpoints — in-scope subset (`register`, `login`, `refresh`, `logout`) | §14.3 … §14.6 |
| §2.2 Auth endpoints — out-of-scope subset (password change/reset, session list/revoke/revoke-all) | §2.2, §2.3, §10.4, §14.8 |
| §2.3 `GET /sessions` response semantics (current session, status derivation) | §10.3, A-10, A-11; endpoint out of scope |
| §2.7 Error codes | §12 |
| §6 Mobile refresh-token transport/storage and client flows | §13, §14, AC-SEC-04, AC-OUT-01 … AC-OUT-05, AC-REF-07/08 |
| §7 Consistency checklist | §19 (this table), §20 |

The following main-spec areas are intentionally **not** covered: §3 normalization/search, §4 tasks/categories, §5 dashboard/trash. They belong to separate features.

---

## 20. Consistency Verification and Change Control

### 20.1 Consistency Checks Performed

| Check | Result |
|---|---|
| Registration uses the approved fields; no locale field is introduced. | Consistent (main spec §1.2, §2.2). |
| Timezone defaults to `Asia/Tehran` and is IANA-validated. | Consistent (main spec §1.2). |
| Email uniqueness is case-insensitive via `lower(email)`. | Consistent (main spec §1.2). |
| Password storage uses Argon2id with parameters encoded in the hash and rehash-on-login. | Consistent (main spec §1.2; decided OQ-10). |
| Registration returns `201 { user }` only and does not auto-login. | Consistent (main spec §2.2; decided OQ-01). |
| Duplicate registration returns `409 EMAIL_TAKEN`; invalid/inactive login returns identical `401 INVALID_CREDENTIALS`. | Consistent (main spec §2.7; decided OQ-02, OQ-03, OQ-04). |
| Session lifetime is 30 days; refresh expires with the session; rotation does not extend it. | Consistent (main spec §1.3, §1.4, §2.1; decided OQ-09). |
| Error envelope is `{ error: { code, message, details? } }`. | Consistent (main spec §2.7; decided OQ-13). |
| Revoked/expired session refresh (non-reuse) returns `401 INVALID_REFRESH_TOKEN`. | Consistent (main spec §2.7; decided OQ-16). |
| Inactive-user access tokens remain valid until `exp`; refresh returns `401 INVALID_REFRESH_TOKEN` with no renewal. | Consistent (main spec §1.2, §2.1, §2.7, §6; decided OQ-20). |
| Password change/reset and session management are separate features. | Consistent (main spec §2.2; decided OQ-17). |
| Login creates session + initial refresh token in one transaction. | Consistent (main spec §1.4). |
| Access token claims/TTL and bearer transport match the approved contract. | Consistent (main spec §2.1). |
| Refresh token is opaque, JSON-only, HMAC-SHA256-stored, SecureStore-only on device. | Consistent (main spec §1.4, §2.1, §6). |
| Rotation consumes the old token and issues a replacement in the same family. | Consistent (main spec §1.4). |
| Reuse returns `SESSION_COMPROMISED` and revokes family/session with audit. | Consistent (main spec §1.4, §2.7); audit mechanism unresolved (OQ-11). |
| Expired/invalid/revoked refresh returns `INVALID_REFRESH_TOKEN`; expired state-active is marked `EXPIRED`. | Consistent (main spec §1.4, §2.7). |
| Logout revokes the current session refresh tokens and leaves access valid until TTL. | Consistent (main spec §2.2, §6). |
| Revoke-all excludes the current session. | Consistent (locked decision, main spec §0, §2.2); endpoint out of scope. |
| Password change/reset revocation effects are not contradicted. | Consistent as dependencies; flows out of scope (OQ-17). |
| No task/category/dashboard requirements are redefined. | Consistent; explicitly out of scope. |
| No technical design (schema/module/library decisions) is presented as product requirement. | Consistent; §18 defines the boundary. |

### 20.2 Unresolved Items

The unresolved items are listed in §17.3. They are not hidden assumptions. The remaining items are:

- `displayName` maximum length and character rules (OQ-07).
- Exact access-token TTL within the approved 15-minute maximum (OQ-08).
- Audit mechanism for reuse detection (OQ-11).
- Logout success status, idempotency, and retry policy (OQ-14).
- Device metadata validation limits (OQ-15).
- Session-expiry marking/representation (OQ-23).
- Grace/idempotency for a lost refresh response (OQ-18).
- `ROTATED` revocation-reason usage (OQ-19).
- Rate limiting/lockout (OQ-21).
- Unknown fields/content type (OQ-22).

### 20.3 Change Control

- This document MUST be updated when an open question is resolved or when the approved main specification changes.
- A resolved open question must be recorded in the relevant section, not left only in §17.3.
- Changes that alter product behavior require Product Owner approval before implementation.
- Technical Design must cite this document and the main specification; it must not silently override either.
- This document is versioned with the feature documentation. It does not create commits or implementation files by itself.

---

**End of Authentication feature specification.**

