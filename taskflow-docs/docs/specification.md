# TaskFlow — Final Corrected Specification

## 0. Locked Decisions Preserved

- Date presentation follows the active locale: Jalali in Persian/RTL and Gregorian in English/LTR; API and database representation remains Gregorian date-only.
- Default application language is Persian (`fa`) regardless of device locale; English remains available.
- Registration accepts only `email`, `password`, and `displayName`; timezone is omitted from UI and request, and the backend rejects unexpected timezone input. New users retain the server default `Asia/Tehran`.
- Task due dates are DATE-only; “today” and “overdue” use the user’s IANA timezone. The current task UI uses a locale-specific picker (Persian/Jalali RTL and English/Gregorian LTR); selections remain Gregorian `YYYY-MM-DD` in API/storage. The input-choice status is tracked under Feature 03 `OQ-TASK-11`.
- Task reminders use persisted per-user preferences and an owner-scoped in-app inbox. Local scheduling is native-only, permission-aware, and synchronized after task mutations; this is cross-feature notification behavior rather than part of the core Task CRUD contract.
- Dedicated Trash screen where users can view and restore soft-deleted tasks.
- Revoke-all sessions revokes every session except the current session.
- MVP scope unchanged. No new architectural patterns or unnecessary complexity.

## 1. Corrected Database Schema

### 1.1 Enums

```sql
CREATE TYPE task_status AS ENUM ('TODO', 'IN_PROGRESS', 'DONE');
CREATE TYPE task_priority AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

CREATE TYPE session_revoked_reason AS ENUM (
  'LOGOUT', 'REVOKE', 'REVOKE_ALL', 'PASSWORD_CHANGE',
  'PASSWORD_RESET', 'REUSE_DETECTED', 'ADMIN', 'EXPIRED'
);

CREATE TYPE refresh_token_revoked_reason AS ENUM (
  'ROTATED', 'LOGOUT', 'REVOKE', 'REVOKE_ALL', 'PASSWORD_CHANGE',
  'PASSWORD_RESET', 'REUSE_DETECTED', 'ADMIN', 'EXPIRED'
);
```

### 1.2 users

| Column | Type | Null | Default | Notes |
|---|---|---:|---|---|
| id | uuid | No | `gen_random_uuid()` | PK |
| email | text | No | — | Canonicalized to lowercase by app; DB unique on `lower(email)` |
| password_hash | text | No | — | Argon2id; parameters encoded in the stored hash string; rehash on successful login when parameters change (decided OQ-10) |
| display_name | text | No | — | Trimmed, non-empty |
| timezone | text | No | `'Asia/Tehran'` | Server-managed IANA timezone; registration does not accept it and new users use this default. |
| is_active | boolean | No | `true` | When false, login and refresh are rejected; an already-issued access token remains valid until its `exp` (decided OQ-20). |
| created_at | timestamptz | No | `now()` | |
| updated_at | timestamptz | No | `now()` | |

Constraints/indexes:

- `PRIMARY KEY (id)`
- `UNIQUE INDEX users_email_lower_uidx ON users (lower(email))`

Locale correction (locked): no `users.locale` column. Language preference is local to the mobile app. App defaults to `fa` regardless of device locale; English remains available. Server does not store, infer, or return locale preference in MVP.

Email validation (decided OQ-06): trim surrounding whitespace; require exactly one `@`, a non-empty local part and domain, a dot in the domain, and no spaces or control characters; maximum 254 characters; acceptance is pragmatic ASCII, so Unicode/IDN addresses are not supported in MVP; canonicalize to lowercase for identity. Login uses the same canonicalization.

Password policy (decided OQ-05): 12–128 characters, Unicode allowed; no composition rules; no periodic rotation; password input is not trimmed or altered; breached-password screening is deferred.

### 1.3 user_sessions

| Column | Type | Null | Default | Notes |
|---|---|---:|---|---|
| id | uuid | No | `gen_random_uuid()` | PK; access token `sid` claim |
| user_id | uuid | No | — | FK `users(id) ON DELETE CASCADE` |
| created_at | timestamptz | No | `now()` | |
| updated_at | timestamptz | No | `now()` | |
| last_seen_at | timestamptz | No | `now()` | |
| expires_at | timestamptz | No | — | Absolute session expiry; 30 days from login (decided OQ-09) |
| revoked_at | timestamptz | Yes | — | |
| revoked_reason | session_revoked_reason | Yes | — | |
| device_id | text | Yes | — | Client-stable ID if provided |
| device_label | text | Yes | — | |
| platform | text | Yes | — | ios/android/unknown |
| app_version | text | Yes | — | |
| user_agent | text | Yes | — | |
| ip_first_seen | text | Yes | — | |
| ip_last_seen | text | Yes | — | |

Constraints/indexes:

- `PRIMARY KEY (id)`
- `UNIQUE (id, user_id)` — required for composite FK ownership enforcement from `refresh_tokens`
- `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- `INDEX (user_id, revoked_at, last_seen_at DESC)`
- `INDEX (user_id, expires_at)`

No circular FK: `user_sessions` has no `current_refresh_token_id`. Active refresh token is resolved by deterministic state query/index on `refresh_tokens`.

### 1.4 refresh_tokens

| Column | Type | Null | Default | Notes |
|---|---|---:|---|---|
| id | uuid | No | `gen_random_uuid()` | PK |
| session_id | uuid | No | — | Part of composite FK to `user_sessions` |
| user_id | uuid | No | — | Part of composite FK to `user_sessions`; denormalized for audit/query |
| token_hash | text | No | — | `HMAC-SHA256(server_secret, raw_token)`; raw token never stored |
| token_family_id | uuid | No | — | Rotation lineage/reuse detection scope |
| parent_token_id | uuid | Yes | — | Self FK |
| replaced_by_token_id | uuid | Yes | — | Self FK |
| created_at | timestamptz | No | `now()` | |
| expires_at | timestamptz | No | — | Expires at session expiry; rotation does not extend the absolute session (decided OQ-09) |
| used_at | timestamptz | Yes | — | Set on successful rotation |
| revoked_at | timestamptz | Yes | — | |
| revoked_reason | refresh_token_revoked_reason | Yes | — | |
| reuse_detected_at | timestamptz | Yes | — | |
| issued_ip | text | Yes | — | |
| issued_user_agent | text | Yes | — | |

Constraints/indexes:

- `PRIMARY KEY (id)`
- `FOREIGN KEY (session_id, user_id) REFERENCES user_sessions(id, user_id) ON DELETE CASCADE` — enforces same-user ownership; avoids multiple cascade paths
- `FOREIGN KEY (parent_token_id) REFERENCES refresh_tokens(id) ON DELETE SET NULL`
- `FOREIGN KEY (replaced_by_token_id) REFERENCES refresh_tokens(id) ON DELETE SET NULL`
- `UNIQUE (token_hash)`
- `INDEX (session_id, created_at DESC)`
- `INDEX (user_id, revoked_at)`
- `INDEX (token_family_id, created_at DESC)`

Deterministic active-token partial unique index (no `now()`):

```sql
CREATE UNIQUE INDEX refresh_tokens_one_active_per_session_uidx
ON refresh_tokens (session_id)
WHERE revoked_at IS NULL
  AND used_at IS NULL
  AND replaced_by_token_id IS NULL;
```

#### Active-index lifecycle and expiry handling

The partial index enforces at most one state-active token row per session. Expiry is intentionally not in the predicate to keep it deterministic.

A row may be state-active by predicate but time-expired (`expires_at <= now()`). Such rows must not permanently block issuance.

Any transaction that may insert a new state-active refresh token for a session must, under the session lock, run a stale-active cleanup before insert:

```sql
UPDATE refresh_tokens
SET revoked_at = now(), revoked_reason = 'EXPIRED'
WHERE session_id = :sid
  AND revoked_at IS NULL
  AND used_at IS NULL
  AND replaced_by_token_id IS NULL
  AND expires_at <= now();
```

This cleanup runs in the same DB transaction as the issuance/rotation. It is required for correctness; background cleanup jobs are optimization only.

Expired rows remain in history for audit/retention until policy cleanup.

#### Required transaction behavior

| Operation | Transaction / locking | Required behavior |
|---|---|---|
| Login | Single DB transaction, READ COMMITTED | Validate credentials and user active. Insert `user_sessions` row. Insert initial `refresh_tokens` row (new family, parent/replaced null). Commit. No stale-active cleanup needed for new session. On unique/index conflict, rollback and fail safely. |
| Refresh rotation | Single DB transaction, READ COMMITTED, row locks | Follow the ordered procedure below. |
| Logout / revoke / revoke-all / password change / password reset | Single DB transaction | Revoke target session(s) and all state-active refresh tokens for those sessions with appropriate reason. Current-session exclusion applies to revoke-all and password change; password reset revokes every session, including the current one. |

#### Refresh rotation — corrected transaction order

1. Resolve token by `token_hash`; lock the token row and its session row (`FOR UPDATE`).
2. Validate that the session is owned, not revoked, and not expired, and that the user is active.
3. If the token is missing, invalid, or expired: reject with `401 INVALID_REFRESH_TOKEN`. If it is expired and state-active, mark it revoked with reason `EXPIRED` in the same transaction.
4. If the token is already used, revoked, or replaced: treat it as reuse; mark reuse, revoke affected family/session refresh tokens as `REUSE_DETECTED`, revoke the session as `REUSE_DETECTED`, audit, commit, and return `401 SESSION_COMPROMISED`.
5. Run stale-active cleanup for the session, excluding the current token if it is still state-active; the current token will be transitioned in this transaction.
6. Generate the replacement token ID before inserting its database row.
7. Update the current token first:
   - Set `used_at = now()`.
   - Set `replaced_by_token_id = :new_token_id`.
   - Do not set `revoked_at` or `revoked_reason`; the used/replaced state is sufficient.
8. Insert the replacement token using the pre-generated ID, the same session and token family, and `parent_token_id = current_token.id`.
9. Update session `last_seen_at`, `ip_last_seen`, `updated_at`, and user-agent/app metadata as allowed.
10. Commit; return the new access + refresh pair.

The update of the current token and insertion of the replacement token MUST occur in the same DB transaction. If insertion fails, the transaction must roll back, including the update to the old token. This ordering ensures the old token leaves the partial unique index before the replacement token enters it.

#### Migration ordering / cascading

1. Create enums.
2. Create `users`.
3. Create `user_sessions` with FK to users and `UNIQUE (id, user_id)`.
4. Create `refresh_tokens` with composite FK to `user_sessions(id, user_id)` and self FKs.
5. Create indexes.

Cascade: `users -> user_sessions CASCADE`; `user_sessions -> refresh_tokens CASCADE` via composite FK. No multiple cascade paths to `refresh_tokens`.

### 1.5 categories

| Column | Type | Null | Default | Notes |
|---|---|---:|---|---|
| id | uuid | No | `gen_random_uuid()` | PK |
| user_id | uuid | No | — | FK `users(id) ON DELETE CASCADE` |
| name | text | No | — | User-visible trimmed name |
| name_key | text | No | — | DB trigger-maintained canonical key |
| color | text | Yes | — | Optional validated color |
| created_at | timestamptz | No | `now()` | |
| updated_at | timestamptz | No | `now()` | |

Constraints/indexes:

- `PRIMARY KEY (id)`
- `UNIQUE (id, user_id)` — composite FK target for `task_categories`
- `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- `UNIQUE (user_id, name_key)` — DB-level canonical uniqueness authority
- `INDEX (user_id, created_at DESC)`

### 1.6 tasks

| Column | Type | Null | Default | Notes |
|---|---|---:|---|---|
| id | uuid | No | `gen_random_uuid()` | PK |
| user_id | uuid | No | — | FK `users(id) ON DELETE CASCADE` |
| title | text | No | — | |
| description | text | Yes | — | |
| status | task_status | No | `'TODO'` | |
| priority | task_priority | No | `'MEDIUM'` | |
| completed_at | timestamptz | Yes | — | Server-managed |
| due_date | date | Yes | — | DATE-only, Gregorian calendar date |
| created_at | timestamptz | No | `now()` | |
| updated_at | timestamptz | No | `now()` | |
| deleted_at | timestamptz | Yes | — | Trash/soft delete |

Constraints/indexes:

- `PRIMARY KEY (id)`
- `UNIQUE (id, user_id)` — composite FK target for `task_categories`
- `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- `CHECK ((status = 'DONE' AND completed_at IS NOT NULL) OR (status <> 'DONE' AND completed_at IS NULL))`
- `INDEX (user_id, deleted_at, created_at DESC)`
- `INDEX (user_id, deleted_at, due_date ASC NULLS LAST)`
- `INDEX (user_id, deleted_at, status)`
- `INDEX (user_id, deleted_at, priority)`
- Search index on canonicalized search content (see §3).

### 1.7 task_categories (many-to-many)

| Column | Type | Null | Default | Notes |
|---|---|---:|---|---|
| task_id | uuid | No | — | |
| category_id | uuid | No | — | |
| user_id | uuid | No | — | Ownership scope |
| created_at | timestamptz | No | `now()` | |

Constraints/indexes:

- `PRIMARY KEY (task_id, category_id)`
- `FOREIGN KEY (task_id, user_id) REFERENCES tasks(id, user_id) ON DELETE CASCADE`
- `FOREIGN KEY (category_id, user_id) REFERENCES categories(id, user_id) ON DELETE CASCADE`
- `INDEX (category_id, task_id)`
- `INDEX (user_id, task_id)`

Rules: a task's normal DELETE is a soft delete to Trash and preserves every category assignment; restore preserves those assignments. Category DELETE is a separate, owner-scoped hard cascade: atomically permanently delete every task assigned to the category (active or trashed), then delete the category. If an affected task has other categories, delete the entire task and all its assignments. The category FK alone cascades join rows only; application transaction logic performs the required task deletion before deleting the category. Category counts include active and trashed tasks once per category.

## 2. Corrected API Contract Changes

### 2.1 Global Conventions

- Base: `/api/v1`. JSON over HTTPS.
- Auth: `Authorization: Bearer <accessToken>` unless endpoint is public.
- Access token: short-lived JWT (max 15m MVP), contains `sub`, `sid`, `iat`, `exp`.
- Refresh token: opaque random string; returned in JSON on login/refresh; client stores only in Expo SecureStore (never AsyncStorage). Server stores only HMAC-SHA256 hash.
- Session lifetime: absolute 30 days from login. Refresh tokens expire at session expiry; rotation does not extend the absolute session (decided OQ-09).
- User deactivation window: deactivating a user does not revoke or invalidate already-issued access tokens. They remain valid until their original `exp`; access-token validation does not consult user active state. An inactive user cannot refresh; refresh returns `401 INVALID_REFRESH_TOKEN` and no new pair is issued (decided OQ-20).
- Date-only: `dueDate` is `YYYY-MM-DD` or `null`; datetime rejected with `400 VALIDATION_ERROR`.
- Timestamps: ISO 8601.
- Enums: `TODO|IN_PROGRESS|DONE`, `LOW|MEDIUM|HIGH|URGENT`.
- Task categories: `categoryIds: string[]`.

### 2.2 Auth / Session Endpoints

| Method | Path | Auth | Request | Response / Behavior |
|---|---|---|---|---|
| POST | `/auth/register` | No | `{ email, password, displayName }` | Creates user only; `201 { user }`, no session/tokens (no auto-login). Unknown fields, including `timezone`, are rejected with `400 VALIDATION_ERROR`; new users default to `Asia/Tehran`. No locale field. Duplicate email (case-insensitive) → `409 EMAIL_TAKEN`. |
| POST | `/auth/login` | No | `{ email, password, device?: { deviceId?, label?, platform?, appVersion? } }` | Creates session + initial refresh token in one transaction. Returns `{ accessToken, refreshToken, session, user }` (§2.2.2). Invalid credentials or inactive user → `401 INVALID_CREDENTIALS` (identical response). Client stores `refreshToken` in SecureStore. |
| GET | `/auth/me` | Yes | none | Returns `{ user }` with the same `UserDto` shape as login/registration. Used after cold-start refresh to restore authenticated identity because refresh intentionally returns tokens only; does not create or rotate a session. Missing user → `401 UNAUTHORIZED`. |
| POST | `/auth/refresh` | No (refresh token in body) | `{ refreshToken }` | Rotates token in locked transaction. Returns `{ accessToken, refreshToken }`. Revoked/expired session (non-reuse) or inactive user → `401 INVALID_REFRESH_TOKEN` (decided OQ-16, OQ-20). On success, client atomically replaces SecureStore refresh token. On 401, client clears local tokens and requires re-auth. |
| POST | `/auth/logout` | Yes | none | Revokes current session refresh tokens (`LOGOUT`). Client clears SecureStore refresh token and in-memory access token. Access token remains valid until TTL. |
| POST | `/auth/password/change` | Yes | `{ currentPassword, newPassword }` | `204` empty body. Wrong current password → `400 INVALID_CURRENT_PASSWORD`; an identical current/new password → `400 VALIDATION_ERROR` with no mutation. Atomically updates the password and revokes all other unrevoked sessions and their state-active refresh tokens with `PASSWORD_CHANGE`; current session remains. Other access tokens remain valid until TTL. Detailed slice: Feature 05 Password Change. |
| POST | `/auth/password/reset/request` | No | `{ email }` | Every syntactically valid email immediately receives the same `202 { "message": "If an account exists for that email address, a reset link will be sent." }`; email is delivered asynchronously only to active accounts. |
| POST | `/auth/password/reset/confirm` | No | `{ token, newPassword }` | Success: empty `204`. Invalid/expired/used/invalidated/unknown token: generic `400 INVALID_PASSWORD_RESET_TOKEN`. One transaction updates the password, consumes the token, invalidates other unused reset tokens, and revokes all sessions plus state-active refresh capability with `PASSWORD_RESET`. Existing access tokens remain valid until TTL. |
| GET | `/sessions` | Yes | Query: `status=active` (default), `status=revoked`, or `status=all`; also `limit` and `cursor` per §2.3. | Returns the paginated session list defined in §2.3. |
| DELETE | `/sessions/:sessionId` | Yes | none | `204` for an owned session. Missing/foreign → `404 NOT_FOUND`; invalid UUID → `400 VALIDATION_ERROR`. An explicit delete marks an unrevoked target `REVOKE` (including a time-expired target) and revokes its state-active refresh tokens; an already-revoked target is idempotent and retains its original session reason. If current session, use logout semantics (`LOGOUT`) and clear local tokens. Existing access tokens remain valid until `exp`. |
| POST | `/sessions/revoke-all` | Yes | none | Revokes all active, non-current sessions and their state-active refresh tokens with `REVOKE_ALL`. Returns `{ revokedCount }`, counting session rows transitioned. Current session remains valid; expired/revoked sessions are excluded. |

Password change/reset and session listing/revocation endpoints above are separate feature slices from core Authentication (decided OQ-17). Password change is specified in [`features/05-password-change/specification.md`](features/05-password-change/specification.md). Password reset/recovery and session management are specified in [`features/06-account-security-management/specification.md`](features/06-account-security-management/specification.md). The Product Owner approved recovery delivery and token lifecycle on 2026-12-12, superseding the earlier Feature 06 deferral; the approved provider-neutral SMTP, token, API, and client-flow contracts are recorded there. Authentication-side revocation dependencies remain documented in the Authentication feature specification.

#### 2.2.1 Password-recovery lifecycle and configuration

- `POST /auth/password/reset/request` strictly accepts `{ email }`. Every syntactically valid address returns the same `202` status/body regardless of active, inactive, or unknown account. The lookup, issuance, and mail operation run asynchronously; only active accounts receive email. Invalid request schemas use `400 VALIDATION_ERROR`.
- Generate 32 CSPRNG bytes (256 bits) and encode base64url. Persist only the SHA-256 hex digest in `password_reset_tokens`; never persist/log/return the raw token. The one-time token expires after 30 minutes by default. `AUTH_PASSWORD_RESET_TOKEN_TTL` accepts integer seconds/minutes/hours from 60 seconds through 24 hours.
- Each new request invalidates all prior unused tokens in the same per-user auth-operation-locked transaction before inserting a replacement. A partial unique index enforces at most one unused, non-invalidated token.
- `POST /auth/password/reset/confirm` accepts `{ token, newPassword }`, enforces the existing 12–128 Unicode-code-point policy without trimming, returns empty `204` on success, and maps invalid/expired/used/invalidated/unknown tokens to `400 INVALID_PASSWORD_RESET_TOKEN`.
- Confirmation is single-transaction: acquire the existing user auth-operation lock; lock sessions deterministically; recheck user/token; consume token conditionally; update password hash; invalidate other unused reset tokens; revoke every unrevoked session and state-active refresh-token row with `PASSWORD_RESET`. A failure rolls the whole transaction back. Concurrent confirmation has at most one winner. Login/refresh share the same lock so no renewable capability survives a committed reset.
- Stateless access JWTs remain valid until their original `exp` (maximum 15 minutes); refresh is revoked immediately. The app clears local SecureStore/in-memory auth after success and returns to sign-in.
- `AUTH_PASSWORD_RESET_URL` defaults to `taskflow://password-reset-confirm`; the email link appends the one-time token as a `token` query parameter. `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, optional paired `SMTP_AUTH_USER`/`SMTP_AUTH_PASSWORD`, `SMTP_FROM_EMAIL`, and `SMTP_FROM_NAME` configure provider-neutral Nodemailer delivery. Production requires host and sender; templates include HTML and plain text. Tests inject a fake sender and require no SMTP server or credentials.

#### 2.2.2 Login response shape (decided OQ-12)

`POST /auth/login` returns exactly these fields:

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

Rules: the `session` object omits revoked fields because a new session is active; `device` fields are nullable when not supplied. No response may include `password_hash`, token hashes, raw secrets, or locale.

Registration returns `201 { user }` with the same `user` object shape and no `accessToken`, `refreshToken`, or `session` (decided OQ-01).

### 2.3 GET /sessions Contract

Query params:

| Param | Type | Required | Default | Behavior |
|---|---|---:|---|---|
| status | enum | No | `active` | `active`: `revoked_at IS NULL AND expires_at > now()`. `revoked`: `revoked_at IS NOT NULL`. `all`: all user sessions regardless of revoked/expiry state. |
| limit | int | No | `20` | Max page size; server caps (e.g. 50). |
| cursor | string | No | — | Opaque pagination cursor. |

Response:

```json
{
  "items": [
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
  ],
  "nextCursor": "string|null"
}
```

Rules: no token hashes/raw tokens. `isCurrent` is true when `session.id == accessToken.sid`. `status` is derived for display: revoked if `revoked_at`; else expired if `expires_at <= now()`; else active.

### 2.4 Task Endpoints

| Method | Path | Auth | Request / Behavior |
|---|---|---|---|
| GET | `/tasks` | Yes | Active tasks only (`deleted_at IS NULL`). Filters: status, priority, categoryId, dueDate, dueFrom, dueTo, today=true, overdue=true, q, sort, page, pageSize. |
| POST | `/tasks` | Yes | Body: `{ title, description?, status?, priority?, dueDate?, categoryIds? }`. Defaults: status=TODO, priority=MEDIUM, categoryIds=[]. |
| GET | `/tasks/:taskId` | Yes | Active task only; 404 if deleted/missing/not owned. |
| PATCH | `/tasks/:taskId` | Yes | Partial: title, description, status, priority, dueDate, categoryIds. `categoryIds` replaces assignments atomically. `completedAt` client-writable: no. |
| DELETE | `/tasks/:taskId` | Yes | Soft delete: sets `deleted_at=now()`; moves to Trash while preserving category assignments. Repeating DELETE for an owned task already in Trash is idempotent `204`; missing/foreign task is `404`. |
| GET | `/trash/tasks` | Yes | Lists `deleted_at IS NOT NULL`; default sort `deletedAt DESC`. Pagination supported. |
| POST | `/trash/tasks/:taskId/restore` | Yes | Sets `deleted_at=NULL`, updates `updated_at`; preserves assignments. 404 if not trashed/not owned. |

Task response:

```json
{
  "id": "uuid",
  "title": "string",
  "description": "string|null",
  "status": "TODO|IN_PROGRESS|DONE",
  "priority": "LOW|MEDIUM|HIGH|URGENT",
  "completedAt": "ISO-8601|null",
  "dueDate": "YYYY-MM-DD|null",
  "categoryIds": ["uuid"],
  "categories": [{ "id": "uuid", "name": "string", "color": "string|null" }],
  "createdAt": "ISO-8601",
  "updatedAt": "ISO-8601",
  "deletedAt": "ISO-8601|null"
}
```

### 2.5 Category Endpoints

| Method | Path | Auth | Request / Behavior |
|---|---|---|---|
| GET | `/categories` | Yes | List user categories; optional q and pagination; includes `taskCount` (active and trashed linked tasks, counted once per category). |
| POST | `/categories` | Yes | `{ name, color? }`. DB unique (`user_id`, `name_key`); response includes `taskCount` (initially 0). `409 CATEGORY_NAME_TAKEN`. |
| GET | `/categories/:categoryId` | Yes | Owner-scoped detail including distinct active+Trash `taskCount`. |
| PATCH | `/categories/:categoryId` | Yes | `{ name?, color? }`; DB uniqueness on rename; response includes distinct active+Trash `taskCount`. |
| GET | `/categories/:categoryId/tasks` | Yes | Read-only, category-scoped paginated preview of all assigned tasks, including Trash; returns useful task details and task categories. |
| DELETE | `/categories/:categoryId` | Yes | In one transaction, permanently deletes every task assigned to the owned category (including Trash and every affected task's other assignments), then the category; `204` with an empty body. Repeated, missing, or foreign valid IDs are no-op `204`; invalid UUID is `400 VALIDATION_ERROR`. |

### 2.6 Dashboard Endpoint

| Method | Path | Auth | Response |
|---|---|---|---|
| GET | `/dashboard/summary` | Yes | Uses stored user IANA timezone; returns counts and `todayTasks` per §5. |

### 2.7 Error Codes

| Code | HTTP | Meaning |
|---|---:|---|
| VALIDATION_ERROR | 400 | Schema/format/enum/date/timezone/UUID validation failure |
| UNAUTHORIZED | 401 | Missing/invalid/expired access token |
| INVALID_CREDENTIALS | 401 | Login credentials rejected; identical response for unknown email, wrong password, and inactive user (decided OQ-03, OQ-04) |
| INVALID_CURRENT_PASSWORD | 400 | Authenticated password-change request has an incorrect `currentPassword`; the bearer session remains valid (Feature 05 decision) |
| INVALID_REFRESH_TOKEN | 401 | Missing/unknown/expired/revoked refresh token; a revoked or expired session on a non-reuse refresh attempt (decided OQ-16); or an inactive user on refresh (decided OQ-20) |
| SESSION_COMPROMISED | 401 | Refresh reuse detected; session/family revoked |
| FORBIDDEN | 403 | Not allowed; ownership normally mapped to 404 |
| NOT_FOUND | 404 | Missing, not owned, or wrong state |
| CATEGORY_NAME_TAKEN | 409 | Category canonical name conflict |
| EMAIL_TAKEN | 409 | Registration email already exists (case-insensitive; decided OQ-02) |

Error envelope (decided OQ-13): every error response uses `{ "error": { "code": "CODE", "message": "Human-readable message", "details"?: ... } }` with `application/json`. `details` is optional and carries structured validation information. `code` is the stable machine-readable value; `message` must never contain secrets or internals.

## 3. Normalization Strategy (Category & Search)

### 3.1 Canonicalization Spec (shared)

Applied identically to category `name_key` generation and search indexing/query normalization:

- Handle null/empty as invalid for category name; empty search query returns validation/empty result per endpoint.
- Unicode normalize to NFKC.
- Map Arabic Yeh U+064A and Alef Maksura U+0649 to Persian Yeh U+06CC.
- Map Arabic Kaf U+0643 to Persian Kaf U+06A9.
- Map Persian-Indic digits U+06F0-U+06F9 to ASCII 0-9.
- Map Arabic-Indic digits U+0660-U+0669 to ASCII 0-9.
- Remove diacritics/tashkeel (U+064B-U+065F, U+0670), tatweel (U+0640), ZWNJ (U+200C), ZWJ (U+200D).
- Trim and collapse all whitespace runs to a single ASCII space.
- Apply Latin case folding via `lower()` (safe after NFKC for Latin; Persian/Arabic letters unaffected).

### 3.2 Technically Feasible PostgreSQL Implementation

Do not assume `lower()` alone is sufficient.

Implementation strategy:

- Create a custom DB function, e.g. `app_canonicalize_text(text) RETURNS text`, as an immutable SQL/plpgsql function.
- Use built-in Postgres capabilities:
  - `normalize(input, NFKC)` for Unicode normalization (Postgres 13+ built-in).
  - `replace()`/`translate()` or `regexp_replace()` for explicit character mappings (Yeh/Kaf/digits).
  - `regexp_replace()` with Unicode ranges/classes for diacritic/tatweel/ZWNJ/ZWJ removal.
  - `regexp_replace()` for whitespace collapse and `btrim()`.
  - `lower()` for Latin case folding.
- Category `name_key` is maintained by a BEFORE INSERT OR UPDATE OF `name` trigger calling `app_canonicalize_text(name)`.
- Search uses a maintained canonical column or generated `tsvector`/input derived from the same `app_canonicalize_text()` over relevant fields (e.g. title, description). Query input is canonicalized by the same function before matching.

Extensions / ICU / dependencies:

- No required external extension for the baseline strategy above (`unaccent` is not required; avoid dependency).
- Postgres 13+ required for `normalize()`. Target version must be pinned in compatibility matrix.
- ICU collation may be used for sorting/display where useful, but not as the sole uniqueness/search canonicalization mechanism.
- If implementation chooses `unaccent`, it becomes an explicit extension dependency and migration must include `CREATE EXTENSION IF NOT EXISTS unaccent`; this is not the preferred MVP path.

Validation / spike requirement (mandatory before M3 implementation):

- Verify target Postgres version/image supports `normalize(text, NFKC)` and required regex behavior.
- Create golden fixture tests covering: Latin case, Persian/Arabic Yeh/Kaf variants, Persian-Indic and Arabic-Indic digits, ZWNJ/ZWJ, tashkeel/diacritics, tatweel, whitespace, mixed strings.
- Run identical fixtures through app-side canonicalization and DB `app_canonicalize_text()` in CI; fail on any mismatch.
- Verify category unique index rejects canonical-equivalent duplicates at DB level even when app validation is bypassed.
- Verify search query/index canonicalization uses same function/output; add fixtures for search matching.

### 3.3 Search Normalization Consistency

- Search index content is canonicalized using `app_canonicalize_text()` (or equivalent app+DB parity-verified function).
- Search query is canonicalized before execution.
- PostgreSQL FTS stemming for Persian is limited; normalization-based matching is primary. Trigram/ILIKE over canonicalized fields may be used as implementation detail if verified, but behavior must follow the same normalization spec.
- No search path may bypass normalization for indexed fields or queries.

## 4. Corrected Task and Category Specifications

### 4.1 Task Specification

- Ownership: one `user_id`; all access scoped by authenticated user.
- Fields: title required; description optional; status TODO|IN_PROGRESS|DONE default TODO; priority LOW|MEDIUM|HIGH|URGENT default MEDIUM; `completedAt` server-managed TIMESTAMPTZ|null; `dueDate` DATE|null (`YYYY-MM-DD`); `categoryIds` many-to-many; `deletedAt` Trash marker.

Status / `completedAt`:

- TODO/IN_PROGRESS => `completedAt = null`.
- Transition to DONE => set `completedAt = now()` if previously not DONE; preserve if already DONE.
- DONE -> TODO/IN_PROGRESS => `completedAt = null`.
- Client cannot set `completedAt`.

Priority / sorting:

- Default MEDIUM.
- Priority rank: URGENT=4, HIGH=3, MEDIUM=2, LOW=1.
- Default active list sort: priority DESC, dueDate ASC NULLS LAST, createdAt DESC.
- Trash default: deletedAt DESC.
- todayTasks: priority DESC, createdAt ASC.

Due date / timezone / Jalali (locked):

- DATE-only; no time. Stored as Postgres DATE; API `YYYY-MM-DD`.
- Server parses as date-only value; never timezone-shifts via timestamp parsing.
- Today/overdue computed from user-local date in stored IANA timezone and exclude `DONE`.
- For compatible task-list filters, values intersect with AND; exact `dueDate` cannot be combined with `dueFrom` or `dueTo`, and `today=true` and `overdue=true` are mutually exclusive. Date ranges are inclusive and require `dueFrom <= dueTo`; contradictory combinations return `400 VALIDATION_ERROR` (approved OQ-TASK-04, 2026-12-12).
- Persian UI displays Jalali; English UI displays Gregorian. Both send and store Gregorian date-only values; the current picker/input choice remains tracked under `OQ-TASK-11`.
- Current task UI uses an app-localized calendar picker: Persian (`fa`) presents Jalali dates and RTL layout; English (`en`) presents Gregorian dates and LTR layout. A selection is converted to Gregorian `YYYY-MM-DD` before task writes or date-filter queries; no timestamp/timezone shift is introduced. The product input choice remains tracked under Feature 03 `OQ-TASK-11`.

Task reminders and inbox:

- Preferences are per authenticated user: `taskRemindersEnabled` defaults to `true`; `reminderTime` defaults to `09:00` in `HH:mm` 24-hour format.
- Authenticated routes: `GET/PATCH /notifications/preferences`, `GET /notifications/inbox`, `POST /notifications/inbox/task-reminders`, and `PATCH /notifications/inbox/:notificationId/read` under `/api/v1`.
- Reminder recording is owner-scoped and idempotent by user/task/due date; only an active, due-dated, non-completed task owned by the caller can be recorded.
- Expo local notifications are scheduled only on supported native platforms, after OS permission is granted; task create/edit/restore synchronizes a reminder and deletion cancels it. No remote-push delivery is part of this slice.

Trash (locked):

- `DELETE /tasks/:taskId` soft-deletes to Trash.
- Trash screen lists and restores via `/trash/tasks`, `/trash/tasks/:taskId/restore`.
- Active/dashboard/search exclude trashed tasks. Restore preserves assignments.

### 4.2 Category Specification

- Ownership: one `user_id`.
- Fields: name, `name_key` (DB trigger), optional color.

Many-to-many (corrected):

- Relationship via `task_categories`.
- Task contracts use `categoryIds: string[]`.
- `PATCH /tasks/:taskId` with `categoryIds` replaces assignments atomically after same-user ownership validation.
- Composite FKs prevent cross-user assignment.

Uniqueness:

- Per user, canonicalized/case-insensitive via `UNIQUE(user_id, name_key)`.
- DB trigger/function is final authority; app validation is advisory only.
- `409 CATEGORY_NAME_TAKEN` on conflict.

Deletion:

- Normal task DELETE soft-deletes the task to Trash, retains its category assignments, and is idempotent for an owned task already in Trash; restore makes it active again with the same remaining assignments.
- Category DELETE is a distinct hard-delete operation: within an owner-scoped transaction, it permanently deletes all tasks assigned to the category (active or trashed), all associations of those tasks, and then the category. A task linked to multiple categories is deleted once in full.
- The category foreign key cascades join rows; application transaction logic deletes affected tasks before the category. Category `taskCount` and preview totals include active and trashed tasks, with each task counted once for that category.

## 5. Corrected Dashboard Formulas

`user_today` = current date in `users.timezone` (IANA). All counts exclude `deleted_at IS NOT NULL`.

| Field | Formula |
|---|---|
| total | count where `deleted_at IS NULL` |
| completed | count where `deleted_at IS NULL AND status='DONE'` |
| pending | count where `deleted_at IS NULL AND status IN ('TODO','IN_PROGRESS')` |
| today | count where `deleted_at IS NULL AND status IN ('TODO','IN_PROGRESS') AND due_date = user_today` |
| overdue | count where `deleted_at IS NULL AND status IN ('TODO','IN_PROGRESS') AND due_date < user_today` |
| todayTasks | list where same filter as today, order priority DESC, createdAt ASC, limit default 20 |

Invariants:

- `total = completed + pending`
- `today + overdue <= pending`
- `todayTasks.length <= today`
- Trash contributes nothing.

## 6. Mobile Refresh-Token Transport & Storage (Expo React Native)

- Transport: HTTPS only. Login/refresh return `refreshToken` in JSON response body; request refresh via JSON body `{ refreshToken }`. No refresh token in URL query params.
- Storage: refresh token stored only in Expo SecureStore on device. Never AsyncStorage, never plain files, never logs, never analytics, never included in error reports.
- Access token: kept in memory (or short-lived secure runtime state) only; not persisted in AsyncStorage. On app restart, use SecureStore refresh token to obtain a new access token via `/auth/refresh`, then fetch `/auth/me` to restore the current `UserDto` (including `displayName`). Do not persist or synthesize identity data locally.
- Login: on success, write `refreshToken` to SecureStore; keep access token in memory.
- Refresh: read refresh token from SecureStore; call `/auth/refresh`; on success, atomically replace SecureStore value with rotated token and update in-memory access token. On `401 INVALID_REFRESH_TOKEN` or `401 SESSION_COMPROMISED`, clear SecureStore refresh token and in-memory auth state; route to login.
- Logout: call `/auth/logout` with access token when available; regardless of API response except where retry policy applies, clear SecureStore refresh token and in-memory tokens locally.
- Session revocation / revoke-all / password reset: server revokes refresh capability immediately. Affected clients receive 401 on next refresh; client clears SecureStore and requires re-auth. Revoke-all and password change retain the current session; a successful password reset revokes every session and the app clears local auth before returning to sign-in.
- Access-token TTL window (locked): refresh revocation is immediate; existing access tokens remain valid until TTL (max 15m MVP). This is documented in security/API contracts and client behavior.
- Deactivation (decided OQ-20): an already-issued, unexpired access token remains valid until its original `exp` even if the user becomes inactive. The inactive user cannot refresh; `/auth/refresh` returns `401 INVALID_REFRESH_TOKEN`, issues no new pair, and the client clears SecureStore and requires re-authentication. No session or refresh-token row may renew tokens while the user is inactive.

## 7. Final Consistency Checklist

| # | Check | Status |
|---:|---|:---:|
| 1 | Locked PO decisions preserved: locale-specific date presentation (Jalali in Persian, Gregorian in English) with Gregorian date-only storage, default fa regardless of device locale with English available, user-timezone today/overdue rules, dedicated Trash screen with restore, and revoke-all excluding the current session. | ✅ |
| 2 | Task–Category is many-to-many via `task_categories`; API uses `categoryIds[]`; composite FKs enforce same-user ownership; task DELETE soft-deletes to Trash; category DELETE permanently deletes all linked tasks and their assignments transactionally. | ✅ |
| 3 | Task status is TODO \| IN_PROGRESS \| DONE; `completedAt` server-managed with DB CHECK. | ✅ |
| 4 | Task priority is LOW \| MEDIUM \| HIGH \| URGENT, default MEDIUM; sorting defined. | ✅ |
| 5 | Language preference is local to mobile app; no `users.locale` server field; server does not store/infer locale. | ✅ |
| 6 | `user_sessions` has UNIQUE (`id`, `user_id`) and no `current_refresh_token_id`; no circular FK. | ✅ |
| 7 | `refresh_tokens` has composite FK (`session_id`, `user_id`) -> `user_sessions(id, user_id) ON DELETE CASCADE`; no multiple cascade paths. | ✅ |
| 8 | Refresh active partial unique index is deterministic: WHERE `revoked_at IS NULL AND used_at IS NULL AND replaced_by_token_id IS NULL`; no `now()` in predicate. | ✅ |
| 9 | Expired-but-state-active refresh rows are revoked as EXPIRED in the same transaction before inserting a new state-active token; expired rows cannot permanently block issuance. | ✅ |
| 10 | Login and refresh rotation have explicit transaction/locking behavior; reuse detection revokes family/session and audits. | ✅ |
| 11 | Category normalization does not rely on `lower()` alone; feasible Postgres strategy uses `normalize(..., NFKC)`, explicit mappings, regex cleanup, whitespace collapse, `lower()` for Latin casefold. | ✅ |
| 12 | Normalization implementation identifies dependencies/compatibility: Postgres 13+ for `normalize()`, no required unaccent, ICU not sole mechanism; mandatory golden-fixture parity spike in CI/DB image. | ✅ |
| 13 | Search normalization uses same canonicalization spec/function parity as category `name_key`; query and indexed content both canonicalized. | ✅ |
| 14 | GET `/sessions` contract is explicit: `status=active` (default), `status=revoked`, and `status=all`; pagination and response schema are defined in §2.3. | ✅ |
| 15 | Password reset endpoints are explicit: POST `/auth/password/reset/request`, POST `/auth/password/reset/confirm`. | ✅ |
| 16 | Mobile refresh token returned in JSON is stored only in Expo SecureStore, never AsyncStorage; access token in memory; login/refresh/logout/revocation flows agree. | ✅ |
| 17 | Dashboard formulas use TODO/IN_PROGRESS as pending, exclude DONE/Trash, use user IANA timezone; invariants defined. | ✅ |
| 18 | All sections use consistent terminology, enums, endpoint paths, DATE-only `dueDate`, `categoryIds[]`, and many-to-many cardinality. | ✅ |
| 19 | MVP scope unchanged; no new architectural patterns or unnecessary complexity introduced. | ✅ |
| 20 | Inactive-user behavior is explicit: unexpired access tokens remain valid until `exp`; refresh returns `401 INVALID_REFRESH_TOKEN` and cannot renew tokens (decided OQ-20). | ✅ |
