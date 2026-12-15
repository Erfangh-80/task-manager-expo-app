# TaskFlow Personal Edition

TaskFlow Personal Edition is an Expo / React Native task manager that keeps its
runtime data on the device. The installed app uses one Expo SQLite database
(`taskflow-personal.db`) for tasks, categories, Trash, preferences, and the local
notification inbox. It does not require an account, a hosted API, PostgreSQL,
Express, Prisma runtime, or an internet connection to use its core features.

The Cloud backend remains a separate project in this repository. It is not part
of the installed app runtime and is not changed by this frontend migration.

## Features

- Create, edit, complete, search, sort, and filter tasks.
- Assign tasks to categories; review categories and their task previews.
- Move tasks to Trash, restore them, or permanently delete them.
- Set local language, theme, timezone, and optional on-device reminders.
- Create a JSON backup, pick and restore a backup, and explicitly confirm before
  replacing existing local data.
- Import the same versioned JSON contract produced by the one-time Cloud export.

## Develop and validate

Requirements: Node.js 24 or newer and npm.

```bash
npm install
npm start
```

Expo Go, an Android emulator, or an iOS simulator can be used for device runs.
No `.env` file or backend process is required. The app's database is created and
initialized locally when the application starts.

```bash
npm run typecheck
npm test
npm run lint
npm run build
```

`npm run build` exports the web preview. Web SQLite needs a secure,
cross-origin-isolated origin; the Metro and Expo Router configuration sets the
required COOP/COEP headers for development and router deployments. Local file
backup and OS notification capabilities depend on platform support; the app
does not send task data to a server.

## Personal data backup and restore

In the app, open **More → Personal data**. Export creates a JSON file and opens
the platform share sheet. Restore validates the entire file before importing it
inside one SQLite transaction. IDs, task/category links, task state, Trash
timestamps, notification data, and preferences are preserved. Existing local
data is not overwritten silently: the user must confirm replacement in the UI.
A failed import rolls back and can be retried with the same file.

The versioned format is `taskflow-personal-data`, version `1`. Its parser checks
allowed fields, UUIDs, duplicates, category/task references, enums, dates,
timezone and timestamp formats, metadata, and record counts. It never accepts
account credentials, sessions, refresh tokens, password hashes, or reset tokens.

## One-time, read-only PostgreSQL export

The developer export tool is separate from the app runtime and is kept in
`tools/postgres-export/`. It is a one-time migration utility: it opens an
explicitly supplied PostgreSQL connection, starts a `REPEATABLE READ READ ONLY`
transaction, filters every user-owned data query by the supplied UUID, reads
only fields present in the Cloud Prisma schema, and writes a new JSON file
without overwriting an existing file. It contains no Prisma runtime and does
not create, migrate, reset, or modify PostgreSQL data. `pg` and `tsx` are
**development-only dependencies**, not Android runtime dependencies.

Use a database role that has only `SELECT` access, and protect the output file
as personal data. Supply the connection string through the environment; do not
put it in the app, source control, command history, or the exported document.

```bash
cd taskflow-frontend
npm install
TASKFLOW_EXPORT_DATABASE_URL='postgresql://readonly-user:…@db-host:5432/taskflow' \
  npm run export:postgres -- \
  --user-id 11111111-2222-4333-8444-555555555555 \
  --output ./exports/taskflow-personal-data.json
```

The command requires both `--user-id` and `--output`; it refuses a missing
connection string and refuses to overwrite an existing output file. Only task,
category, task-category, notification preference/inbox, and the user's
non-secret timezone data needed by the Personal Edition contract are exported.
See [`docs/personal-data-migration.md`](docs/personal-data-migration.md) for the
field mapping and operational details.

## Project layout

```
src/app/                       Expo Router local app routes
src/features/local-data/       PersonalStore and SQLite-only runtime database
src/features/data-migration/   Versioned JSON format, backup/restore, file adapter
src/features/tasks/            Local task and Trash flows
src/features/categories/       Local category flows
src/features/dashboard/        Local dashboard summary
src/features/notifications/    On-device reminders and notification inbox
src/features/settings/         Local language/theme/data settings
src/i18n/                      Persian/English copy
src/theme/                     Design tokens and ThemeProvider
tools/postgres-export/         Developer-only read-only Cloud-data exporter
__tests__/                     SQLite, format, file adapter, hook, and UI tests
```
