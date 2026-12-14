# TaskFlow — Authentication Technical Design

| Field | Value |
|---|---|
| Feature | `01-authentication` |
| Status | Core lifecycle implemented; open decisions and verification status remain explicit |
| Source of truth | [`docs/specification.md`](../../specification.md) |
| Feature requirements | [`specification.md`](specification.md) |
| Product decisions | [`product-decisions.md`](product-decisions.md) |
| Architecture context | [`docs/architecture/system-architecture.md`](../../architecture/system-architecture.md) |
| Implementation status | Core registration/login/refresh/logout code, auth middleware, Prisma models/migrations, Expo auth flows, and automated test files exist. Current verification results and known limitations are recorded in §1.6 and the system architecture; source/test existence does not mean checks passed. |
| Design scope | Core authentication: registration, login, current-user identity read, refresh rotation/reuse detection, logout, access-token middleware, and the corresponding mobile flows. |
| Last reconciled | 2026-12-12 (source, status, and validation reconciliation) |

> **Authority.** The approved main specification and Authentication Feature Specification define product behavior. This document defines implementation only. If this design and the approved specifications conflict, the specifications win and this design must be corrected. No product behavior is introduced here.

> **Repository boundary.** `taskflow-frontend`, `taskflow-backend`, and `taskflow-docs` are directories in one Git repository. The frontend and backend remain separate npm/TypeScript projects with independent manifests and lockfiles, no shared runtime package, and no cross-project source imports. HTTP JSON is the only runtime integration boundary; request/response types are declared in both projects.

---

## 0. Design summary

Authentication is a short-lived **access JWT** plus a long-lived **opaque refresh token**:

- The access token is a JWT signed with HS256, valid for at most 15 minutes, containing only `sub`, `sid`, `iat`, and `exp`.
- The refresh token is a 256-bit random opaque value. The server stores only `HMAC-SHA256(server_secret, raw_token)`.
- A session has an absolute 30-day lifetime from login. Refresh tokens expire at session expiry. Rotation never extends the session.
- Refresh rotation is serialized by the per-user transaction advisory lock, PostgreSQL row locks, and a partial unique index that permits one state-active refresh token per session; login and Feature 05 Password Change share the advisory-lock constraint.
- Reuse of a used, revoked, or replaced refresh token revokes the affected session/family and returns `401 SESSION_COMPROMISED`.
- Access-token validation is stateless. It verifies signature and `exp` only. It does not read the database, session revocation state, or user active state.
- Deactivation follows the approved OQ-20 decision: an unexpired access token remains valid until `exp`; refresh returns `401 INVALID_REFRESH_TOKEN` and issues no new pair.

### 0.1 Status, sources, and conventions

**Status.** This document is a design artifact. It does not create application code, tests, dependencies, migrations, or commits. “Planned”, “will”, and “must” describe the implementation contract, not completed work.

**Source precedence.** The approved documents remain authoritative:

1. `docs/specification.md` — product contracts, schema, endpoints, error codes, and locked decisions.
2. `docs/features/01-authentication/specification.md` — authentication requirements and acceptance criteria.
3. `docs/features/01-authentication/product-decisions.md` — the decision log; the only authority for OQ status.
4. This document — implementation choices that must not change product behavior.

If this design conflicts with an approved source, the approved source wins and this design must be corrected. If implementation would require a new product behavior, stop and return the question to the Product Owner.

**Classification used in this document.**

| Class | Meaning | Change control |
|---|---|---|
| Approved requirement | Normative product behavior from the main specification, feature specification, or decision log. | Product Owner approval; update the source document first. |
| Technical choice | Implementation mechanism (library, schema shape, locking, file layout) that does not change the external contract. | Engineering decision; document changes here. |
| Assumption | A derived technical premise needed to proceed. It is not a product decision. | Correct this document if the premise is rejected or disproved. |
| Open question | An unresolved OQ from the decision log. | Do not implement silently; see §7.6. |

**Decision baseline (2026-12-06).** 13 OQs are decided: `OQ-01`, `OQ-02`, `OQ-03`, `OQ-04`, `OQ-05`, `OQ-06`, `OQ-09`, `OQ-10`, `OQ-12`, `OQ-13`, `OQ-16`, `OQ-17`, `OQ-20`. 10 remain open: `OQ-07`, `OQ-08`, `OQ-11`, `OQ-14`, `OQ-15`, `OQ-18`, `OQ-19`, `OQ-21`, `OQ-22`, `OQ-23`. The authoritative list and wording are in `product-decisions.md` §7.

---

## 1. Scope and architecture

### 1.1 In scope

**Backend**

| Capability | Contract |
|---|---|
| Registration | `POST /api/v1/auth/register` → `201 { user }`; no session or tokens. |
| Login | `POST /api/v1/auth/login` → `{ accessToken, refreshToken, session, user }`; creates session and initial refresh token atomically. |
| Current user | `GET /api/v1/auth/me` → `{ user }` using the existing `UserDto`; restores current-user identity after cold-start token refresh without database or token changes. |
| Refresh | `POST /api/v1/auth/refresh` → `{ accessToken, refreshToken }`; rotates atomically, detects reuse. |
| Logout | `POST /api/v1/auth/logout` → revokes current session refresh tokens; access token remains valid until `exp`. |
| Bearer middleware | Validates access JWT for auth-required endpoints; attaches `userId` and `sessionId`. |
| Error envelope | `{ error: { code, message, details? } }` for every error. |
| Password hashing | Argon2id with parameters encoded in the hash; rehash on successful login when parameters change. |
| Data model | `users`, `user_sessions`, `refresh_tokens`, enums, indexes, constraints, and cascades. |

**Frontend**

| Capability | Outcome |
|---|---|
| Registration screen | Email, password, and display name only. No timezone selector or timezone request field is exposed; the backend rejects `timezone` as unknown and applies the server default `Asia/Tehran`. |
| Login screen | Email/password/device metadata; stores refresh token in SecureStore and access token in memory. |
| Session restore | On app start, use the SecureStore refresh token to obtain a new access token, then fetch `/auth/me` to restore the current `UserDto`. |
| Refresh coordination | One in-flight refresh shared by all concurrent callers; retry the failed request once. |
| Logout | Best-effort server logout, then unconditional local token clearing. |
| Navigation | Unauthenticated → auth stack; authenticated → app shell; restoring → loading screen. |
| Localization | Persian (`fa`) default with RTL layout; English (`en`) switchable; no server locale. |
| UX states | Loading, field validation, form error, network error, unauthenticated, session-expired. |

### 1.2 Out of scope

- Password change (Feature 05), password recovery and session listing/revocation (Feature 06), and admin/deactivation endpoints; these remain outside core Authentication (`OQ-17`).
- Full profile editing and task, category, dashboard, and settings features. The minimal current-user read endpoint only restores the existing authenticated `UserDto` contract; it does not add profile mutation or database fields.
- Cookies, cookie-based sessions, CSRF tokens, and browser session storage.
- A product-approved rate-limit policy and production abuse infrastructure remain unresolved under `OQ-21`. The current source contains only a provisional per-process, per-route IP limiter; it does not add account lockout or per-identifier limits and does not settle the product decision.
- Audit table/schema/retention (`OQ-11`); this design uses structured server logs.
- Key rotation, asymmetric JWT algorithms, token encryption at rest, and external secret managers.
- Email verification, password breach screening, MFA, and social login. Password-reset email delivery is owned by Feature 06, outside core Authentication.
- Expo web as a supported authentication target. Web remains a development preview; it does not persist refresh tokens.
- Deployment, TLS termination, observability platform, and production CORS configuration.

### 1.3 Responsibilities

| Layer | Responsibilities | Must not do |
|---|---|---|
| Frontend | Render auth screens, collect input, call the API, keep access token in memory, store refresh token in SecureStore, coordinate refresh, navigate, localize. | Decide authorization, trust local state as authoritative, store tokens in AsyncStorage, or implement authentication rules independently of the server. |
| Backend HTTP layer | Parse JSON, validate request shape, map errors, attach auth context. | Contain business logic or database queries. |
| Backend service layer | Orchestrate registration/login/refresh/logout, hashing, token issuance, rotation, reuse detection, transaction boundaries. | Trust client identity or return raw persistence objects. |
| Backend repository layer | Prisma/raw-SQL access, row locks, conditional updates, transaction participation. | Implement HTTP concerns or leak secrets. |
| PostgreSQL | Enforce uniqueness, composite ownership, cascades, and the one-active-refresh-token invariant. | Be treated as optional; app-level checks alone are insufficient. |

### 1.4 Runtime architecture

```mermaid
flowchart LR
    U[User] --> FE[Expo app\nReact Native + Expo Router]
    FE -->|HTTPS JSON\nEXPO_PUBLIC_API_BASE_URL| API[Express 5 API\n/api/v1/auth]
    API --> MW[requireAuth\nHS256 JWT verify]
    API --> SVC[Auth service]
    SVC --> REPO[Auth repository]
    REPO --> PR[(PostgreSQL 16)]
    FE --> SS[(Expo SecureStore\nrefresh token)]
    FE --> MEM[In-memory\naccess token]
```

### 1.5 Request lifecycle

**Public auth request**

1. Expo Router screen calls `authApi`.
2. `apiRequest` builds `EXPO_PUBLIC_API_BASE_URL + /api/v1/auth/...`, sets JSON headers, and sends the body.
3. Express `express.json()` parses the body.
4. Route selects a Zod schema, then calls a thin controller.
5. Controller calls the auth service.
6. Service validates business preconditions, hashes/verifies, and uses the repository inside an explicit transaction where required.
7. Controller maps the result to the approved response shape.
8. Any failure becomes an `HttpError`/`ZodError` and is rendered by the central error handler as the approved envelope.

**Authenticated request**

1. Client adds `Authorization: Bearer <accessToken>`.
2. `requireAuth` extracts the token, verifies HS256 signature and `exp`, and validates `sub`/`sid` as UUIDs.
3. Middleware attaches `{ userId, sessionId }` to the request; it performs no database lookup.
4. The protected handler runs. Domain authorization remains the responsibility of that feature.
5. Missing/invalid/expired token → `401 UNAUTHORIZED`.

**Refresh**

1. Client performs one single-flight refresh using the SecureStore token.
2. Backend locks the session and token, validates session/user/token state, and either rotates or rejects.
3. On success, the client atomically replaces the SecureStore value and updates the in-memory access token.
4. On any `401`, the client clears SecureStore and memory, then routes to login.

### 1.6 Current implementation and verification status

| Area | Current implementation | Verification status / limitation |
|---|---|---|
| Backend app and middleware | Express app, CORS, JSON content-type enforcement/body limit, health/auth/session/category/task/dashboard/notification mounts, auth middleware, shared error handling, and the provisional auth limiter exist. Login and refresh share the per-user advisory lock used by Features 05/06 where required. | Latest regression run under Node **22.22.3** (below the declared `>=24` requirement): lint passes and the combined unit suite passes **37 files / 374 tests**, including Feature 06 recovery and notification schema coverage. Typecheck/build pass with the static Prisma-generation override. PostgreSQL integration remains **NOT RUN**; no migration/reset was attempted. |
| Auth environment and persistence | Auth secrets/TTLs are validated; Prisma models and committed auth migrations exist. | Prisma Client 7.10.1 generation, package typecheck, and build completed with the local test-only URL and `PRISMA_SCHEMA_ENGINE_BINARY=/bin/true`. This verifies TypeScript generation/compilation only, not Prisma's real schema engine or database schema; Prisma validation and migration status remain unverified. |
| Auth API | Core registration, login, authenticated `GET /api/v1/auth/me`, refresh rotation/reuse detection, and authenticated logout are implemented under `/api/v1/auth`. Features 05 and 06 add separate password-change and password-recovery endpoints without changing the core scope. | Auth route/schema/service/repository unit tests pass. The advisory-lock query now projects `pg_advisory_xact_lock(...) IS NULL` so Prisma receives a boolean rather than PostgreSQL `void`; lock identity, transaction scope, and service ordering are unchanged. Feature 05/login/refresh/password-reset concurrency integration coverage is authored but not run, so PostgreSQL locking behavior remains unverified. |
| Frontend auth | Login/register, guarded routing, single-flight refresh, native SecureStore refresh-token persistence, in-memory access token, and cold-start profile hydration through `GET /auth/me` exist; Features 05/06 add password-change and recovery routes/screens. Registration omits timezone from its UI/request and relies on the server default. | Latest full frontend Jest run passes **55 suites / 305 tests**; TypeScript typecheck and lint pass, and Expo web export passed. Checks ran under Node **22.22.3**, below the declared `>=24` requirement. Android/iOS builds and device/password-manager verification were not run. |
| Rate limiting | A provisional per-process fixed-window limiter is wired to public register/login/refresh/password-reset routes and authenticated logout/password-change routes: 10 requests per 60 seconds per route and Express-resolved request IP, then `429 TOO_MANY_REQUESTS` with `Retry-After`. No account-level lockout, per-identifier limit, or shared store is implemented. | Unit tests pass for public and authenticated route envelopes. The 10/60 threshold is not product-approved; Express `trust proxy` is not configured in application source; trusted-proxy/deployment behavior and multi-process distribution are unverified. `OQ-21` remains open. |
| Security audit persistence | Reuse/security events are structured application logs; there is no durable audit table. | `OQ-11` remains open; do not describe logging as durable audit storage. |

This table records source state, not product approval. The decision brief remains authoritative for the 13 decided and 10 open authentication questions.

### 1.7 Implementation style

- Prefer pure functions for validation, email canonicalization, DTO mapping, token generation/hashing, and reducers.
- Use small factories/composition (`createPasswordService`, `createApp` dependencies where tests need seams) instead of inheritance or service locators.
- Keep classes limited to existing error primitives (`HttpError`, `ApiError`); do not model users/sessions/tokens as classes.
- Keep files focused and reasonably sized. Do not add barrel files, generic repository abstractions, or a shared package.
- Keep HTTP, business logic, persistence, and UI concerns separate. Components render; services decide; repositories persist.
- Add a dependency only when the platform does not provide the capability and the approved design requires it.

### 1.8 Technical assumptions

These are engineering premises, not product decisions. They are recorded so a reviewer can challenge them explicitly.

| ID | Assumption | Basis | If invalid |
|---|---|---|---|
| A-01 | The server clock is authoritative for issuance, expiry, and reuse timestamps; clients never supply timestamps. | Standard token design; no approved client-time contract. | Expiry and replay tests must change. |
| A-02 | PostgreSQL 16 provides `gen_random_uuid()`, expression indexes, and partial unique indexes. | `taskflow-backend/docker-compose.yml` uses `postgres:16-alpine`; the main specification requires these indexes. | Add `pgcrypto` or adjust the migration; do not weaken the index. |
| A-03 | One refresh-token family exists per session, so “session” and “family” are the same revocation boundary. | Main specification §1.4 and the session/token model. | Revocation scope may need a separate family key. |
| A-04 | A new login creates a new session and does not revoke existing sessions. | Feature specification assumption A-03; no contrary approved behavior. | Add revocation only with an approved product change. |
| A-05 | `argon2` is the Node binding used for Argon2id; `jsonwebtoken` is the JWT library. | Approved OQ-10 and the current Node/Express stack. | Revisit the library, not the algorithm or contract. |
| A-06 | `expo-secure-store` is available on iOS/Android and unavailable on web; web uses memory only. | Expo platform behavior; web is explicitly a preview. | Web auth remains unsupported until an approved storage design exists. |
| A-07 | Automated device E2E is out of scope for this feature; the E2E gate is the documented manual checklist. | No E2E harness exists in either project today. | Add an approved E2E framework and CI job before claiming automated E2E. |
| A-08 | Integration tests use a dedicated `taskflow_test` database, never the development database. | Accepted audit finding; test-isolation requirement. | Do not run destructive tests until fixed. |
| A-09 | The generated Prisma client is disposable and regenerated from `schema.prisma`; it is never hand-edited. | Prisma workflow; `src/generated/` is gitignored. | Regenerate before typecheck/build. |
| A-10 | Device metadata is best-effort context and is never used for authorization. | Main specification session metadata fields; no authorization rule depends on them. | Do not add authorization behavior without approval. |
| A-11 | Password “characters” are counted as Unicode code points via `Array.from(value).length`. | Approved 12–128 character policy; code-point counting is deterministic. | If grapheme clusters are intended, change the validator and tests together. |
| A-12 | The access-token TTL default of 15 minutes is a technical default inside the approved bound; `OQ-08` is not silently decided. | OQ-08 allows any value ≤15 minutes. | A different value is a configuration change, not a contract change. |
| A-13 | Express 5 and the existing middleware ordering remain the HTTP foundation. | `express@5.3.0` in `package.json`; current `src/app.ts`. | Revisit the error-handler integration if Express changes. |

---

## 2. Database design

### 2.1 Relationship model

```mermaid
erDiagram
    users ||--o{ user_sessions : owns
    user_sessions ||--o{ refresh_tokens : contains
    refresh_tokens ||--o| refresh_tokens : parent
    refresh_tokens ||--o| refresh_tokens : replaced_by

    users {
        uuid id PK
        text email
        text password_hash
        text display_name
        text timezone
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    user_sessions {
        uuid id PK
        uuid user_id FK
        timestamptz created_at
        timestamptz updated_at
        timestamptz last_seen_at
        timestamptz expires_at
        timestamptz revoked_at
        enum revoked_reason
        text device_id
        text device_label
        text platform
        text app_version
        text user_agent
        text ip_first_seen
        text ip_last_seen
    }

    refresh_tokens {
        uuid id PK
        uuid session_id FK
        uuid user_id
        text token_hash
        uuid token_family_id
        uuid parent_token_id FK
        uuid replaced_by_token_id FK
        timestamptz created_at
        timestamptz expires_at
        timestamptz used_at
        timestamptz revoked_at
        enum revoked_reason
        timestamptz reuse_detected_at
        text issued_ip
        text issued_user_agent
    }
```

Ownership is enforced twice:

- `user_sessions (id, user_id)` is unique, allowing the composite foreign key from `refresh_tokens`.
- `refresh_tokens (session_id, user_id)` references `user_sessions (id, user_id) ON DELETE CASCADE`.

There is no direct `refresh_tokens.user_id → users.id` foreign key. That avoids a second cascade path to `refresh_tokens` while retaining `user_id` for audit and indexes. The composite FK guarantees that the token’s `user_id` matches its session’s owner.

### 2.2 Prisma schema

The following is the authentication portion of `taskflow-backend/prisma/schema.prisma`. Task/category models are added by their own features and are not included here.

```prisma
enum SessionRevokedReason {
  LOGOUT
  REVOKE
  REVOKE_ALL
  PASSWORD_CHANGE
  PASSWORD_RESET
  REUSE_DETECTED
  ADMIN
  EXPIRED

  @@map("session_revoked_reason")
}

enum RefreshTokenRevokedReason {
  ROTATED
  LOGOUT
  REVOKE
  REVOKE_ALL
  PASSWORD_CHANGE
  PASSWORD_RESET
  REUSE_DETECTED
  ADMIN
  EXPIRED

  @@map("refresh_token_revoked_reason")
}

model User {
  id           String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  email        String   @db.Text
  passwordHash String   @map("password_hash") @db.Text
  displayName  String   @map("display_name") @db.Text
  timezone     String   @default("Asia/Tehran") @db.Text
  isActive     Boolean  @default(true) @map("is_active")
  createdAt    DateTime @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt    DateTime @default(now()) @updatedAt @map("updated_at") @db.Timestamptz(6)

  sessions UserSession[]

  @@map("users")
}

model UserSession {
  id            String                @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  userId        String                @map("user_id") @db.Uuid
  createdAt     DateTime              @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt     DateTime              @default(now()) @updatedAt @map("updated_at") @db.Timestamptz(6)
  lastSeenAt    DateTime              @default(now()) @map("last_seen_at") @db.Timestamptz(6)
  expiresAt     DateTime              @map("expires_at") @db.Timestamptz(6)
  revokedAt     DateTime?             @map("revoked_at") @db.Timestamptz(6)
  revokedReason SessionRevokedReason? @map("revoked_reason")
  deviceId      String?               @map("device_id") @db.Text
  deviceLabel   String?               @map("device_label") @db.Text
  platform      String?               @db.Text
  appVersion    String?               @map("app_version") @db.Text
  userAgent     String?               @map("user_agent") @db.Text
  ipFirstSeen   String?               @map("ip_first_seen") @db.Text
  ipLastSeen    String?               @map("ip_last_seen") @db.Text

  user          User           @relation(fields: [userId], references: [id], onDelete: Cascade)
  refreshTokens RefreshToken[]

  @@unique([id, userId])
  @@index([userId, revokedAt, lastSeenAt(sort: Desc)])
  @@index([userId, expiresAt])
  @@map("user_sessions")
}

model RefreshToken {
  id                String                      @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  sessionId         String                      @map("session_id") @db.Uuid
  userId            String                      @map("user_id") @db.Uuid
  tokenHash         String                      @unique @map("token_hash") @db.Text
  tokenFamilyId     String                      @map("token_family_id") @db.Uuid
  parentTokenId     String?                     @map("parent_token_id") @db.Uuid
  replacedByTokenId String?                     @map("replaced_by_token_id") @db.Uuid
  createdAt         DateTime                    @default(now()) @map("created_at") @db.Timestamptz(6)
  expiresAt         DateTime                    @map("expires_at") @db.Timestamptz(6)
  usedAt            DateTime?                   @map("used_at") @db.Timestamptz(6)
  revokedAt         DateTime?                   @map("revoked_at") @db.Timestamptz(6)
  revokedReason     RefreshTokenRevokedReason?  @map("revoked_reason")
  reuseDetectedAt   DateTime?                   @map("reuse_detected_at") @db.Timestamptz(6)
  issuedIp          String?                     @map("issued_ip") @db.Text
  issuedUserAgent   String?                     @map("issued_user_agent") @db.Text

  session         UserSession    @relation(fields: [sessionId, userId], references: [id, userId], onDelete: Cascade)
  parentToken     RefreshToken?  @relation("RefreshTokenParent", fields: [parentTokenId], references: [id], onDelete: SetNull)
  childTokens     RefreshToken[] @relation("RefreshTokenParent")
  replacedByToken RefreshToken?  @relation("RefreshTokenReplacement", fields: [replacedByTokenId], references: [id], onDelete: SetNull)
  replacesTokens  RefreshToken[] @relation("RefreshTokenReplacement")

  @@index([sessionId, createdAt(sort: Desc)])
  @@index([userId, revokedAt])
  @@index([tokenFamilyId, createdAt(sort: Desc)])
  @@map("refresh_tokens")
}
```

### 2.3 Raw SQL required beyond Prisma schema

Prisma cannot express expression indexes or partial indexes, so the generated migration is edited to add them. This is required; app-level checks are not a substitute.

```sql
-- Case-insensitive identity authority for users.email.
CREATE UNIQUE INDEX users_email_lower_uidx
ON users (lower(email));

-- At most one state-active refresh token per session.
CREATE UNIQUE INDEX refresh_tokens_one_active_per_session_uidx
ON refresh_tokens (session_id)
WHERE revoked_at IS NULL
  AND used_at IS NULL
  AND replaced_by_token_id IS NULL;
```

`User.email` is deliberately **not** declared `@unique` in Prisma. The functional index is the approved uniqueness authority. The repository looks up users with `lower(email) = $1` (raw SQL through Prisma) so the same functional index serves login lookups; do not add a separate non-unique email index. Registration relies on the database index to resolve concurrent duplicates, not on a pre-check.

### 2.4 Constraints and indexes

| Object | Definition | Purpose |
|---|---|---|
| `users_email_lower_uidx` | `UNIQUE (lower(email))` | Case-insensitive identity; final duplicate-email authority; also serves the canonical lowercase lookup. |
| `user_sessions_pkey` | `PRIMARY KEY (id)` | Session identity and JWT `sid`. |
| `user_sessions_id_user_id_key` | `UNIQUE (id, user_id)` | Composite FK target; prevents cross-user token ownership. |
| `user_sessions_user_id_revoked_at_last_seen_at_idx` | `(user_id, revoked_at, last_seen_at DESC)` | Session/revocation queries. |
| `user_sessions_user_id_expires_at_idx` | `(user_id, expires_at)` | Expiry queries. |
| `refresh_tokens_token_hash_key` | `UNIQUE (token_hash)` | Opaque-token lookup; prevents duplicate hashes. |
| `refresh_tokens_one_active_per_session_uidx` | Partial unique index from §2.3 | One state-active token per session. |
| `refresh_tokens_session_id_created_at_idx` | `(session_id, created_at DESC)` | Rotation history and session revocation. |
| `refresh_tokens_user_id_revoked_at_idx` | `(user_id, revoked_at)` | User-scoped audit/revocation queries. |
| `refresh_tokens_token_family_id_created_at_idx` | `(token_family_id, created_at DESC)` | Family lineage. |
| `refresh_tokens_session_id_user_id_fkey` | Composite FK → `user_sessions(id, user_id)` `ON DELETE CASCADE` | Same-user ownership; cascade with one path. |
| `refresh_tokens_parent_token_id_fkey` | Self FK `ON DELETE SET NULL` | Lineage. |
| `refresh_tokens_replaced_by_token_id_fkey` | Self FK `ON DELETE SET NULL` | Rotation link. |

Cascade behavior:

- Deleting a user deletes their sessions.
- Deleting a session deletes its refresh tokens through the composite FK.
- There is no direct user→refresh-token cascade path.

### 2.5 Expiration and revocation semantics

| Event | Session row | Refresh tokens | Access token |
|---|---|---|---|
| Login | Insert, `expires_at = now + 30 days`, `last_seen_at = now`. | Insert one state-active token, `expires_at = session.expires_at`, new family/root. | New JWT, `exp = now + access TTL`. |
| Refresh rotation | Update `last_seen_at`, `updated_at`, `ip_last_seen`, optional user-agent. `expires_at` unchanged. | Mark current `used_at` + `replaced_by_token_id`; insert replacement in same family. | New JWT. |
| Logout | Set `revoked_at`, `revoked_reason = LOGOUT` if not already revoked. | Revoke state-active tokens with `LOGOUT`. | Valid until `exp`. |
| Reuse detected | Set `revoked_at`, `revoked_reason = REUSE_DETECTED`. | Revoke session tokens with `REUSE_DETECTED`; mark presented token `reuse_detected_at`. | Valid until `exp`. |
| Refresh token expired | No change. | If state-active, set `revoked_at`, `revoked_reason = EXPIRED`. | Valid until `exp`. |
| Session expired | No row mutation by this design; status derives from `expires_at` (`OQ-23`). | Reject refresh; optionally mark expired state-active tokens `EXPIRED` for hygiene. | Valid until `exp`. |
| User deactivated | No row mutation required by OQ-20. | No renewal while `is_active = false`; refresh rejected. | Valid until `exp`. |
| User deleted | Cascade delete. | Cascade delete. | Valid until `exp` because access validation is stateless. |

**Active-token predicate** (must match the partial index exactly):

```text
revoked_at IS NULL
AND used_at IS NULL
AND replaced_by_token_id IS NULL
```

Expiry is intentionally not part of the predicate. A row can be state-active but time-expired. Every transaction that may insert a state-active token first revokes such rows with `EXPIRED`, excluding the current token when it is being rotated.

### 2.6 Rotation state machine

```mermaid
stateDiagram-v2
    [*] --> Active: login/rotation insert
    Active --> Used: successful rotation
    Active --> Revoked: logout/reuse/expired
    Used --> Reused: presented again
    Revoked --> Invalid: presented
    Reused --> [*]: session revoked
    Invalid --> [*]: 401 INVALID_REFRESH_TOKEN
```

- A valid active token rotates once.
- A used, revoked, or replaced token in a still-active session is reuse → `SESSION_COMPROMISED`.
- A revoked/expired session is checked before token reuse → `INVALID_REFRESH_TOKEN` (OQ-16). This is what makes a post-logout token return `INVALID_REFRESH_TOKEN`, not `SESSION_COMPROMISED`.
- A missing/unknown/expired token is `INVALID_REFRESH_TOKEN`.
- An inactive user is `INVALID_REFRESH_TOKEN` (OQ-20).

### 2.7 Audit and logging

OQ-11 is not decided, so this design does **not** add an audit table. Reuse detection and security-relevant failures emit a structured server log line through a small `AuthAudit` port:

```json
{
  "event": "refresh_reuse_detected",
  "userId": "uuid",
  "sessionId": "uuid",
  "tokenFamilyId": "uuid",
  "timestamp": "ISO-8601"
}
```

This is a **temporary treatment**, not a silent resolution of OQ-11. It does not fully satisfy the feature specification’s audit requirement (`FR-AUTH-036`, `SEC-AUTH-08`, `AC-REF-02`, `AC-SEC-07`) until OQ-11 defines the audit entity, fields, retention, and destination.

Rules:

- Never log raw passwords, raw refresh tokens, token hashes, JWTs, or request bodies for auth endpoints.
- Logging is best-effort and must not change the response.
- A future OQ-11 decision may replace the logger with a `security_events` table without changing service behavior.

### 2.8 Migration order

The first authentication migration runs against an empty product schema. Order:

1. Create `session_revoked_reason` and `refresh_token_revoked_reason` enums.
2. Create `users`.
3. Create `user_sessions` with `UNIQUE (id, user_id)` and the user cascade FK.
4. Create `refresh_tokens` with the composite session FK and both self FKs.
5. Create the Prisma-generated indexes and the raw indexes from §2.3.
6. Run `prisma generate` and commit the migration SQL.

Rollback during development is a migration reset on the local database. There is no production data migration because no product tables exist yet. Do not use `prisma db push` for this feature; raw indexes must be preserved.

---

## 3. Backend design

### 3.1 Module and file structure

```text
taskflow-backend/
├── prisma/
│   ├── schema.prisma                         # + auth models/enums
│   └── migrations/
│       └── <timestamp>_auth_core/
│           └── migration.sql                 # + raw indexes
├── src/
│   ├── app.ts                                # mount /api/v1/auth
│   ├── config/
│   │   └── env.ts                            # + auth env validation
│   ├── middleware/
│   │   ├── error-handler.ts                  # + details, Zod/body-parser mapping
│   │   ├── not-found.ts
│   │   └── require-auth.ts                   # bearer JWT middleware
│   ├── modules/
│   │   └── auth/
│   │       ├── auth.routes.ts
│   │       ├── auth.controller.ts
│   │       ├── auth.service.ts
│   │       ├── auth.repository.ts
│   │       ├── auth.schemas.ts
│   │       ├── auth.mappers.ts
│   │       ├── auth.constants.ts
│   │       ├── auth.audit.ts
│   │       ├── password.ts
│   │       ├── access-token.ts
│   │       └── refresh-token.ts
│   ├── shared/
│   │   ├── http-error.ts                     # + details
│   │   └── time.ts                           # small date helpers if needed
│   └── types/
│       └── express.d.ts                      # request.auth type
└── tests/
    ├── auth/
    │   ├── register.test.ts
    │   ├── login.test.ts
    │   ├── refresh.test.ts
    │   ├── logout.test.ts
    │   ├── require-auth.test.ts
    │   ├── inactive-user.test.ts
    │   └── concurrency.test.ts
    ├── unit/
    │   ├── email.test.ts
    │   ├── password.test.ts
    │   ├── access-token.test.ts
    │   └── refresh-token.test.ts
    ├── helpers/
    │   ├── auth-fixtures.ts
    │   └── test-db.ts
    └── setup/
        └── global-setup.ts
```

Rules:

- **Routes** only define paths and middleware.
- **Controllers** parse/validate input, call the service, and map the result/error to HTTP.
- **Services** contain orchestration and transaction boundaries; they do not import Express types.
- **Repositories** contain Prisma/SQL and accept `Prisma.TransactionClient` where transaction participation is required.
- **Pure modules** (`password`, `access-token`, `refresh-token`, `auth.mappers`) have no database or Express dependency and are unit-tested directly.

### 3.2 Configuration

Add to `src/config/env.ts`:

```ts
AUTH_ACCESS_TOKEN_SECRET: z.string().min(32),
AUTH_REFRESH_TOKEN_SECRET: z.string().min(32),
AUTH_ACCESS_TOKEN_TTL: z.string().default("15m"),
```

Validation rules:

- Both secrets are required at startup. They must be different values.
- `AUTH_ACCESS_TOKEN_TTL` is parsed as seconds and must be `> 0` and `<= 900`. Accepted forms: `900s`, `15m`, `0.25h` is rejected; use integer seconds/minutes/hours. The default is `15m`. This is within the approved 15-minute maximum (`OQ-08` remains a configurable choice, not a new product rule). Add a pure `parseAccessTokenTtl` helper and unit-test accepted/rejected forms.
- Test environment may set the same variables to fixed test-only values. No secret has a production default.
- Update `tests/env.test.ts` so every valid fixture includes both secrets.
- Update `.env.example` to uncomment the placeholders and document that they are required. Do not put real secrets in the example file.
- For local development, add non-production values to the gitignored `.env` before starting the app or tests; the example file contains placeholders only. Existing `tests/env.test.ts` fixtures must include both secrets.

`AUTH_REFRESH_TOKEN_TTL` from the existing commented example is **not used**. Refresh expiry is always the session’s absolute expiry; remove the unused placeholder when updating `.env.example`. `AUTH_SESSION_TTL_DAYS` is not configurable; 30 days is an approved product decision.

### 3.3 Error model

Extend `HttpError`:

```ts
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
    readonly code = "HTTP_ERROR",
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "HttpError";
  }
}
```

Central handling:

| Source | Mapping |
|---|---|
| `HttpError` | Preserve status/code/message; include `details` only when defined. |
| `ZodError` | `400 VALIDATION_ERROR`; `details = { issues: [{ path, code, message }] }`; never include input values. |
| Body-parser JSON syntax error | `400 VALIDATION_ERROR` with a generic message. |
| Unknown error | `500 INTERNAL_SERVER_ERROR`; log server-side; generic client message. |
| Unknown route | Existing `404 NOT_FOUND` envelope. |

Rules:

- The envelope is always `{ error: { code, message, details? } }` with `application/json` (`OQ-13`).
- `message` never contains passwords, tokens, hashes, SQL, stack traces, or raw input.
- Login failures, including unknown email and inactive user, use one constant `INVALID_CREDENTIALS` response body.
- `details` is structured, not a stringified exception.

### 3.4 Request validation

Schemas live in `auth.schemas.ts`. Validation is server-authoritative; the frontend duplicates only usability checks.

| Input | Rule | Failure |
|---|---|---|
| `email` | Required string; trim; pragmatic ASCII syntax; exactly one `@`; non-empty local/domain; domain contains a dot; no spaces/control characters; ≤254 characters; lowercase identity. Unicode/IDN addresses are not supported in MVP. | `400 VALIDATION_ERROR` (registration/login). |
| `password` | Required string; 12–128 Unicode code points via `Array.from(value).length`; no trim/alteration. | `400 VALIDATION_ERROR`. |
| `displayName` | Required string; trim; non-empty after trim. No maximum until OQ-07. | `400 VALIDATION_ERROR` if empty. |
| `timezone` | Not accepted on registration; the client exposes no timezone control or request field. New users receive the server-managed `Asia/Tehran` default. | `400 VALIDATION_ERROR` when supplied as an unknown field. |
| `device` | Optional object; fields optional strings; `platform` enum `ios \| android \| unknown`. | `400 VALIDATION_ERROR` for invalid type/platform. |
| `device.deviceId` | Optional string; provisional max 128 characters. | `400 VALIDATION_ERROR`. |
| `device.label` | Optional string; provisional max 100 characters. | `400 VALIDATION_ERROR`. |
| `device.appVersion` | Optional string; provisional max 32 characters. | `400 VALIDATION_ERROR`. |
| `refreshToken` | Required non-empty string in the body. Missing/empty/non-string **after** parse is treated as `401 INVALID_REFRESH_TOKEN`, matching §11. | `401 INVALID_REFRESH_TOKEN`. |
| Unknown fields | Current auth request schemas use strict Zod objects and reject unknown fields; registration's rejection of `timezone` is explicitly approved. Broader unknown-field policy remains open under OQ-22. | `400 VALIDATION_ERROR`. |
| Content type | Body-bearing API requests require `application/json`; the app-wide middleware returns `400 VALIDATION_ERROR` for another/missing content type. No `415` code is used. The broader policy remains open under OQ-22. | `400 VALIDATION_ERROR`. |

Device length caps are safety limits, not approved product limits. They are marked provisional in §7.6 (OQ-15).

### 3.5 Password hashing

`password.ts` exposes a small service factory so tests can use low-cost parameters:

```ts
export interface PasswordService {
  hash(password: string): Promise<string>;
  verify(hash: string, password: string): Promise<boolean>;
  needsRehash(hash: string): boolean;
}

export function createPasswordService(options: argon2.Options): PasswordService;
```

Production options:

```ts
{
  type: argon2.argon2id,
  memoryCost: 19_456, // KiB
  timeCost: 2,
  parallelism: 1,
  hashLength: 32,
}
```

- Parameters are encoded by Argon2 in the stored string. No separate columns are required.
- `needsRehash` uses `argon2.needsRehash(hash, options)`.
- On successful login, if `needsRehash` is true, the service hashes the supplied password again and updates `password_hash` only if the current hash still equals the hash read during verification. This conditional update avoids clobbering a concurrent password change.
- Unknown email still calls `verify` against a precomputed dummy Argon2id hash. The dummy hash is a non-secret constant generated once by `taskflow-backend/scripts/generate-dummy-hash.ts` using the production Argon2id parameters; `argon2.verify` reads parameters from the hash, so test services can still use low-cost options. It must be a valid Argon2id hash.
- Timing equalization is best-effort: Argon2 verify duration depends on the stored hash parameters. The design guarantees the same response body and a dummy verification path for unknown emails, not a formal constant-time guarantee across all parameter sets.
- Passwords are never trimmed, normalized, lowercased, or logged.
- Test environment uses lower memory/time options to keep the suite fast; tests must still use the real Argon2 library, not a mock.

### 3.6 Access token

`access-token.ts`:

```ts
interface AccessTokenClaims {
  sub: string; // user id
  sid: string; // session id
  iat: number;
  exp: number;
}
```

- Algorithm: HS256 only. Verification passes `{ algorithms: ["HS256"] }`; never accept `none` or algorithm confusion.
- Payload contains only `sub`, `sid`, `iat`, `exp`. `jsonwebtoken` sets `iat`/`exp`; `subject` sets `sub`; `sid` is an explicit claim.
- TTL: parsed `AUTH_ACCESS_TOKEN_TTL`, default 900 seconds.
- Secret: `AUTH_ACCESS_TOKEN_SECRET`, at least 32 characters, server-only.
- `verifyAccessToken` rejects missing/malformed/expired/invalid-signature tokens. Middleware maps every failure to `401 UNAUTHORIZED`.
- No `iss`, `aud`, roles, email, or profile claims.
- No database/session/user lookup during verification. This is required by the approved revocation window and OQ-20.

`require-auth.ts`:

1. Read `Authorization`.
2. Require `Bearer <token>` (scheme case-insensitive).
3. Verify JWT.
4. Require non-empty string `sub` and `sid` that match the UUID format; otherwise treat the token as invalid.
5. Attach `request.auth = { userId: sub, sessionId: sid }`.
6. Call `next()`; otherwise next with `HttpError(401, "Unauthorized", "UNAUTHORIZED")`.

### 3.7 Refresh token

`refresh-token.ts`:

```ts
const RAW_BYTES = 32; // 256 bits

generateRawToken(): string;        // randomBytes(32).toString("base64url")
hashRefreshToken(raw: string): string; // HMAC-SHA256(secret, raw) as lowercase hex
```

- Raw token format is opaque base64url; no JSON, no user data, no timestamp.
- Server stores only the HMAC hash. The raw value exists only in the issuing response body and client SecureStore.
- `token_family_id` is a new UUID on login, shared by every rotation in that session.
- Replacement tokens use the same `session_id`, `user_id`, and `token_family_id`, with `parent_token_id = current.id`.
- The HMAC secret is `AUTH_REFRESH_TOKEN_SECRET`; it is separate from the JWT secret.
- Token lookup is by `token_hash`; the raw token is never used in a query, log, URL, or analytics event.

### 3.8 Endpoint design

All paths are under `/api/v1`. The existing `/health` routes remain unchanged.

**Endpoint summary**

| Method | Path | Auth | Request body | Success | Expected errors |
|---|---|---|---|---|---|
| POST | `/auth/register` | Public | `{ email, password, displayName }` | `201 { user }` | `400 VALIDATION_ERROR` for invalid or unknown fields (including `timezone`); `409 EMAIL_TAKEN` |
| POST | `/auth/login` | Public | `{ email, password, device? }` | `200 { accessToken, refreshToken, session, user }` | `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS` |
| POST | `/auth/refresh` | Public (refresh token in body) | `{ refreshToken }` | `200 { accessToken, refreshToken }` | `401 INVALID_REFRESH_TOKEN`, `401 SESSION_COMPROMISED` |
| POST | `/auth/logout` | Bearer access token | — | `204` (provisional, `OQ-14`) | `401 UNAUTHORIZED` |

**Flow diagrams**

Registration:

```mermaid
sequenceDiagram
    autonumber
    participant C as Expo client
    participant A as Express API
    participant S as Auth service
    participant P as PostgreSQL

    C->>A: POST /api/v1/auth/register
    A->>S: validate body, canonicalize email
    S->>S: Argon2id hash password
    S->>P: INSERT users
    alt lower(email) already exists
        P-->>S: 23505 / P2002
        S-->>A: conflict
        A-->>C: 409 EMAIL_TAKEN
    else inserted
        P-->>S: user row
        S-->>A: user
        A-->>C: 201 { user }
    end
    Note over C,P: No session, refresh token, or access token is created.
```

Login:

```mermaid
sequenceDiagram
    autonumber
    participant C as Expo client
    participant A as Express API
    participant S as Auth service
    participant P as PostgreSQL

    C->>A: POST /api/v1/auth/login
    A->>S: validate body, canonicalize email
    S->>P: SELECT user WHERE lower(email) = $1
    alt unknown email
        S->>S: verify against dummy Argon2id hash
        S-->>A: invalid credentials
    else user found
        S->>S: verify password
        alt wrong password or inactive user
            S-->>A: invalid credentials
        else valid and active
            S->>P: BEGIN
            S->>P: SELECT user FOR UPDATE; re-check is_active + password_hash
            S->>P: INSERT user_sessions
            S->>P: INSERT refresh_tokens (HMAC hash, new family)
            S->>P: COMMIT
            S->>S: sign access JWT with sub/sid/iat/exp
            S-->>A: tokens + session + user
        end
    end
    A-->>C: 200 or 401 INVALID_CREDENTIALS
```

Refresh:

```mermaid
sequenceDiagram
    autonumber
    participant C as Expo client
    participant A as Express API
    participant S as Auth service
    participant P as PostgreSQL

    C->>A: POST /api/v1/auth/refresh
    A->>S: hash presented refresh token
    S->>P: find token by token_hash (unlocked discovery)
    alt token not found
        S-->>A: invalid
        A-->>C: 401 INVALID_REFRESH_TOKEN
    else token found
        S->>P: BEGIN
        S->>P: lock session; lock user; lock token
        S->>S: validate session, user active, token state
        alt session revoked/expired or user inactive
            opt expired session hygiene
                S->>P: revoke state-active tokens as EXPIRED
            end
            S->>P: COMMIT
            S-->>A: invalid
            A-->>C: 401 INVALID_REFRESH_TOKEN
        else token used/revoked/replaced
            S->>P: mark reuse_detected_at
            S->>P: revoke session tokens and session as REUSE_DETECTED
            S->>P: COMMIT
            S-->>A: reuse
            A-->>C: 401 SESSION_COMPROMISED
        else token valid
            S->>P: cleanup expired state-active tokens (exclude current)
            S->>P: mark current used + replaced_by_token_id
            S->>P: insert replacement in same session/family
            S->>P: COMMIT
            S-->>A: rotated
            A-->>C: 200 { accessToken, refreshToken }
        end
    end
```

Logout:

```mermaid
sequenceDiagram
    autonumber
    participant C as Expo client
    participant M as requireAuth
    participant A as Express API
    participant S as Auth service
    participant P as PostgreSQL

    C->>M: POST /api/v1/auth/logout + Bearer token
    M->>M: verify HS256 signature and exp (no DB)
    alt token missing/invalid/expired
        M-->>C: 401 UNAUTHORIZED
    else token valid
        M->>A: request.auth = { userId, sessionId }
        A->>S: logout(userId, sessionId)
        S->>P: BEGIN
        S->>P: lock session; revoke session and state-active tokens as LOGOUT
        S->>P: COMMIT
        S-->>A: ok
        A-->>C: 204 (provisional, OQ-14)
        Note over C: Client clears SecureStore and memory regardless.
    end
```

#### 3.8.1 `POST /api/v1/auth/register`

**Controller flow**

1. Parse `registerSchema`.
2. Call `authService.register`.
3. Return `201` with `{ user: toUserDto(user) }`.

**Service flow**

1. Canonicalize email to lowercase.
2. Hash password with Argon2id.
3. Insert the user with `is_active = true`, trimmed display name, and timezone (default `Asia/Tehran`).
4. Catch a PostgreSQL unique violation (`23505`, Prisma `P2002`) and return `409 EMAIL_TAKEN`. Do not pre-check with a race-prone `findFirst`-then-insert flow. Because `users_email_lower_uidx` is a raw functional index, treat SQLSTATE `23505` as the primary signal; do not depend on Prisma `meta.target` field names.
5. Return the created user. No session, refresh token, or access token is created.

**Transaction boundary:** a single insert. No explicit transaction is required; the unique index resolves concurrent duplicates.

**Responses**

| Condition | Status | Code |
|---|---:|---|
| Success | 201 | — |
| Invalid payload/timezone/email/password | 400 | `VALIDATION_ERROR` |
| Duplicate email (any case) | 409 | `EMAIL_TAKEN` |

#### 3.8.2 `POST /api/v1/auth/login`

**Controller flow**

1. Parse `loginSchema`.
2. Call `authService.login` with normalized input and request metadata (`ip`, `user-agent`).
3. Return `200` with the login response.

**Service flow**

1. Canonicalize email.
2. Load the user by lowercase email.
3. If no user: verify the password against the dummy hash, then fail with `INVALID_CREDENTIALS`.
4. Verify the real hash. If verification fails: fail with `INVALID_CREDENTIALS`.
5. If `is_active` is false: fail with `INVALID_CREDENTIALS`. This check happens after password verification so the timing and response are the same for unknown/wrong/inactive cases.
6. If `needsRehash`, compute the new hash before opening the transaction.
7. Open a `READ COMMITTED` interactive transaction:
   - Lock the user row (`SELECT ... FOR UPDATE`), re-read `password_hash`, and re-check `is_active`. If the hash differs from the one verified in step 4, fail with `INVALID_CREDENTIALS`; this closes the concurrent password-change race. Login locks only the user row; because it inserts a new session, it never waits on an existing session lock, so it does not invert the refresh lock order. `FOR UPDATE`, not `FOR SHARE`, is used because login may conditionally update `password_hash` for rehash; upgrading a share lock to an update can deadlock under concurrent logins for the same user.
   - If inactive, return an invalid-credentials outcome; no session is inserted.
   - Conditionally update `password_hash` if rehashing and the hash is unchanged.
   - Insert the session with `expires_at = now + 30 days`, `last_seen_at = now`, and device/IP/user-agent metadata.
   - Generate the raw refresh token and hash. Generate a new `token_family_id`.
   - Insert the initial refresh token with the session id, user id, hash, family id, `parent_token_id = null`, `replaced_by_token_id = null`, and `expires_at = session.expires_at`.
   - Return the session and raw token.
8. Sign the access JWT with `sub = user.id`, `sid = session.id`, TTL from config.
9. Return the approved login response. Never return a Prisma object or hash.

**Why the transaction:** session creation and initial refresh-token insertion must be atomic. A failure inserting the token rolls back the session.

**Responses**

| Condition | Status | Code |
|---|---:|---|
| Success | 200 | — |
| Invalid payload | 400 | `VALIDATION_ERROR` |
| Unknown email / wrong password / inactive user | 401 | `INVALID_CREDENTIALS` |

The three 401 cases use the same body. Do not add an `inactive` flag, a different message, or a different status.

#### 3.8.3 `POST /api/v1/auth/refresh`

**Controller flow**

1. Parse the body. A missing/empty/non-string `refreshToken` is an invalid refresh token, not a validation detail: call `authService.refresh` only when a string is present; otherwise return `INVALID_REFRESH_TOKEN`.
2. Call `authService.refresh` with the raw token and request metadata.
3. Map the service outcome:
   - `rotated` → `200 { accessToken, refreshToken }`.
   - `invalid` → `401 INVALID_REFRESH_TOKEN`.
   - `reuse` → `401 SESSION_COMPROMISED`.

**Transaction algorithm (ordered, `READ COMMITTED`)**

Lock order is fixed to avoid deadlocks: **session → user → refresh token → family/session token rows**. Every auth operation that locks more than one of these follows this order. The initial token lookup in step 2 is an unlocked discovery read only; it is not used for validation and no security decision is made until the session/user and token rows are locked in steps 3–4. This preserves the main specification’s requirement that refresh validation and mutation occur while the token and session are locked, while making the lock acquisition order deterministic. The main specification’s “lock the token row and its session row” is read as a requirement to lock both, not as a mandated acquisition order.

1. Hash the presented raw token.
2. Find the token row by `token_hash` without a lock to discover `session_id`. If absent → `invalid`.
3. Lock the session row (`SELECT ... FROM user_sessions WHERE id = $sessionId FOR UPDATE`) and then the owning user row (`SELECT ... FROM users WHERE id = $userId FOR UPDATE`). Use two separate statements, not one joined statement, so the **session → user** order is deterministic. If either row is absent → `invalid`.
4. Re-read and lock the token row by `token_hash`. If absent → `invalid`.
5. Validate the session:
   - `revoked_at IS NULL`
   - `expires_at > now()`
   - the token’s `user_id` equals the session’s `user_id` (guaranteed by the composite FK, checked defensively)
   - the user’s `is_active = true`
6. If the session is revoked or expired → `invalid` (OQ-16). If the session is expired, revoke state-active tokens with `EXPIRED` in the same transaction for hygiene before returning `invalid`.
7. If the user is inactive → `invalid` (OQ-20). Do not rotate.
8. If the token is expired (`expires_at <= now`) → if state-active, revoke it with `EXPIRED`; return `invalid`.
9. If the token is used, revoked, or replaced → reuse:
   - set `reuse_detected_at = now()` on the presented token;
   - revoke all session refresh tokens with `REUSE_DETECTED`;
   - revoke the session with `REUSE_DETECTED`;
   - return `reuse` (the transaction commits before the controller throws).
10. Run stale-active cleanup for the session: revoke state-active tokens with `expires_at <= now()`, excluding the current token.
11. Generate the replacement token id and raw token; hash the raw token.
12. Update the current token: `used_at = now()`, `replaced_by_token_id = replacementId`; do not set `revoked_at`/`revoked_reason`.
13. Insert the replacement token with the same session/family and `parent_token_id = current.id`.
14. Update the session `last_seen_at`, `updated_at`, `ip_last_seen`, and request user-agent. Do not change `expires_at`.
15. Return `rotated`; the transaction commits. Sign a new access token after commit (or before; signing has no DB dependency).

**Critical rule:** never throw an HTTP error inside the transaction after mutating security state. Reuse/expired/revoked outcomes return a discriminated result so the transaction commits; the controller throws the HTTP error afterwards. Otherwise PostgreSQL rolls back the revocation.

**Responses**

| Condition | Status | Code |
|---|---:|---|
| Success | 200 | — |
| Missing/unknown/expired/revoked token (non-reuse) | 401 | `INVALID_REFRESH_TOKEN` |
| Revoked/expired session (non-reuse) | 401 | `INVALID_REFRESH_TOKEN` |
| Inactive user | 401 | `INVALID_REFRESH_TOKEN` |
| Reuse | 401 | `SESSION_COMPROMISED` |

#### 3.8.4 `POST /api/v1/auth/logout`

**Controller flow:** `requireAuth` → `authService.logout({ userId, sessionId })` → `204` (provisional, OQ-14).

**Service flow**

1. Open a transaction.
2. Lock the session by `(id = sessionId, user_id = userId)`.
3. If missing or already revoked: no-op (idempotent). Do not reveal whether the session existed.
4. Set the session `revoked_at = now()`, `revoked_reason = LOGOUT` if not already revoked.
5. Revoke all state-active refresh tokens for that session with `LOGOUT`.
6. Commit.
7. Do not invalidate the access token. The client clears it locally.

**Responses**

| Condition | Status |
|---|---:|
| Success/idempotent no-op | 204 |
| Missing/invalid/expired access token | 401 `UNAUTHORIZED` |

The client clears local tokens regardless of the server response (except the approved retry policy, which is still OQ-14).

#### 3.8.5 Authenticated-user endpoint behavior

The read-only `GET /api/v1/auth/me` endpoint is implemented for cold-start identity hydration. It requires `requireAuth`, returns the existing allow-listed `UserDto`, and does not create or rotate a session/token or add profile editing.

Rules:

- Missing/invalid/expired access token → `401 UNAUTHORIZED`.
- The middleware does not check the session row or `is_active` (approved revocation window/OQ-20).
- The handler derives the user from `request.auth.userId`; clients cannot supply an owner ID.
- Domain authorization (task ownership, etc.) belongs to the domain feature.

### 3.9 Repository responsibilities

`auth.repository.ts` exposes focused functions. Names are illustrative; signatures must accept the transaction client where needed.

| Function | Behavior |
|---|---|
| `createUser` | Insert user; unique violation propagates. |
| `findUserByEmail` | Find with `lower(email) = $1` so the approved functional unique index is used; the canonical lowercase value is the parameter. |
| `lockAuthOperation` | Transaction-scoped advisory lock derived from the user UUID; acquired first by login, refresh, and Feature 05 Password Change. |
| `lockUserForUpdate` | `SELECT ... FOR UPDATE` inside login/password change; returns id/is_active/password_hash. |
| `lockUserSessions` | Locks all owner sessions in deterministic ID order for Feature 05 Password Change. |
| `updatePasswordHashIfUnchanged` | Conditional update for rehash-on-login and credential-change stale-hash protection. |
| `revokeOtherSessionsAndTokens` | In the same transaction, applies `PASSWORD_CHANGE` to every other unrevoked session and state-active refresh token; leaves the current session untouched. |
| `createSession` | Insert session and return it. |
| `lockSessionAndUser` | Two statements in fixed order: lock session, then user; returns session + `is_active`. |
| `touchSession` | Update `last_seen_at`, `updated_at`, `ip_last_seen`, `user_agent`. |
| `revokeSession` | Set session revocation fields if not already revoked. |
| `createRefreshToken` | Insert token row. |
| `findRefreshTokenByHash` | Unlocked lookup to discover the session. |
| `lockRefreshTokenByHash` | Locked re-read. |
| `markTokenRotated` | Conditional update of `used_at`/`replaced_by_token_id`; assert one row. |
| `revokeToken` | Set token `revoked_at`/reason. |
| `revokeSessionTokens` | Revoke token rows for a session with a reason. |
| `revokeExpiredStateActive` | Revoke expired state-active rows for a session, optionally excluding the current id. |

Raw SQL is limited to row locking and the stale-active cleanup. Everything else uses Prisma Client.

### 3.10 Transaction boundaries and race handling

| Operation | Isolation | Locks | Invariant |
|---|---|---|---|
| Register | Default | Unique index | No duplicate email; no second account. |
| Login | `READ COMMITTED` | User advisory lock → user `FOR UPDATE` | No session for an inactive user; session + initial token atomic; rehash update serialized. |
| Refresh | `READ COMMITTED` | User advisory lock → session → user → token | One success per token; no two state-active tokens; reuse revokes and commits. |
| Password Change (Feature 05) | `READ COMMITTED` | User advisory lock → all user sessions ordered by ID → user | Password hash and other-session/refresh-token revocation commit atomically; current session excluded. |
| Logout | `READ COMMITTED` | Session | Idempotent; state-active tokens revoked once. |
| Reuse detection | Inside refresh transaction | Session + user + token | Revocations commit even though the HTTP response is 401. |
| Stale cleanup | Inside refresh transaction | Session | Expired state-active rows never block issuance. |

Concurrency expectations:

- Two refreshes with the same token serialize on the session lock. The first rotates; the second re-reads the token as used and follows reuse detection. One succeeds, one returns `SESSION_COMPROMISED`.
- The partial unique index is the final guard against two state-active tokens. If it rejects an insert, the transaction rolls back and the old token remains unconsumed.
- A competing request that finds the session already revoked returns `INVALID_REFRESH_TOKEN` (session check before token reuse).
- The server does not add a grace window for a lost refresh response. Strict reuse detection is the approved behavior; a lost response can force re-authentication (`OQ-18`).

For multi-row auth operations, keep the established **session → user** row-lock order after acquiring the outer per-user transaction advisory lock. Password Change (Feature 05) locks all user sessions in deterministic ID order and then the user row; login, refresh, and password change share the advisory lock so session creation/rotation cannot race the password-change revocation scan. Logout remains session-row-only. The rationale and ordering are recorded in [ADR-005](../../adr/ADR-005-auth-user-operation-lock.md).

**Abuse controls present vs. deferred.** Present by design: uniform login errors plus dummy hash verification, Argon2id cost parameters, 256-bit opaque refresh tokens, HMAC hashing at rest, single-use rotation, strict reuse revocation, a short access-token TTL, server-side validation, and no token logging. The source also has **provisional** in-process fixed-window limiter instances keyed by `request.ip` for public register/login/refresh/password-reset routes and authenticated logout/password-change routes. Each route has an independent budget of 10 requests per 60 seconds and returns `429 TOO_MANY_REQUESTS` with `Retry-After`; the limiter does not lock accounts. This does not resolve `OQ-21`: the threshold is unapproved, the suggested per-identifier component is absent, no shared store is used, Express `trust proxy` is not configured in application source, and trusted-proxy/multi-process deployment behavior has not been validated. CAPTCHA, WAF, and IP reputation are not implemented. Do not describe the feature as production-hardened until `OQ-21` and related production controls are decided and verified.

### 3.11 Cookies and CSRF

- **No cookies are used for authentication.** No `Set-Cookie`, no cookie parser, no session cookie, no `credentials: "include"`.
- Refresh token transport is JSON body only; access token transport is the `Authorization` header.
- Because authentication does not rely on ambient browser credentials, CSRF is not applicable to these endpoints. Do not add CSRF tokens or `SameSite` configuration for this design.
- If a future feature introduces cookie transport, it must be a separate approved change and must add `HttpOnly`, `Secure`, an explicit `SameSite` policy, a narrow `Path`, and CSRF protection. This design does not pre-empt that decision.
- The app configures explicit-origin CORS using `CORS_ALLOWED_ORIGINS`; development defaults allow `http://localhost:8081` and `http://127.0.0.1:8081`, while production requires an explicit allowlist. Native mobile requests without an `Origin` header are unaffected. Expo Web is a development preview; deployment origins must be configured explicitly, and wildcard origins are rejected.

### 3.12 Security boundaries

- Server-side validation and authorization are authoritative. The client never declares its own user id.
- Access-token verification is stateless and does not consult `is_active` or session revocation.
- Refresh is the only path that consults session/user state.
- Login uses one generic failure body for unknown email, wrong password, and inactive user, plus dummy hash verification for unknown email.
- Raw refresh tokens and passwords never appear in logs, errors, URLs, analytics, or database rows.
- The response mapper is allow-list based; it never spreads a Prisma user/session object.
- `userAgent`/IP metadata are best-effort and must not be trusted for authorization.
- Error details are structured and scrubbed; 500 responses never expose internals.
- A provisional per-process, per-route IP limiter exists for public register/login/refresh. Account lockout, per-identifier controls, shared state, and verified reverse-proxy address handling do not. Keep `OQ-21` open; this implementation does not approve its threshold or production policy.

### 3.13 Logging

Log only security-relevant, non-secret events:

- `refresh_reuse_detected` with ids and timestamp.
- `refresh_rejected` with reason category (`missing`, `expired`, `revoked_session`, `inactive_user`) and ids where available. Never the raw token.
- `login_failed` with reason category only (`unknown_email`, `wrong_password`, `inactive_user`); do not log the email at info level.
- `auth_internal_error` with a request id if one is added later; never the request body.

---

## 4. Frontend design

### 4.1 Module and file structure

```text
taskflow-frontend/
├── src/
│   ├── app/
│   │   ├── _layout.tsx                       # providers + root stack
│   │   ├── index.tsx                         # auth gate / redirect
│   │   ├── (auth)/
│   │   │   ├── _layout.tsx                   # unauthenticated-only stack
│   │   │   ├── login.tsx
│   │   │   └── register.tsx
│   │   └── (app)/
│   │       ├── _layout.tsx                   # authenticated-only stack
│   │       └── home.tsx                      # authenticated shell + logout (path /home)
│   ├── features/
│   │   └── auth/
│   │       ├── api/auth-api.ts
│   │       ├── components/AuthScreen.tsx
│   │       ├── components/FormField.tsx
│   │       ├── components/FormError.tsx
│   │       ├── screens/LoginScreen.tsx
│   │       ├── screens/RegisterScreen.tsx
│   │       ├── state/AuthProvider.tsx
│   │       ├── state/auth-reducer.ts
│   │       ├── storage/preferences.ts
│   │       ├── storage/token-storage.ts
│   │       ├── types.ts
│   │       └── validation.ts
│   ├── i18n/
│   │   ├── I18nProvider.tsx
│   │   ├── index.ts
│   │   ├── messages/en.ts
│   │   └── messages/fa.ts
│   └── lib/
│       ├── api-client.ts                     # auth-aware JSON client
│       └── api-error.ts                      # ApiError with code/details
├── __tests__/
│   ├── auth/
│   │   ├── login-screen.test.tsx
│   │   ├── register-screen.test.tsx
│   │   ├── auth-provider.test.tsx
│   │   ├── refresh-coordination.test.tsx
│   │   ├── logout.test.tsx
│   │   └── navigation-guard.test.tsx
│   ├── i18n.test.tsx
│   ├── token-storage.test.ts
│   └── api-client.test.ts
└── jest.setup.ts                             # SecureStore/router mocks
```

### 4.2 Screens and navigation

| Route | Purpose | Guard |
|---|---|---|
| `/(auth)/login` | Email/password sign-in, link to registration, language switch. | Redirect to `/(app)/home` when authenticated. |
| `/(auth)/register` | Email/password/display name only; timezone is server-managed and omitted from the form/request. | Redirect to `/(app)/home` when authenticated. |
| `/(app)/home` | Minimal authenticated shell: title, current-state indicator, logout button. No task UI. | Redirect to `/(auth)/login` when unauthenticated. |
| `/` | Restoring splash, then redirect based on auth state. | None. |

- `src/app/_layout.tsx` wraps: `SafeAreaProvider` → `I18nProvider` → `AuthProvider` → `StatusBar` → `Stack`.
- `src/app/index.tsx` renders a loading indicator while `status === "restoring"`, otherwise `<Redirect>`.
- Group layouts enforce the inverse guard so deep links cannot render the wrong stack.
- Use Expo Router typed routes and `router.replace`/`Redirect`; do not keep an unauthenticated screen mounted after login.

### 4.3 Auth state machine

```ts
type AuthState =
  | { status: "restoring" }
  | { status: "unauthenticated" }
  | {
      status: "authenticated";
      accessToken: string;
      user: UserDto | null;
      session: SessionDto | null;
    };
```

- `user`/`session` are available after interactive login. The refresh response does not include them; after cold-start refresh, the client calls the authenticated read-only `GET /auth/me` endpoint to restore `user`, while `session` remains `null`. A transient profile-fetch failure keeps the session authenticated but leaves profile data unavailable until a later retry.
- `accessToken` lives only in this state/memory. It is never written to SecureStore, AsyncStorage, a file, or logs.
- `status` transitions:
  - start → `restoring`
  - stored refresh token + successful refresh → `authenticated`
  - no stored token or refresh failure → `unauthenticated`
  - login success → `authenticated`
  - logout or refresh 401 → `unauthenticated`

### 4.4 API client

Replace the minimal client behavior in `src/lib/api-client.ts` with a typed JSON client that preserves the existing base-URL helper. Define the error class in `src/lib/api-error.ts` and re-export it from `api-client.ts` so the existing `import { ApiError } from "../src/lib/api-client"` test path keeps working:

```ts
class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
}

async function apiRequest<T>(
  path: string,
  init?: RequestInit & { accessToken?: string },
): Promise<T>;
```

Behavior:

- Join `EXPO_PUBLIC_API_BASE_URL` and path, trimming slashes.
- Set `Accept: application/json`; set `Content-Type` only when a body exists.
- Add `Authorization: Bearer <accessToken>` only when supplied.
- Parse non-2xx JSON into `ApiError` using `error.code`, `error.message`, and optional `error.details`.
- If the body is not the expected envelope, use a generic `UNKNOWN_ERROR` code and the HTTP status.
- Return `undefined` for `204`.
- Never log headers, bodies, tokens, or passwords.

`features/auth/api/auth-api.ts` is a thin typed wrapper:

```ts
register(input: RegisterInput): Promise<{ user: UserDto }>;
login(input: LoginInput): Promise<LoginResponse>;
refresh(refreshToken: string): Promise<RefreshResponse>;
logout(accessToken: string): Promise<void>;
```

It contains no token storage or navigation logic.

### 4.5 SecureStore and token lifecycle

`token-storage.ts`:

```ts
const REFRESH_TOKEN_KEY = "taskflow.auth.refreshToken";
```

- Read/write/delete through `expo-secure-store`.
- Use `SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY` where supported so the token is not migrated to another device.
- Never use AsyncStorage, localStorage, sessionStorage, plain files, Redux persistence, or logs for the refresh token.
- On web (`Platform.OS === "web"`), SecureStore is unavailable. Use an in-memory fallback only; do not substitute localStorage. Web sessions do not survive reload.
- Wrap storage failures: login does not mark the user authenticated until the refresh token is written. If the write fails, attempt a best-effort logout and surface a generic error.
- On refresh success, write the new refresh token before updating in-memory auth state. If the write fails, clear local state and require login; do not keep a token that cannot be restored.

`preferences.ts` stores only the locale in SecureStore under `taskflow.locale` (non-secret). It never stores auth tokens.

### 4.6 Refresh coordination for concurrent requests

`AuthProvider` owns a ref-held `refreshPromise` and an `authEpoch` counter (use `useRef`, not a module-level singleton, so tests and provider remounts are isolated).

```text
requestWithAuth(path):
  if no access token -> refreshOnce()
  response = apiRequest(path, { accessToken })
  if response is 401 UNAUTHORIZED:
      newToken = await refreshOnce()
      return apiRequest(path, { accessToken: newToken })  // one retry only
  return response

refreshOnce():
  if refreshPromise exists -> return it
  refreshPromise = doRefresh().finally(() => refreshPromise = null)
  return refreshPromise

doRefresh():
  raw = await tokenStorage.getRefreshToken()
  if !raw -> set unauthenticated; throw
  result = await authApi.refresh(raw)
  await tokenStorage.setRefreshToken(result.refreshToken)
  set accessToken = result.accessToken
  return result.accessToken
```

Rules:

- Only one refresh HTTP request may be in flight for the app.
- All concurrent callers await the same promise.
- On `INVALID_REFRESH_TOKEN` or `SESSION_COMPROMISED` (and any other 401 from refresh), clear SecureStore and memory, set `unauthenticated`, and reject.
- Do not auto-refresh login/register/refresh calls.
- Do not auto-refresh logout; a 401 there means the access token is already unusable, so clear locally.
- Retry the original request at most once. If it fails with 401 again, clear auth and route to login.
- Increment `authEpoch` on logout. A refresh result from an older epoch is discarded so an in-flight refresh cannot resurrect a logged-out session.
- If the app receives a 401 from a non-auth endpoint for a domain reason, only the access-token 401 (`UNAUTHORIZED`) triggers refresh. A 401 without the expected error envelope is treated as a generic error, not an access-token signal, to avoid refresh loops against proxies.

### 4.7 Logout behavior

1. Capture the current access token.
2. Call `POST /api/v1/auth/logout` with the bearer token if an access token exists.
3. Ignore the server result for local state; clear in `finally`.
4. Delete the SecureStore refresh token, clear the in-memory access token/user/session, increment the epoch, set `unauthenticated`.
5. Navigate to `/(auth)/login`.
6. If logout was called during a refresh, the epoch guard prevents the refresh from restoring state.

The server response is provisional `204` (`OQ-14`), but the client does not depend on a body.

### 4.8 Loading, error, and unauthenticated states

| State | UI |
|---|---|
| Restoring | Full-screen loading indicator; no auth form flash. |
| Submitting | Disable submit; show inline progress; prevent duplicate login/register taps. |
| Field validation | Local messages for required fields, email shape, and password length. Server remains authoritative. |
| Server validation | Map `VALIDATION_ERROR` details to fields when paths are present; otherwise show a form-level message. |
| Invalid credentials | One generic “email or password is incorrect” message. Never reveal whether the account exists or is inactive. |
| Duplicate registration | “An account with this email already exists.” |
| Network/unknown | Generic retryable message; do not show raw server text. |
| Session expired | Clear auth state and route to login with a generic “please sign in again” message. |
| Server 500 | Generic error; no internals. |

All user-facing strings come from the i18n dictionaries. Components do not hardcode English/Persian text.

**Error-code mapping (server code → client behavior)**

The client branches on the stable `error.code`, not on server `message` text. Server messages remain English diagnostics and are never shown directly.

| Server code | HTTP | Client behavior | i18n key |
|---|---:|---|---|
| `VALIDATION_ERROR` | 400 | Map `details.issues[].path` to fields when possible; otherwise show a form-level error. | `auth.error.validation` |
| `EMAIL_TAKEN` | 409 | Registration form error on the email field. | `auth.error.emailTaken` |
| `INVALID_CREDENTIALS` | 401 | One generic form error; no account-state disclosure. | `auth.error.invalidCredentials` |
| `INVALID_REFRESH_TOKEN` | 401 | Clear SecureStore/memory; route to login with a session-expired notice. | `auth.error.sessionExpired` |
| `SESSION_COMPROMISED` | 401 | Same clearing path as expired session; generic message. | `auth.error.sessionExpired` |
| `UNAUTHORIZED` | 401 | Trigger one refresh attempt; if it fails, clear and route to login. | `auth.error.sessionExpired` |
| `INTERNAL_SERVER_ERROR` | 500 | Generic retryable error; never show internals. | `auth.error.generic` |
| Network/non-envelope response | — | Generic retryable error; preserve current auth state unless a 401 was received. | `auth.error.network` |

Localization ownership: the server owns stable codes and English diagnostic messages; the client owns all user-facing Persian/English copy, direction, and formatting. The server never receives or returns a locale.

### 4.9 Persian RTL and English support

- Default locale is `fa` regardless of device locale. English is always available through a visible language switch.
- `I18nProvider` holds `locale`, `t`, `setLocale`, and `isRtl`.
- Initial locale: persisted `taskflow.locale` if present; otherwise `fa`.
- Persist locale changes to SecureStore under `taskflow.locale`; persistence failure falls back to in-memory locale.
- Apply direction per screen/container with React Native’s `direction: "rtl" | "ltr"` layout style and `textAlign`/`writingDirection` on text and inputs. Do not force a native reload just to switch language.
- Auth screens mirror field order and error alignment correctly in RTL.
- No server locale, no `Accept-Language` dependency, and no locale in API responses.
- Dates are not displayed in this slice; Jalali display rules are irrelevant to auth screens.

### 4.10 Form validation

`features/auth/validation.ts` contains pure functions:

| Field | Client rule | Server remains authoritative |
|---|---|---|
| Email | Trim; required; basic single-`@`/domain-dot check; ≤254. | Yes. |
| Password | Required; 12–128 code points; no trimming. | Yes. |
| Display name | Required; trim; non-empty. | Yes. |
| Timezone | No registration control or request field; registration sends only email, password, and display name. | Yes; server applies `Asia/Tehran` and rejects a supplied timezone as an unknown field. |

Do not duplicate the server’s full validation logic in UI components. Submit the canonical values and render server errors by code/path.

### 4.11 Contract types

Declare the approved DTOs locally in `features/auth/types.ts`:

```ts
UserDto, SessionDto, LoginResponse, RefreshResponse, RegisterResponse
```

They must match `docs/specification.md` §2.2.2 exactly:

- `UserDto`: `id`, `email`, `displayName`, `timezone`, `isActive`, `createdAt`, `updatedAt`.
- `SessionDto`: `id`, `createdAt`, `lastSeenAt`, `expiresAt`, `device`.
- `device`: `deviceId`, `label`, `platform`, `appVersion`, all nullable.
- `LoginResponse`: `accessToken`, `refreshToken`, `session`, `user`.
- `RefreshResponse`: `accessToken`, `refreshToken`.
- `RegisterResponse`: `{ user }` only.

No locale field, password hash, token hash, or revoked field on a new session.

### 4.12 Web behavior

- Expo web is a preview. Authentication may be exercised in development, but the refresh token is memory-only because SecureStore is unavailable and `localStorage` is forbidden.
- A page reload on web requires login again. This is acceptable for the preview and must be documented in the frontend README when implemented.
- Native iOS/Android are the supported authentication targets.

---

## 5. TDD implementation plan

Each slice is a vertical capability: backend behavior and the corresponding frontend behavior are both completed before the next slice starts. Every slice follows **Red → Green → Refactor → Validation**.

### 5.0 Test harness prerequisites (inside Slice 1, not a separate product slice)

- **Current-config correction (accepted audit finding):** `taskflow-backend/vitest.config.mts` currently hardcodes `DATABASE_URL` to the development `taskflow` database. Slice 1 must replace that with a test-only configuration that reads `TEST_DATABASE_URL`; never run destructive integration tests against `taskflow`.
- Backend test database: `TEST_DATABASE_URL` points to a dedicated database (for example `taskflow_test`). `tests/setup/global-setup.ts` applies migrations with `prisma migrate deploy` before the suite.
- Test bootstrap mapping: a Vitest `setupFiles` module runs before any application module and, after validating the `_test` suffix, sets `process.env.DATABASE_URL = process.env.TEST_DATABASE_URL`. The application’s existing `src/config/env.ts` continues to read only `DATABASE_URL`; do not add a second runtime database variable. `global-setup.ts` must pass the same override explicitly to the Prisma CLI command.
- `tests/helpers/test-db.ts` must fail closed: parse the resolved URL and refuse to truncate unless the database name ends with `_test`. A missing or malformed `TEST_DATABASE_URL` must stop the integration suite with an actionable message, not silently fall back to development.
- Unit-only tests must not require a database. Add explicit scripts (`test:unit`, `test:integration`, and `test` as the combined gate) so fast unit loops do not need PostgreSQL; the combined gate still runs both.
- `tests/helpers/test-db.ts` truncates `refresh_tokens`, `user_sessions`, and `users` in dependency order before each DB test, and provides `createUser`, `loginUser`, `refresh`, and `setUserActive` helpers.
- Backend integration tests run serially when they share the database; concurrency tests deliberately use `Promise.allSettled`.
- Frontend Jest setup mocks `expo-secure-store` and `expo-router` primitives with controllable fakes. `api-client` tests mock `fetch`.
- No test mocks the Argon2 algorithm itself; tests use a low-cost real Argon2 configuration.

### Slice 1 — Registration end to end

**Goal:** A user can create an account and sees a success state; no session is created.

**Backend behavior**

- Add `User` model and the `users_email_lower_uidx` migration.
- Extend env config with auth secrets (used by later slices but validated now).
- Extend `HttpError`/error handler for details and validation errors.
- Implement `POST /api/v1/auth/register` with Zod validation, Argon2id hashing, lowercase email identity, default timezone, and `409 EMAIL_TAKEN`.
- Return `201 { user }` with the exact user DTO.

**Frontend behavior**

- Add i18n provider with `fa` default and `en` switch.
- Replace the minimal API client with envelope-aware `ApiError`/`apiRequest`.
- Add `RegisterScreen`, form validation, submit/loading/error states, and navigation link to login.
- Add the `(auth)` route group and a temporary success path to login (no auto-login).

**Tests to write first (Red)**

- Backend unit: email normalization/validation; password length in code points; no trimming.
- Backend API: valid registration applies the server `Asia/Tehran` default; user-supplied timezone is rejected as an unknown field; empty display name; case-insensitive duplicate; response has no `accessToken`/`refreshToken`/`session`; no session/token row; password stored as an Argon2id hash; error envelope.
- Frontend: register form renders in Persian by default; English switch; required/format errors; successful submit calls the API and navigates; `EMAIL_TAKEN` and `VALIDATION_ERROR` render by code; no token storage is touched.

**Green:** implement the minimum schema/repository/service/controller/route and the register screen.

**Refactor:** extract mappers, validation helpers, and shared form components; remove duplicated copy into i18n dictionaries.

**Acceptance criteria:** `AC-REG-01` … `AC-REG-07`, `AC-ERR-01`, `AC-ERR-06` (registration half), `AC-SEC-02`, `AC-SEC-08`.

**Depends on:** none.

**Validation:** backend `npm run lint`, `npm run typecheck`, `npm test`; frontend `npm run lint`, `npm run typecheck`, `npm test`.

### Slice 2 — Login and session creation

**Goal:** An active user can sign in and reach the authenticated shell; an invalid/inactive user cannot.

**Backend behavior**

- Add `UserSession`/`RefreshToken` models, enums, composite FK, indexes, and raw partial unique index.
- Add session/refresh-token repositories and password verification/rehash.
- Implement `POST /api/v1/auth/login` with dummy hash verification, generic `INVALID_CREDENTIALS`, rehash-on-login, atomic session + initial token creation, access JWT, and the exact login response.
- Add device metadata persistence with provisional validation caps.

**Frontend behavior**

- Add `AuthProvider`/reducer, `token-storage` (SecureStore), and `auth-api`.
- Add `LoginScreen`; on success write the refresh token, keep the access token in memory, store `user`/`session`, and navigate to `/(app)/home`.
- Add the authenticated shell and inverse route guards.
- Show a generic invalid-credentials message for all login failures.

**Tests to write first (Red)**

- Backend unit: password verify/rehash; JWT claims/TTL/signature rejection; refresh token generation/HMAC.
- Backend API: valid login (top-level keys, `sid` matches session, session expiry ≈30 days, token hash only); wrong password; unknown email with dummy verify; inactive user with identical body; multiple logins create distinct sessions; device metadata; no hashes/secrets/locale in response; rehash-on-login.
- Frontend: login form validation; successful login stores only the refresh token in SecureStore and keeps access token in memory; `INVALID_CREDENTIALS` generic message; navigation guard sends authenticated users to `/(app)/home` and unauthenticated users to login.

**Green:** implement session/token creation and the login screen/provider.

**Refactor:** extract `toUserDto`/`toSessionDto`; centralize auth error messages; keep provider actions pure where possible.

**Acceptance criteria:** `AC-LOG-01` … `AC-LOG-07`, `AC-TOK-03`, `AC-TOK-04`, `AC-SESS-01`, `AC-SESS-02`, `AC-ERR-02`, `AC-ERR-06` (login half), `AC-SEC-02`, `AC-SEC-03`, `AC-SEC-04`, `AC-SEC-08`.

**Depends on:** Slice 1 (User model, error envelope, API client, i18n).

**Validation:** same backend/frontend gates plus a real-DB login integration test.

### Slice 3 — Refresh rotation, reuse detection, and app restart

**Goal:** A stored refresh token restores the session; rotation is atomic; replay is detected.

**Backend behavior**

- Implement `POST /api/v1/auth/refresh` with the ordered lock algorithm, stale-active cleanup, rotation, reuse revocation, and commit-before-throw behavior.
- Handle expired tokens (`EXPIRED`), revoked/expired sessions (`INVALID_REFRESH_TOKEN`), reuse (`SESSION_COMPROMISED`), and inactive users (`INVALID_REFRESH_TOKEN`).
- Add structured audit logging for reuse; no raw tokens.

**Frontend behavior**

- Implement cold-start restore: read SecureStore, call refresh, set authenticated or unauthenticated.
- Implement single-flight refresh and one-retry-on-`UNAUTHORIZED`.
- On any refresh 401 (including `INVALID_REFRESH_TOKEN`/`SESSION_COMPROMISED`), clear SecureStore/memory and route to login.
- Show the restoring state without flashing the login screen.

**Tests to write first (Red)**

- Backend DB/API: valid rotation; old token unusable; replacement same session/family and `parent_token_id`; session expiry unchanged; expired token marked `EXPIRED`; unknown/revoked/expired-session cases; reuse revokes session/family and returns `SESSION_COMPROMISED`; post-logout token returns `INVALID_REFRESH_TOKEN`; no two active tokens; insertion failure rolls back the old token; inactive user returns `INVALID_REFRESH_TOKEN`.
- Backend concurrency: two parallel refreshes with one token → one success, one `SESSION_COMPROMISED`, no two active rows; a third attempt sees the revoked session and returns `INVALID_REFRESH_TOKEN`.
- Frontend: cold start with a stored token restores; no stored token shows login; concurrent authenticated requests trigger one refresh; both retry once; refresh 401 clears storage and state; old-epoch refresh result is discarded after logout.

**Green:** implement rotation and the single-flight provider logic.

**Refactor:** extract the refresh state machine/helper from the provider; keep the API module free of storage concerns.

**Acceptance criteria:** `AC-REF-01` … `AC-REF-10` (except inactive-user code, covered in Slice 5), `AC-TOK-05`, `AC-TOK-06`, `AC-SESS-03`, `AC-SESS-07`, `AC-ERR-03`, `AC-ERR-05`, `AC-SEC-03`, `AC-SEC-07` (logging form), `AC-SEC-09`.

**OQ-11 caveat:** `AC-REF-02` and `AC-SEC-07` require an audit event. Until OQ-11 is decided, the structured reuse log is a temporary placeholder; Slice 3 cannot be marked fully complete against those two criteria. Do not silently change the audit mechanism.

**Depends on:** Slice 2 (session/refresh models, login, SecureStore, auth state).

**Validation:** backend test suite with a real database; frontend single-flight tests; manual restart check.

### Slice 4 — Logout and authenticated shell

**Goal:** A signed-in user can log out; local state clears even when the server call fails.

**Backend behavior**

- Add `requireAuth` and request auth typing.
- Implement `POST /api/v1/auth/logout` with session/token revocation and idempotent `204`.
- Add test-only protected route coverage for the middleware.

**Frontend behavior**

- Add logout action/button in the authenticated shell.
- Call the API best-effort with the access token; always clear SecureStore and memory; increment epoch; route to login.
- Add session-expired messaging and unauthenticated guard coverage.

**Tests to write first (Red)**

- Backend API: logout revokes current session/tokens with `LOGOUT`; other sessions unaffected; old refresh token returns `INVALID_REFRESH_TOKEN`; access token still works until `exp`; missing/invalid access token → `UNAUTHORIZED`; idempotent repeat logout.
- Backend middleware: valid token attaches `sub`/`sid`; missing/malformed/expired/bad-signature token → `UNAUTHORIZED`; no DB lookup.
- Frontend: logout calls the API when a token exists; clears local state on success, failure, and timeout; routes to login; a 401 logout does not trigger refresh.

**Green:** implement logout and guards.

**Refactor:** centralize "clear local auth" in one function; ensure no component contains auth business logic.

**Acceptance criteria:** `AC-OUT-01` … `AC-OUT-05` (response/idempotency note for OQ-14), `AC-TOK-02`, `AC-SESS-05`/`AC-SESS-06` as future-effect documentation only, `AC-ERR-02`, `AC-ERR-04`.

**Depends on:** Slice 3 (refresh state and authenticated routing).

**Validation:** backend/frontend gates; manual logout and access-token-window check.

### Slice 5 — Inactive-user lifecycle (OQ-20)

**Goal:** Deactivation has the approved behavior on both sides.

**Backend behavior**

- Ensure login rejects inactive users with the identical `INVALID_CREDENTIALS` body.
- Ensure refresh checks `is_active` under lock and returns `INVALID_REFRESH_TOKEN` without rotation.
- Ensure `requireAuth` does **not** consult `is_active`; an unexpired access token remains valid.
- Add a test helper that flips `is_active` directly (no admin endpoint).

**Frontend behavior**

- Treat inactive-user refresh exactly like other refresh 401s: clear tokens and require re-authentication.
- Do not add account-state messaging.
- Confirm the access-token window: an already-authenticated screen remains usable until a request returns `UNAUTHORIZED`/refresh fails.

**Tests to write first (Red)**

- Backend: inactive login body is byte-equivalent to unknown-email/wrong-password; no session created; inactive refresh → `401 INVALID_REFRESH_TOKEN`, no new pair, no rotation; access token issued before deactivation still passes `requireAuth`; after refresh failure the client clears.
- Frontend: inactive refresh 401 clears SecureStore/memory and routes to login; no “inactive” message; no auto-refresh loop.

**Green:** add the active-state check at the refresh boundary and the corresponding client handling.

**Refactor:** keep the active-state check in one repository/service location; do not duplicate it in middleware.

**Acceptance criteria:** `AC-LOG-03`, `AC-REF-06`, `AC-TOK-07`, `AC-ERR-05`, `AC-SEC-12` behavior.

**Depends on:** Slices 2–4.

**Validation:** backend/frontend gates; manual deactivate → access still works → refresh fails → re-login impossible.

### Slice 6 — Localization, UX hardening, and full security validation

**Goal:** The complete auth flow is usable in Persian RTL and English, and the security suite covers adversarial cases.

**Backend behavior**

- No new product behavior. Add regression tests for secret leakage, error-envelope stability, unknown/malformed inputs, and transaction invariants.
- Add explicit tests for post-logout vs reuse ordering and for expired state-active cleanup.
- Confirm logs contain no raw tokens/passwords.

**Frontend behavior**

- Finish RTL/English across all auth screens and states.
- Add loading/error/empty/unauthenticated polish and accessibility labels.
- Add tests for language persistence, RTL direction, duplicate submit prevention, and network errors.
- Verify no AsyncStorage/localStorage usage for tokens.

**Tests to write first (Red)**

- Backend: all error responses match the envelope; validation details contain no input values; 500 is generic; logs are scrubbed; reuse vs revoked-session ordering; expired cleanup; duplicate-email race.
- Frontend: default `fa`, switch to `en`, RTL/LTR layout, persisted locale, form accessibility, duplicate-submit guard, network error, session-expired path.
- Cross-cutting: a documented manual E2E script for register → login → restart → refresh → logout; reuse replay; deactivation.

**Green:** implement the polish and any missing assertions.

**Refactor:** remove dead helpers, ensure files stay focused, and verify the documented contract types.

**Acceptance criteria:** all §15 criteria not blocked by another feature; `AC-SEC-01` … `AC-SEC-09`; §16 quality gates.

**Depends on:** Slices 1–5.

**Validation:** full backend/frontend lint, typecheck, tests, and build; plus the manual E2E checklist.

### 5.7 Slice order summary

| Order | Slice | Backend | Frontend | Depends on |
|---:|---|---|---|---|
| 1 | Registration | User model, register endpoint, error envelope | i18n, API client, register screen | — |
| 2 | Login/session | Session/refresh models, login, JWT | auth state, SecureStore, login screen, guard | 1 |
| 3 | Refresh | rotation, reuse, audit log | cold restore, single-flight, 401 handling | 2 |
| 4 | Logout | middleware, logout | logout, authenticated shell | 3 |
| 5 | Inactive user | OQ-20 enforcement | refresh 401 handling | 2–4 |
| 6 | Hardening | security/regression tests | RTL/English/UX/security tests | 1–5 |

Do not start Slice *n+1* until Slice *n* passes its backend and frontend gates. Do not build the entire backend first.

---

## 6. Security and testing

### 6.1 Test layers

| Layer | Tool | Scope |
|---|---|---|
| Backend unit | Vitest | Pure validation, email, password, JWT, refresh-token hash/generation, mappers. |
| Backend DB integration | Vitest + real PostgreSQL | Constraints, cascades, partial index, rotation, reuse, concurrency, transactions. |
| Backend API | Vitest + Supertest | Endpoint contracts, status/codes, error envelope, auth middleware, secret leakage. |
| Frontend unit/component | Jest + `@testing-library/react-native` | Forms, validation, i18n, token storage, provider reducer, guards. |
| Frontend integration | Jest + mocked API/SecureStore | Login/register/restore/refresh/logout flows, single-flight, error states. |
| Manual/E2E | Expo app + local API/DB | Real device/emulator lifecycle and RTL. |

Do not rely on backend unit mocks for rotation/reuse correctness. Those tests use a real PostgreSQL database and real transactions.

Automated device E2E is not part of this feature (assumption A-07). The E2E gate is the manual checklist in §7.4; a future CI E2E harness requires a separate approved change. Do not describe the manual checklist as an automated E2E suite.

### 6.2 Backend unit tests

- Email: trim, exactly one `@`, empty local/domain, missing domain dot, spaces/control chars, 254 boundary, lowercase identity, and rejection of non-ASCII/IDN addresses (not supported in MVP).
- Password: 11/12/128/129 code points, emoji/multi-byte characters, no trimming, hash/verify, `needsRehash`, dummy-hash verification path.
- Access token: exact claims, `sub`/`sid`, TTL bound, expired token rejection, wrong secret, `none`/algorithm confusion rejection, malformed token.
- Refresh token: 256-bit raw generation, uniqueness across calls, HMAC stability, different secret produces a different hash, raw token not embedded in the hash.
- Mappers: exact allow-listed fields; no `passwordHash`, token hash, locale, or revoked fields on a new session; dates are ISO strings.

### 6.3 Database integration tests

- `users_email_lower_uidx` rejects `User@Example.com` when `user@example.com` exists, including a direct SQL insert.
- Composite FK rejects a refresh token whose `(session_id, user_id)` does not match a session.
- `ON DELETE CASCADE` from user → sessions → refresh tokens.
- `refresh_tokens_token_hash_key` rejects duplicate hashes.
- Partial unique index allows exactly one state-active token per session and allows a new insert after the current token is marked used/replaced.
- Expired-but-state-active rows are revoked as `EXPIRED` before a replacement is inserted.
- No two refresh tokens are state-active after any rotation/reuse scenario.
- Session `expires_at` is unchanged by rotation.
- Transaction rollback on replacement-insert failure leaves the old token unused/unreplaced.

### 6.4 API tests

- Registration success/failure matrix; exact `user` shape; no session/token rows.
- Login success/failure matrix; identical `INVALID_CREDENTIALS` bodies; session/refresh atomics; device metadata; rehash.
- Refresh success/failure matrix; exact `{ accessToken, refreshToken }`; reuse vs revoked-session ordering; expired marking; inactive user.
- Logout success/idempotency; current-only revocation; access-token window.
- `requireAuth` for missing/malformed/expired/invalid-signature tokens; valid token attaches ids.
- Every error uses the envelope and `application/json`; 500 is generic.
- Responses/logs never expose password hashes, token hashes, raw refresh tokens outside the issuing body, JWTs, secrets, or locale.

### 6.5 Frontend component/integration tests

- Register and login render in Persian by default; English switch changes strings and direction.
- Field validation and server `VALIDATION_ERROR` path mapping.
- Successful registration navigates to login; no tokens stored.
- Successful login writes only the refresh token to SecureStore and keeps the access token in memory.
- Invalid/inactive login shows the same generic message.
- Cold start with/without a stored refresh token.
- Single-flight refresh under concurrent requests; one API refresh call; one retry per request.
- Refresh 401 clears SecureStore and memory and routes to login.
- Logout clears local state on success, failure, and timeout; no refresh on logout 401.
- No AsyncStorage/localStorage usage for tokens; no token/password in console output.
- Guard prevents unauthenticated app routes and authenticated auth routes.
- RTL layout and English LTR layout on both auth screens.

### 6.6 Authentication lifecycle tests

1. Register → login → authenticated shell → logout.
2. Register → login → app restart → refresh → authenticated shell.
3. Login on device A and device B → independent sessions; logout A does not revoke B.
4. Logout → old refresh token fails with `INVALID_REFRESH_TOKEN`; unexpired access token still works.
5. Reuse an old refresh token → `SESSION_COMPROMISED`; session/family revoked; client cleared.
6. Deactivate user → unexpired access token still works; refresh returns `INVALID_REFRESH_TOKEN`; login fails with `INVALID_CREDENTIALS`.
7. Expired session → refresh fails; no new pair.
8. Missing/unknown refresh token → `INVALID_REFRESH_TOKEN`.
9. Concurrent refresh with one token → one success, one reuse; no two active tokens.
10. No raw secrets in logs, responses, storage keys, or error messages.

### 6.7 Refresh reuse and concurrency test detail

- Use a real database and two concurrent `POST /auth/refresh` calls with the same raw token.
- Assert exactly one `200` and one `401 SESSION_COMPROMISED` (or a documented equivalent only if the first request has already revoked the session; never two successes).
- Assert one state-active row remains for the session after the successful rotation, and zero after reuse revocation.
- Assert the old token has `used_at`/`replaced_by_token_id` on success and `reuse_detected_at` on replay.
- Assert the session is revoked with `REUSE_DETECTED` after reuse.
- Assert a subsequent attempt with any token from that session returns `INVALID_REFRESH_TOKEN` (session check first).
- Assert the partial unique index rejects a manually inserted second active token.
- Assert a forced replacement-insert failure rolls back the old token transition.

### 6.8 Security-specific acceptance criteria

| ID | Criterion | Test |
|---|---|---|
| SEC-T-01 | Password is never stored or returned in plaintext. | DB inspection + response assertions. |
| SEC-T-02 | Refresh tokens are stored only as HMAC-SHA256 hashes. | DB inspection + token generation unit test. |
| SEC-T-03 | Raw refresh tokens/passwords/JWTs never appear in logs or errors. | Log capture + error-body tests. |
| SEC-T-04 | Login is indistinguishable for unknown email, wrong password, and inactive user. | Byte/body comparison + timing-path dummy verify test. |
| SEC-T-05 | Access-token validation never queries the DB or `is_active`. | Repository spy/DB query assertion + deactivation test. |
| SEC-T-06 | Refresh cannot renew for an inactive user. | Inactive refresh API test. |
| SEC-T-07 | Reuse revokes the session/family and commits before the 401. | DB state after reuse + transaction test. |
| SEC-T-08 | Access tokens remain valid until `exp` after logout/reuse/deactivation. | Protected-route test with a valid unexpired token. |
| SEC-T-09 | Cross-user token/session use is rejected by the composite ownership constraint. | Direct SQL + API test. |
| SEC-T-10 | The client never persists access tokens and never stores refresh tokens in AsyncStorage/localStorage. | Storage tests + static import assertion. |
| SEC-T-11 | Error envelopes never include secrets or internals. | Envelope matrix test. |
| SEC-T-12 | No confirmation/oracle reveals whether an email exists. | Registration duplicate is the only intentional disclosure, per OQ-02. |

### 6.9 Test data and isolation

- Use a dedicated `taskflow_test` database; never run destructive tests against development data.
- The current `taskflow-backend/vitest.config.mts` points at the development `taskflow` database. This is a known, accepted audit finding and must be corrected before the first DB test lands.
- A test-database guard must fail closed when `TEST_DATABASE_URL` is missing or its database name does not end in `_test`. Integration tests must not run against `taskflow`, `postgres`, or any database that is not explicitly test-scoped.
- Apply migrations with `prisma migrate deploy` in global setup.
- Truncate in dependency order: `refresh_tokens`, `user_sessions`, `users`.
- Use deterministic emails and fixed test secrets; never use real credentials.
- Run DB-sharing test files serially; run pure unit tests in parallel.
- Do not weaken or skip tests to make a slice pass.

---

## 7. Implementation readiness

### 7.1 Exact implementation order

1. Establish a reviewable baseline. The repository currently has **zero commits** and all project files are untracked. With owner approval, create a baseline commit (or an equivalent reviewed snapshot) before implementation so diffs, review, and rollback are possible. Do not create that commit during this design phase. Then verify backend/frontend lint/typecheck/tests/build pass and record the baseline.
2. Add backend auth dependencies, env validation, and extend the error envelope; write unit tests for config/validation/errors.
3. Add the Prisma `User` model and migration with `users_email_lower_uidx`; write registration unit/API tests.
4. Implement registration backend; run backend gates.
5. Add frontend i18n skeleton, auth-aware API client, register screen/route; write frontend tests; run frontend gates. **Slice 1 complete.**
6. Add `UserSession`/`RefreshToken` models, enums, composite FK, indexes, and the partial unique index; write DB constraint tests.
7. Implement login backend (password verify/rehash, dummy hash, transaction, JWT, session/token creation); run backend gates.
8. Add SecureStore token storage, auth provider/reducer, login screen, authenticated shell, route guards; write frontend tests; run frontend gates. **Slice 2 complete.**
9. Implement refresh backend with locks, cleanup, rotation, reuse, audit logging; write DB/API/concurrency tests; run backend gates.
10. Implement frontend cold restore, single-flight refresh, retry-on-401, and refresh-failure clearing; write frontend tests; run frontend gates. **Slice 3 complete.**
11. Implement `requireAuth` and logout backend; write middleware/logout tests; run backend gates.
12. Implement frontend logout and authenticated-shell integration; write tests; run frontend gates. **Slice 4 complete.**
13. Add inactive-user backend/client coverage and tests; run both gates. **Slice 5 complete.**
14. Finish RTL/English, UX states, accessibility, security regression tests, and full E2E checklist; run all gates. **Slice 6 complete.**
15. Update feature documentation only if implementation reveals a documented contract conflict; do not silently change contracts. Request independent review for the security-sensitive slices.

### 7.2 Files expected to be created or modified

**Backend**

| Action | File |
|---|---|
| Modify | `taskflow-backend/package.json` (add `argon2`, `jsonwebtoken`; dev `@types/jsonwebtoken`; add `test:unit`/`test:integration` scripts) |
| Modify | `taskflow-backend/.env.example` (activate required auth secrets/TTL placeholders) |
| Modify | `taskflow-backend/README.md` (auth setup, test DB, commands) |
| Modify | `taskflow-backend/prisma/schema.prisma` |
| Create | `taskflow-backend/prisma/migrations/<timestamp>_auth_core/migration.sql` |
| Modify | `taskflow-backend/src/config/env.ts` |
| Modify | `taskflow-backend/src/app.ts` |
| Modify | `taskflow-backend/src/shared/http-error.ts` |
| Create | `taskflow-backend/src/shared/time.ts` (only if needed) |
| Modify | `taskflow-backend/src/middleware/error-handler.ts` |
| Create | `taskflow-backend/src/middleware/require-auth.ts` |
| Create | `taskflow-backend/src/types/express.d.ts` |
| Create | `taskflow-backend/src/modules/auth/auth.routes.ts` |
| Create | `taskflow-backend/src/modules/auth/auth.controller.ts` |
| Create | `taskflow-backend/src/modules/auth/auth.service.ts` |
| Create | `taskflow-backend/src/modules/auth/auth.repository.ts` |
| Create | `taskflow-backend/src/modules/auth/auth.schemas.ts` |
| Create | `taskflow-backend/src/modules/auth/auth.mappers.ts` |
| Create | `taskflow-backend/src/modules/auth/auth.constants.ts` |
| Create | `taskflow-backend/src/modules/auth/auth.audit.ts` |
| Create | `taskflow-backend/src/modules/auth/password.ts` |
| Create | `taskflow-backend/src/modules/auth/access-token.ts` |
| Create | `taskflow-backend/src/modules/auth/refresh-token.ts` |
| Create | `taskflow-backend/scripts/generate-dummy-hash.ts` (one-off constant generator) |
| Modify | `taskflow-backend/tests/env.test.ts` |
| Modify | `taskflow-backend/vitest.config.mts` (test DB env/setup) |
| Create | `taskflow-backend/tests/setup/test-env.ts` (validate `TEST_DATABASE_URL`; map it to `DATABASE_URL` before app imports) |
| Create | `taskflow-backend/tests/setup/global-setup.ts` |
| Create | `taskflow-backend/tests/helpers/test-db.ts` |
| Create | `taskflow-backend/tests/helpers/auth-fixtures.ts` |
| Create | `taskflow-backend/tests/unit/email.test.ts` |
| Create | `taskflow-backend/tests/unit/password.test.ts` |
| Create | `taskflow-backend/tests/unit/access-token.test.ts` |
| Create | `taskflow-backend/tests/unit/refresh-token.test.ts` |
| Create | `taskflow-backend/tests/auth/register.test.ts` |
| Create | `taskflow-backend/tests/auth/login.test.ts` |
| Create | `taskflow-backend/tests/auth/refresh.test.ts` |
| Create | `taskflow-backend/tests/auth/logout.test.ts` |
| Create | `taskflow-backend/tests/auth/require-auth.test.ts` |
| Create | `taskflow-backend/tests/auth/inactive-user.test.ts` |
| Create | `taskflow-backend/tests/auth/concurrency.test.ts` |

**Frontend**

| Action | File |
|---|---|
| Modify | `taskflow-frontend/package.json` (add `expo-secure-store` via `npx expo install`) |
| Modify | `taskflow-frontend/jest.config.js` (setup file) |
| Create | `taskflow-frontend/jest.setup.ts` |
| Modify | `taskflow-frontend/README.md` (auth/web caveat) |
| Modify | `taskflow-frontend/src/lib/api-client.ts` |
| Create | `taskflow-frontend/src/lib/api-error.ts` |
| Create | `taskflow-frontend/src/i18n/index.ts` |
| Create | `taskflow-frontend/src/i18n/I18nProvider.tsx` |
| Create | `taskflow-frontend/src/i18n/messages/fa.ts` |
| Create | `taskflow-frontend/src/i18n/messages/en.ts` |
| Create | `taskflow-frontend/src/features/auth/types.ts` |
| Create | `taskflow-frontend/src/features/auth/validation.ts` |
| Create | `taskflow-frontend/src/features/auth/api/auth-api.ts` |
| Create | `taskflow-frontend/src/features/auth/storage/token-storage.ts` |
| Create | `taskflow-frontend/src/features/auth/storage/preferences.ts` |
| Create | `taskflow-frontend/src/features/auth/state/AuthProvider.tsx` |
| Create | `taskflow-frontend/src/features/auth/state/auth-reducer.ts` |
| Create | `taskflow-frontend/src/features/auth/components/AuthScreen.tsx` |
| Create | `taskflow-frontend/src/features/auth/components/FormField.tsx` |
| Create | `taskflow-frontend/src/features/auth/components/FormError.tsx` |
| Create | `taskflow-frontend/src/features/auth/screens/LoginScreen.tsx` |
| Create | `taskflow-frontend/src/features/auth/screens/RegisterScreen.tsx` |
| Modify | `taskflow-frontend/src/app/_layout.tsx` |
| Modify | `taskflow-frontend/src/app/index.tsx` |
| Create | `taskflow-frontend/src/app/(auth)/_layout.tsx` |
| Create | `taskflow-frontend/src/app/(auth)/login.tsx` |
| Create | `taskflow-frontend/src/app/(auth)/register.tsx` |
| Create | `taskflow-frontend/src/app/(app)/_layout.tsx` |
| Create | `taskflow-frontend/src/app/(app)/home.tsx` |
| Modify/Create | `taskflow-frontend/__tests__/api-client.test.ts` |
| Create | `taskflow-frontend/__tests__/token-storage.test.ts` |
| Create | `taskflow-frontend/__tests__/i18n.test.tsx` |
| Create | `taskflow-frontend/__tests__/auth/register-screen.test.tsx` |
| Create | `taskflow-frontend/__tests__/auth/login-screen.test.tsx` |
| Create | `taskflow-frontend/__tests__/auth/auth-provider.test.tsx` |
| Create | `taskflow-frontend/__tests__/auth/refresh-coordination.test.tsx` |
| Create | `taskflow-frontend/__tests__/auth/logout.test.tsx` |
| Create | `taskflow-frontend/__tests__/auth/navigation-guard.test.tsx` |

The existing `taskflow-frontend/__tests__/home-screen.test.tsx` must be updated or replaced because `/` becomes an auth gate rather than the static skeleton screen.

**Generated artifacts.** `taskflow-backend/src/generated/prisma/` already exists and is gitignored by `taskflow-backend/.gitignore`. It reflects the current empty schema. It is not product code: do not hand-edit it; regenerate it after schema changes with `prisma generate`. Likewise, `taskflow-frontend/dist/` is gitignored build output.

### 7.3 Environment variables

**Backend**

| Variable | Required | Example / default | Purpose |
|---|---|---|---|
| `NODE_ENV` | No | `development` | Existing runtime mode. |
| `PORT` | No | `3000` | Existing HTTP port. |
| `DATABASE_URL` | Yes | `postgresql://.../taskflow` | Existing database connection. |
| `AUTH_ACCESS_TOKEN_SECRET` | Yes | 32+ random characters | HS256 signing secret; never commit. |
| `AUTH_REFRESH_TOKEN_SECRET` | Yes | 32+ random characters, different from the JWT secret | Refresh-token HMAC secret. |
| `AUTH_ACCESS_TOKEN_TTL` | No | `15m` | Access-token lifetime; must be ≤15 minutes. |
| `TEST_DATABASE_URL` | Tests | `postgresql://.../taskflow_test` | Dedicated integration-test database. |

**Frontend**

| Variable | Required | Example | Purpose |
|---|---|---|---|
| `EXPO_PUBLIC_API_BASE_URL` | No | `https://api.example.com` | Optional public API origin. If unset, web uses same-origin API paths (Metro proxies in development; production hosting supplies a reverse proxy) and native Expo Go derives the backend host from Metro. Loopback URLs are ignored on web. This is public configuration; no secrets. |

SecureStore keys (not environment variables):

- `taskflow.auth.refreshToken`
- `taskflow.locale`

### 7.4 Commands for validation

**Backend**

```bash
cd taskflow-backend

# One-time local/test database setup
docker compose up -d postgres
docker compose exec postgres createdb -U taskflow taskflow_test || true

# Install planned dependencies (implementation phase only)
npm install argon2 jsonwebtoken
npm install --save-dev @types/jsonwebtoken

# Schema and migrations
npm run prisma:validate
npm run prisma:generate
npx prisma migrate dev --name auth_core

# Test database migration (Prisma CLI reads DATABASE_URL; TEST_DATABASE_URL is mapped
# to DATABASE_URL by the Vitest setup file for the application under test)
export TEST_DATABASE_URL="postgresql://taskflow:taskflow_dev_password@localhost:5433/taskflow_test?schema=public"
DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate deploy

# Quality gates
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration   # requires TEST_DATABASE_URL; must target a _test database
npm test                   # combined unit + integration gate
npm run build

# Runtime smoke check
npm run db:check
npm run dev
```

**Frontend**

```bash
cd taskflow-frontend

# Install the Expo-compatible SecureStore version (implementation phase only)
npx expo install expo-secure-store

# Quality gates
npm run lint
npm run typecheck
npm test
npm run build
```

**Manual E2E**

1. Start PostgreSQL, migrate, and run the backend.
2. Start Expo on iOS/Android.
3. Register → login → force-close/reopen → confirm refresh restore.
4. Logout → confirm SecureStore is cleared and login is required.
5. Replay an old refresh token (test helper) → confirm `SESSION_COMPROMISED` and local clearing.
6. Deactivate the user (test helper) → confirm the unexpired access token still works, refresh returns `INVALID_REFRESH_TOKEN`, and login returns `INVALID_CREDENTIALS`.
7. Switch `fa`/`en` and confirm RTL/LTR and persisted locale.

### 7.5 Out-of-scope items (do not implement in this feature)

- Password change endpoints/UI (Feature 05) and password recovery endpoints/UI (Feature 06).
- Session list, single-session revoke, revoke-all, and their UI (Feature 06).
- Admin/deactivation endpoint; tests use direct DB updates only.
- Profile editing, avatar, or user-settings endpoints. The read-only `/auth/me` current-user endpoint exists for authenticated identity hydration.
- Tasks/categories/dashboard.
- Product-approved rate-limit policy, account lockout, distributed/shared-store limits, CAPTCHA, WAF, and IP reputation. The provisional in-process IP limiter is documented in §1.6; it does not resolve `OQ-21`.
- Audit table, retention policy, SIEM integration.
- Email verification and breached-password screening. Password-reset email delivery is owned by Feature 06, outside core Authentication.
- MFA, social login, passkeys, biometrics.
- Cookie transport, CSRF tokens, browser localStorage/sessionStorage auth.
- Production CORS, TLS, deployment, observability platform.
- Key rotation and asymmetric JWT signing.
- Monorepo tooling or a shared runtime package.

### 7.6 Unresolved technical questions and implementation blockers

| Item | Status | Design treatment | Impact |
|---|---|---|---|
| `OQ-07` display-name max/characters | Open | Only trim + non-empty; no max. | Blocks strict display-name validation and UI max-length messaging. |
| `OQ-08` exact access TTL | Open, bounded ≤15m | Default `15m` via config; validates the bound. | Not blocking; a different value within 15m is a config change. |
| `OQ-11` audit mechanism | Open | Structured log port; no audit table. Temporary only. | Blocks reuse-detection completion (`FR-AUTH-036`, `SEC-AUTH-08`, `AC-REF-02`, `AC-SEC-07`) and production/compliance. |
| `OQ-14` logout status/idempotency | Open | Provisional `204`, idempotent; client clears regardless. | Blocks freezing the logout response contract and retry policy. |
| `OQ-15` device metadata limits | Open | Type/platform validation plus provisional length caps. | Blocks strict device-metadata validation; caps need approval. |
| `OQ-18` lost-refresh-response grace | Open | Strict reuse detection; no grace/idempotency key. | A lost response can force re-authentication; accepted for now. |
| `OQ-19` `ROTATED` reason | Open | Do not set `ROTATED`; rotation uses `used_at`/`replaced_by_token_id`. | Enum value remains unused. |
| `OQ-21` rate limiting/lockout | Open | Provisional in-process per-route IP window (10 requests/60 seconds) on public register/login/refresh/password-reset routes and authenticated logout/password-change routes; responds with `429` and `Retry-After`; no account lockout or per-identifier limit. | Threshold and policy are unapproved; shared state, proxy configuration, and deployment behavior are unverified. Resolve before production hardening. |
| `OQ-22` unknown fields/content type | Open | Current auth schemas reject unknown fields with `400 VALIDATION_ERROR`; body-bearing API requests require `application/json` or return `400`. Registration timezone rejection is separately approved; broader policy remains provisional. | Confirm the broader auth request-shape/content-type policy before treating current behavior as a frozen product decision. |
| `OQ-23` session-expiry marking | Open | Derive expiry from `expires_at`; do not mutate the session row. | Confirm before adding expiry cleanup/session marking. |
| Deactivation → reactivation | Not specified | No session-row revocation on deactivation; refresh is blocked only while `is_active = false`. | If a future reactivation flow should invalidate old sessions permanently, it needs an approved revocation reason/flow. |
| Expo web SecureStore | Platform limitation | In-memory refresh token only; no localStorage. | Web reload requires login; web is not a supported auth target. |
| CORS for Expo web | Configured in source | Explicit-origin middleware uses development defaults `http://localhost:8081` and `http://127.0.0.1:8081`; production requires `CORS_ALLOWED_ORIGINS`, and wildcard origins are rejected. | Preview/deployment origins must be configured explicitly; production reachability remains unverified. |

**Blocking summary**

- **Core authentication runtime slices:** may start; no product-decision blocker remains for registration/login/rotation/logout behavior.
- **Strict validation/UX completion:** `OQ-07`, `OQ-15`, `OQ-22`.
- **Reuse-detection completion:** `OQ-11` (audit mechanism). Structured logs are a temporary placeholder, not completion.
- **Logout completion:** `OQ-14` response/retry policy.
- **Session-expiry completion:** `OQ-23`.
- **Production hardening:** `OQ-21`, plus TLS/secret management and the OQ-11 implementation.
- **Future reactivation semantics:** confirm whether old sessions must be permanently invalidated.

Do not silently resolve any of these in code. If implementation requires a decision, stop and return it to the Product Owner.

### 7.7 Repository readiness findings accepted from the independent audit

| Finding | Evidence | Treatment in this design |
|---|---|---|
| No authentication implementation exists. | Only health routes are mounted in `taskflow-backend/src/app.ts`; no auth module; `prisma/schema.prisma` has no models. | Slices 1–6 define the implementation; this document does not claim progress. |
| No Git baseline. | `git ls-files` is empty; `git log` reports no commits; all files are untracked. | §7.1 step 1 requires an owner-approved baseline before implementation. |
| Test config targets the development database. | `taskflow-backend/vitest.config.mts` hardcodes `.../taskflow` as `DATABASE_URL`. | §5.0 and §6.9 require `TEST_DATABASE_URL`, a fail-closed `_test` guard, and separate unit/integration scripts. |
| Generated Prisma client is present but the schema is empty. | `taskflow-backend/src/generated/prisma/` exists and is gitignored; `prisma/schema.prisma` has no models. | §7.2 marks it generated/disposable; regenerate after schema changes. |
| Auth dependencies are absent. | `npm ls argon2 jsonwebtoken` and `npm ls expo-secure-store` return empty. | §7.4 lists the exact implementation-phase install commands. |
| Auth tests are absent. | Backend has two skeleton test files; frontend has three skeleton test files. | §5 and §6 define test-first work for every slice. |
| `AUTH_REFRESH_TOKEN_TTL` is an unused commented placeholder. | `taskflow-backend/.env.example` contains it; §3.2 does not use it. | §3.2 explicitly says refresh expiry follows the session; align the example file during implementation. |
| Feature-spec OQ table lacks explicit “Open” markers. | `specification.md` §17.3 uses blocking labels for unresolved rows. | The decision log remains authoritative; this design treats §7.6 as the blocker list. This is a documentation clarity issue, not a contract conflict. |
| Audit percentages are estimates. | The independent audit reports 0% and ~5%. | This design tracks capability status, not percentages; no completion claim is made. |
| Builds were not run during the read-only audit. | Backend `npm run build` and frontend `expo export` write output. | §7.4 requires both builds during implementation validation. |

---

## 8. Traceability to approved specifications

| Approved requirement / decision | Technical design coverage |
|---|---|
| Registration creates only a user; `201 { user }`; no auto-login (OQ-01) | §3.8.1, Slice 1 |
| Duplicate email → `409 EMAIL_TAKEN`, case-insensitive (OQ-02) | §2.3, §3.8.1, Slice 1 |
| Unknown email/wrong password → identical `401 INVALID_CREDENTIALS`; dummy hash (OQ-03) | §3.5, §3.8.2, Slice 2 |
| Inactive login → same `401 INVALID_CREDENTIALS` (OQ-04) | §3.8.2, Slice 2/5 |
| Password 12–128, Unicode, no trimming (OQ-05) | §3.4, §3.5, Slice 1 |
| Email trim/canonicalization/lowercase identity (OQ-06) | §2.3, §3.4, Slice 1 |
| 30-day absolute session; refresh expires with it; rotation does not extend (OQ-09) | §2.5, §3.8.2, §3.8.3 |
| Argon2id with encoded parameters; rehash on login (OQ-10) | §3.5, Slice 2 |
| Login response exact `user`/`session` fields (OQ-12) | §3.8.2, §4.11, Slice 2 |
| Error envelope (OQ-13) | §3.3, Slice 1 |
| Revoked/expired session refresh → `401 INVALID_REFRESH_TOKEN` (OQ-16) | §3.8.3, Slice 3 |
| Scope split for password/session features (OQ-17) | §1.2, §7.5 |
| Inactive access-token window and refresh behavior (OQ-20) | §2.5, §3.8.3, §3.12, Slice 5 |
| Access JWT claims/transport/TTL | §3.6, §4.4, §4.5 |
| Refresh token opaque/HMAC/JSON/SecureStore | §3.7, §4.5 |
| Rotation/reuse/locking/partial index | §2.3, §2.6, §3.8.3, §6.7 |
| Revoke-all excludes current session | Preserved as future dependency; no endpoint implemented |
| No locale server field | §3.4, §4.9, §4.11 |
| Error/no-secret security requirements | §3.3, §3.12, §3.13, §6.8 |
| No cookies; JSON transport only | §3.11 |
| Frontend auth state, token storage, and refresh coordination | §4.3–§4.7 |
| Localization responsibilities and error-code mapping | §4.8, §4.9 |
| Unit, integration, and E2E test strategy | §5, §6 |
| Implementation order, files, and validation commands | §5, §7 |

---

## 9. Change control

- This design must be updated when an approved specification changes or an OQ is resolved.
- Changes to endpoints, status codes, request/response fields, token claims, session lifetime, or validation rules require Product Owner approval and corresponding main-spec updates.
- Implementation must not add product behavior that is not in the approved specifications.
- The design does not create commits, application code, migrations, or dependencies by itself.

---

**End of Authentication Technical Design.**
