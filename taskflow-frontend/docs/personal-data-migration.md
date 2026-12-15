# Personal data migration and backup contract

This note documents the local-only data path, the shared JSON document contract,
and the developer-run PostgreSQL export. The exporter is not an app feature and
must never be invoked by an installed app.

## Runtime ownership

- `src/features/local-data/personal-store.ts` is the app-facing storage seam.
- `sqlite-personal-store.ts` implements public operations against the single
  Expo SQLite database `taskflow-personal.db`.
- `PersonalStoreProvider` opens SQLite in the application and accepts a store
  injection in tests. The task, category, Trash, dashboard, preference, and
  notification flows use that store; runtime source has no HTTP client or
  backend route module.
- `hasLocalData` treats user-created records and changed app preferences as
  existing data. Initial default preferences do not block the first restore.

## Shared JSON document

The format identifier is `taskflow-personal-data`; the current
`formatVersion` is `1`. `exportType` is either `postgresql-migration` or
`backup`. The corresponding metadata source must be `taskflow-cloud` or
`taskflow-personal` respectively.

Version 1 contains:

- `categories`: `id`, `name`, nullable `color`, `createdAt`, `updatedAt`.
- `tasks`: `id`, `title`, nullable `description`, `status`, `priority`, nullable
  `completedAt`, DATE-only nullable `dueDate`, `createdAt`, `updatedAt`, and
  nullable `deletedAt` (Trash state).
- `taskCategoryLinks`: `taskId`, `categoryId`, `createdAt`.
- `notificationInboxItems`: `id`, type, task ID/title snapshot, DATE-only
  `dueDate`, `createdAt`, nullable `readAt`.
- `preferences`: timezone, nullable locale/theme for Cloud migration, and
  nullable notification preferences including their timestamps.
- `metadata.recordCounts`: counts for each record collection and active,
  completed, and trashed task totals.

The parser rejects unsupported versions, missing or extra fields, invalid
UUIDs, duplicate IDs and links, invalid names/colors/titles, broken task/category
links, invalid task/notification enums, inconsistent completion timestamps,
invalid Gregorian dates or timezone-aware timestamps, invalid timezones,
incorrect source metadata, and record-count mismatches. IDs are canonicalized to
lowercase UUID text; their UUID identity is preserved. Notification inbox items
intentionally have no task foreign key in the Cloud schema, so historical
notification snapshots can remain after their task is gone.

Unknown fields are rejected, so future contract changes require an explicit
versioned parser change rather than silently accepting credentials or unrelated
schema data. Credentials, user identifiers, email/display name, password
hashes, sessions, refresh tokens, reset tokens, and derived search/name keys are
not part of the document.

## Cloud schema mapping

The developer tool was written against the checked-in Prisma schema and SQL
migrations. It reads the real tables and columns below; it does not invoke
Prisma or alter backend source.

| Source | Included fields | Deliberately omitted |
| --- | --- | --- |
| `users` | `timezone` for the selected user | user ID, email, display name, active state, password hash |
| `categories` | ID, name, color, created/updated timestamps | user ID, derived `name_key` |
| `tasks` | ID, title, description, status, priority, completion/due dates, created/updated/deleted timestamps | user ID, derived `search_key` |
| `task_categories` | task ID, category ID, creation timestamp | user ID |
| `notification_preferences` | reminder enabled flag/time, created/updated timestamps | user ID |
| `notification_inbox_items` | ID, type, task ID/title snapshot, due date, created/read timestamps | user ID |
| Auth tables | nothing | sessions, refresh-token hashes, password-reset tokens, all auth fields |

All task/category/notification/preference selects bind the exact `--user-id`.
Task-category links also join both related rows on the same `user_id`, avoiding
cross-user relationships. PostgreSQL `DATE` values remain `YYYY-MM-DD`; source
`TIMESTAMPTZ(6)` values are emitted in UTC with their microseconds retained.

Cloud account locale/theme are not present in the inspected schema, so those
migration values are `null`; a Personal Edition backup includes the app's local
SQLite choices instead.

## Read-only export operation

Install the frontend development dependencies and run the CLI from
`taskflow-frontend`:

```bash
TASKFLOW_EXPORT_DATABASE_URL='<explicit PostgreSQL connection string>' \
  npm run export:postgres -- \
  --user-id '<user UUID>' \
  --output './exports/taskflow-personal-data.json'
```

The connection string is read only from `TASKFLOW_EXPORT_DATABASE_URL`; there
is no checked-in or default database URL. The tool uses a repeatable-read,
read-only PostgreSQL transaction, issues only `SELECT`, commits the read
snapshot, and rolls back on error. Use a PostgreSQL role limited to `SELECT` as
an additional safeguard. It has no DDL/DML, reset, migration, or delete path.

The output directory is created if needed, but the output file is opened with
exclusive-create semantics and is never overwritten. The CLI prints only a
success path or a generic failure; it does not log the connection string or
record contents. No database connection was made while implementing or testing
this feature.

## Restore safety

1. Pick the JSON file and parse/validate the complete document before writing.
2. If the SQLite store already has user data, require an explicit user
   confirmation before replacement.
3. Revalidate at the store boundary and perform all deletes/inserts/preferences
   updates in one SQLite transaction.
4. Let constraints and injected failures abort the transaction; rollback leaves
   the prior database intact. A retry with the same validated file is safe.
5. Apply restored language and appearance preferences immediately, then reconcile
   native scheduled reminders against restored active tasks and reminder settings.
6. Verify record counts and `PRAGMA foreign_key_check` in the public store test
   seam.

## Validation coverage

- Contract tests cover PostgreSQL-migration and backup documents, format/version,
  missing/extra fields, duplicate IDs/links, broken references, dates, enum and
  completion-state checks, metadata/counts, and timestamps.
- Exporter tests use a fake read-only PostgreSQL client to verify selected-user
  query parameters, exported state/relationships/timestamps/preferences,
  exclusion of auth material, and rollback on a missing user. They do not
  connect to Cloud PostgreSQL.
- Public `PersonalStore` tests use real in-memory SQLite and exercise CRUD,
  completion, Trash, import, replacement consent, rollback/retry, counts, and
  integrity reporting.
- UI/hooks use an injected store; backup/restore use cases use an injected file
  adapter. No Cloud service is needed for these tests.
