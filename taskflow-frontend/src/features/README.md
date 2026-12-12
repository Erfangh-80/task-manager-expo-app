# Frontend Feature Modules

Feature modules live here. Each module owns its API client, hooks, screens,
components, validation, and feature state where applicable. Modules access the
backend only through the shared HTTP client and API contracts; they do not
import backend source or duplicate authentication/authorization rules.

Current modules:

- `auth/` — registration, login, token refresh/logout, auth state and storage.
- `categories/` — owner-scoped category list/search/create/edit/delete flows.
- `tasks/` — task list/create/edit, filtering, category assignment, date display,
  and Trash/restore.

Expo Router route wrappers are under `src/app/`; reusable feature behavior stays
under `src/features/`. The frontend is a separate npm project within the same
Git repository as the backend and documentation, with no shared runtime package.

Implementation and verification status is recorded in
`taskflow-docs/docs/architecture/system-architecture.md`; the product
specification and product-decision files remain authoritative for contracts and
open questions.
