# ADR-005: Serialize credential changes with session issuance and refresh

| Field | Value |
|---|---|
| Status | **Implemented for login, refresh, and password change; Prisma void-result fix is covered by unit tests; PostgreSQL concurrency verification pending** |
| Date | 2026-12-12 |
| Feature | [`05-password-change`](../features/05-password-change/technical-design.md) |
| Decision type | Backend concurrency / transaction locking |

## Context

Password Change updates one user's password and revokes every other session's state-active refresh tokens in a single transaction. Refresh currently locks a session before the user row; login locks the user row before inserting a new session. If Password Change locks all existing sessions and then the user row without coordinating login/refresh, it can miss a concurrently created session or deadlock with refresh. Locking the user before sessions would invert the Authentication refresh order and can create a user/session row-lock cycle.

The system must preserve the current session, revoke every other session's refresh capability atomically, and prevent an other-session refresh from leaving a renewable token after password change commits. No schema change or new lock table is needed.

## Decision

Use one transaction-scoped, user-specific PostgreSQL advisory lock, derived from the authenticated `user_id`, as the outer serialization point for operations that can create or rotate session refresh capability or change the password:

- **Login:** advisory user lock → user row → create session and initial token.
- **Refresh:** advisory user lock → session row → user row → refresh-token row.
- **Password Change:** advisory user lock → all user session rows ordered by ID → user row → password update and other-session/token revocation.

Acquire the advisory lock with parameterized SQL, for example:

```sql
SELECT pg_advisory_xact_lock(hashtextextended($1::uuid::text, 0)) IS NULL;
```

`pg_advisory_xact_lock` returns PostgreSQL `void`, which Prisma's PostgreSQL adapter cannot deserialize as a query result. The `IS NULL` projection makes the returned column a supported boolean while still evaluating the volatile lock function. The lock is held only for the database transaction and is released automatically at commit or rollback. Keep the established row-lock order; the advisory lock is an additional outer serialization mechanism, not a replacement for row ownership checks.

Logout remains session-row-only because it never waits on the user row. It can serialize on its session row without introducing a user/session lock cycle.

## Consequences

### Positive

- Prevents concurrent login from creating a session after Password Change's session scan but before its user lock/update.
- Serializes other-session refresh with Password Change so the commit order gives a deterministic final invariant.
- Avoids locking the user row before session rows in Password Change.
- Adds no persistent data, migration, or runtime dependency; PostgreSQL transaction locks self-release.

### Trade-offs and safeguards

- Login and refresh for one user serialize, including refreshes from otherwise independent sessions. This is a narrow account-level critical section; hash verification/generation remains outside the write transaction where safe, and the transaction contains only bounded database work.
- The 64-bit PostgreSQL hash can theoretically collide, which would only serialize unrelated users, not merge identity or state. The actual UUID is still used for every query and ownership predicate.
- The implementation must re-check the password hash under the user row lock and use a conditional update so stale verification cannot overwrite a concurrent password change or login-time rehash.
- Add integration coverage for concurrent refresh/password-change operations and preserve existing login/refresh behavior. If PostgreSQL integration cannot be run, record that limitation explicitly.

## Rejected alternatives

- **Lock user row before sessions:** conflicts with the documented session → user refresh order and can deadlock when refresh holds a session while waiting for the user.
- **Lock only the current session:** fails to serialize refreshes on other sessions and does not protect the full revocation set.
- **Lock the current/all known session rows but no account-level serialization:** can miss a concurrently created login session between the session scan and user-row lock.
- **Add a lock column/table or change session schema:** unnecessary persistent state for a transaction-only coordination need.

## Implementation status

`src/modules/auth/auth.repository.ts` acquires the UUID-scoped transaction advisory lock through a boolean projection (`pg_advisory_xact_lock(...) IS NULL`), avoiding Prisma deserialization of the underlying `void` result without changing the function, key, transaction scope, or service call order. `src/modules/auth/auth.service.ts` acquires the same lock in login, refresh, and password change; Password Change then locks sessions before the user row and commits the password/revocation writes at `READ COMMITTED`.

The repository SQL-shape unit test was run RED because the query selected the direct `void` result, then passed after the boolean wrapper; the reported Prisma deserialization error itself was not reproduced against PostgreSQL in this workspace. The full backend unit suite passes **32 files / 317 tests**; lint, package typecheck, and build also pass. The static typecheck/build used a generated Prisma Client with `PRISMA_SCHEMA_ENGINE_BINARY=/bin/true` and a test-only URL, so they do not verify a real schema engine or database. The full PostgreSQL test run stopped in the existing safety guard because `localhost:5433/taskflow_test` was unreachable; **zero integration tests ran and no migration/reset was attempted**. The lock's PostgreSQL concurrency behavior therefore remains unverified in this workspace; see the [Feature 05 Technical Design validation status](../features/05-password-change/technical-design.md).
