# Frontend Feature Modules

TaskFlow Personal Edition feature modules use the injectable `PersonalStore`
contract in `local-data/`. The installed app's implementation is Expo SQLite;
feature screens and hooks do not call a remote API or depend on an account.

Current modules:

- `local-data/` — SQLite database, public PersonalStore, provider, and local
  adapters for tasks, categories, dashboard, preferences, and notifications.
- `data-migration/` — the shared versioned JSON contract, parser, backup/restore
  use cases, and Expo file adapter.
- `categories/` — local category list/search/create/edit/delete flows.
- `tasks/` — local task list/create/edit, category assignment, filtering, date
  display, and Trash/restore.
- `dashboard/` — local task summary and today view.
- `notifications/` — optional on-device reminders and local inbox.
- `settings/` — local language/theme and data management.

The one-time PostgreSQL exporter is under `tools/postgres-export/`, outside the
app feature graph, and uses development-only dependencies. It performs a
read-only, explicitly scoped Cloud export and writes the same JSON contract used
by local backup/restore. It is not a runtime API or database dependency.
