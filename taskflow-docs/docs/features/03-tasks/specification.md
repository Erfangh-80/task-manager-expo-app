# TaskFlow — Tasks Feature Specification

| Field | Value |
|---|---|
| Feature ID | `03-tasks` |
| Status | **Approved contract reconciliation for OQ-TASK-02–07 and -15/-16; remaining decisions are open, provisional, or out of scope** |
| Feature owner | Product Owner |
| Source of truth | [`docs/specification.md`](../../specification.md) |
| Related architecture | [`docs/architecture/system-architecture.md`](../../architecture/system-architecture.md) |
| Dependencies | [`01-authentication`](../01-authentication/specification.md), [`02-categories`](../02-categories/specification.md) |
| Product decisions | [`product-decisions.md`](product-decisions.md) |
| Technical design | [`technical-design.md`](technical-design.md) |
| Implementation status | Core backend and frontend flows exist. `OQ-TASK-02`–`-07` and `-15`/`-16` are reconciled to Product Owner decisions; `OQ-TASK-14` remains out of scope. Current UI has a localized calendar picker, advanced-filter Apply/Reset sheet, and task-reminder synchronization through the Notifications module (main spec §4.1); `OQ-TASK-11` remains open pending explicit product choice. Cold-start profile hydration uses `GET /auth/me`. Latest frontend Jest passed 55 suites / 305 tests; frontend typecheck/lint passed and Expo web export succeeded. Backend unit passed 37 files / 374 tests; lint, typecheck, and build passed using `PRISMA_SCHEMA_ENGINE_BINARY=/bin/true` with a test-only URL. Checks ran on Node 22.22.3 (below declared `>=24`); the Prisma stub is not real engine validation. No PostgreSQL integration, migration/reset, or native-device verification was performed. See `technical-design.md` for evidence and limits. |

> **Authority note.** This document defines the product behavior of the Tasks feature. It is subordinate to `docs/specification.md` (§1.5–§1.7, §2.4, §3, §4.1, §5). If this document and the main specification conflict, the main specification wins and this document must be corrected. Task, Trash, Search, Dashboard, and Category behavior outside the approved Task contract is not redefined here.

> **Decision status note.** `OQ-TASK-04` date semantics were approved on 2026-12-12. The Product Owner approved `OQ-TASK-02`, `-03`, `-05`, `-06`, `-07`, and `-16` on 2026-12-13; the category response ordering in `OQ-TASK-15` is covered by the `OQ-TASK-07` approval. These decisions are recorded in `product-decisions.md` §7. `OQ-TASK-14` is out of scope: no task quota or task-specific mutation rate limiting is implemented. Other recommendations remain **PROVISIONAL — NOT PRODUCT OWNER APPROVED** unless separately recorded as approved. Acceptance criteria marked **†** depend on a provisional decision. Keep the main specification's approved contracts separate from provisional implementation behavior.
>
> **Implementation/verification note.** The current Tasks screen keeps search visible and places status, priority, category, date, today/overdue, and sort controls in an accessible scrollable bottom sheet. Draft controls apply only on confirmation; Reset clears applied filters and search. The active count reflects applied search/filter/sort state. The client validates date conflicts locally and the backend schema enforces the approved `OQ-TASK-04` combinations. The frontend restores the authenticated `UserDto` through `GET /auth/me` after cold-start token refresh so account-timezone overdue presentation can resume. Frontend tests/lint/typecheck/web export and backend unit/lint/typecheck/build checks pass; backend typecheck/build were static-only with the documented Prisma engine stub. No dedicated `TEST_DATABASE_URL` was configured, so the guarded PostgreSQL target was not verified and database-backed filter/profile integration did not run. Other provisional choices remain unresolved; the main specification and recorded product decisions remain authoritative.

> **Sequencing note.** The current folder labels and migration order follow the recommendation `01-authentication` → `02-categories` → `03-tasks`, but Product Owner approval remains open under `OQ-TASK-01` and `OQ-CAT-01`. The concrete implementation dependency is that Categories created the `UNIQUE (id, user_id)` target and the Tasks migration created `task_categories` with same-owner constraints. This repository state does not approve the feature-order decision.

---

## 0. Terminology and Conventions

| Term | Meaning in this document |
|---|---|
| Task | A user-owned unit of work with title, optional description, status, priority, optional due date, and zero or more categories. |
| Active task | A task with `deleted_at IS NULL`, visible in task lists, search, and Dashboard. |
| Trashed task | A task with `deleted_at IS NOT NULL`, visible only in Trash. |
| Soft delete | Setting `deleted_at` instead of removing the row. |
| Restore | Setting `deleted_at = NULL` while preserving category assignments. |
| Assignment | A `task_categories` row linking one task to one category of the same owner. |
| `categoryIds` | The API-level replacement list of category UUIDs for a task. |
| `completedAt` | Server-managed completion timestamp governed by the status invariant. |
| Due date | DATE-only value (`YYYY-MM-DD`, Gregorian for API/storage); the current task picker presents Jalali in Persian and Gregorian in English, with the product-choice status tracked by `OQ-TASK-11`. |
| User today | The current calendar date in the authenticated user’s stored IANA timezone. |
| Owner | The authenticated user identified by the access token; every task belongs to exactly one owner. |

**Conventions**

- `MUST`, `MUST NOT`, `SHOULD`, and `MAY` are requirement keywords.
- Endpoint paths use the approved base `/api/v1`.
- Normative references point to `docs/specification.md` sections.
- Requirements derived from the main specification but not stated verbatim are marked **derived**.
- Contract status: **Approved** = fixed by the main specification or an approved decision; **Derived** = a necessary consequence; **Provisional** = a documented recommendation pending Product Owner approval.
- Implementation mechanisms belong to `technical-design.md`.

---

## 1. Feature Overview and Goals

### 1.1 Overview

Tasks is the core product capability. An authenticated user can create, list, search, filter, sort, inspect, update, soft-delete, and restore only their own tasks. A task carries a required title, optional description, one of three statuses, one of four priorities, an optional DATE-only due date, and zero or more categories.

Two invariants make Tasks more than simple CRUD:

1. **Status/completion invariant.** `DONE` requires a server-managed `completed_at`; every other status forbids it. The API never accepts `completedAt` from clients, and the database enforces the invariant with a CHECK constraint.
2. **Same-owner category assignment.** `categoryIds` is replaced atomically. Composite foreign keys from `task_categories` to `tasks (id, user_id)` and `categories (id, user_id)` make cross-user assignment impossible at the database level, not merely in application code.

Normal task DELETE is non-destructive: it moves an active owned task to Trash, preserves its category assignments, and a repeated DELETE for the same owned trashed task returns idempotent `204`. Restore returns the task with its remaining assignments intact. Category DELETE is a separate, explicitly warned hard-delete cascade: it permanently deletes every active or trashed task assigned to the category and all of each affected task's associations, transactionally with the category. This supersedes the earlier assignment-only category-deletion contract.

### 1.2 Problem

Without Tasks, TaskFlow cannot deliver its primary value. Categories alone cannot capture what the user has to do, when it is due, how urgent it is, or whether it is finished. Ad-hoc text in other screens would lose filtering, sorting, ownership, and Trash semantics and would make Dashboard formulas unreliable. Tasks provides a first-class, owner-scoped record with deterministic ordering and explicit lifecycle states.

### 1.3 Goals

| Goal | Description |
|---|---|
| G1 — Owner-scoped task lifecycle | Create, read, update, soft-delete, and restore tasks that belong only to the authenticated user. |
| G2 — Correct completion semantics | Keep `status` and `completedAt` consistent on every write, without trusting clients. |
| G3 — Category integration | Accept `categoryIds`, replace assignments atomically, return embedded category summaries, and reject cross-user or missing categories. |
| G4 — Findability | List, search, filter, and sort active tasks deterministically, including today/overdue views based on the user’s timezone. |
| G5 — Safe Trash | Soft-delete into Trash, list trashed tasks, and restore them with assignments preserved. |
| G6 — Date correctness | Store and exchange DATE-only due dates without timezone shifts; compute today/overdue from the user’s IANA timezone; display Jalali. |
| G7 — Persian-first, accessible UI | Provide complete loading, empty, error, retry, success, and validation states in Persian RTL and English LTR. |
| G8 — No data leakage | Never expose another user’s tasks, category ownership, internal search keys, or database internals. |

### 1.4 Non-goals

Tasks does not define:

- Dashboard summary endpoints or widgets (`/dashboard/summary`) beyond consuming the same pending/Trash semantics later.
- Defining notification preferences, inbox behavior, or delivery policy. Cross-feature task reminder synchronization is specified in the main specification’s §4.1 and is not part of the core Task CRUD contract.
- Global search, saved filters, recurring tasks, subtasks, checklists, attachments, comments, or collaboration.
- Calendar views, drag-and-drop scheduling, bulk operations, import/export, or offline queues.
- Task archiving, permanent deletion/purge, retention policy, or Trash auto-expiry.
- Changing Category behavior, authentication behavior, session endpoints, or the approved error envelope.
- Remote-push delivery, external notification services, background jobs, WebSockets, or shared notification infrastructure. The app-level Notifications module uses `expo-notifications` for native local reminders; its Task integration follows main specification §4.1.
- Multi-user sharing, teams, roles, or per-task permissions.

---

## 2. Scope

### 2.1 In Scope

| Area | Included behavior |
|---|---|
| Create | `POST /api/v1/tasks` with title, optional description, status, priority, due date, and category IDs. |
| List | `GET /api/v1/tasks` for active tasks with status, priority, category, date, today/overdue, search, sort, and page-based pagination. |
| Detail | `GET /api/v1/tasks/:taskId` for active, owned tasks only. |
| Update | `PATCH /api/v1/tasks/:taskId` for partial fields and atomic `categoryIds` replacement. |
| Soft delete | `DELETE /api/v1/tasks/:taskId` moves an active task to Trash. |
| Trash list | `GET /api/v1/trash/tasks` lists only trashed tasks, newest deletion first, paginated. |
| Restore | `POST /api/v1/trash/tasks/:taskId/restore` restores a trashed task and preserves assignments. |
| Ownership | Every query is scoped by authenticated `user_id`; foreign/nonexistent resources return `404 NOT_FOUND`. |
| Data model | `task_status`, `task_priority`, `tasks`, `task_categories`, indexes, CHECK constraint, search trigger, and migration. |
| Validation and errors | Shared envelope, `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`, `500` internal. |
| Frontend | Task list with search/filter/sort, create/edit form, delete confirmation, Trash list, restore, Home entry, and cross-feature due-date reminder synchronization as described in main specification §4.1. |
| Localization and accessibility | Persian default RTL, English LTR, localized Jalali/Gregorian date picker (current implementation; `OQ-TASK-11` remains tracked), accessible roles/labels/states, 44 px touch targets. |
| Reminder integration | Task create/edit/restore synchronizes the configured native local reminder and soft delete cancels it. Preferences, inbox, permission flow, and deduplication are defined in main specification §4.1; reminder errors do not roll back Task API mutations. |
| Testing | Backend unit/integration/API tests and frontend component/integration tests, including ownership and edge cases. |

### 2.2 Out of Scope

- Dashboard endpoints and analytics.
- Permanent delete, purge, retention, or auto-empty Trash.
- Recurring tasks or calendar integration.
- Defining notification preferences, inbox, delivery policy, or remote push; cross-feature task-bound local reminder synchronization is included as described in §2.1 and main specification §4.1.
- Subtasks, checklists, attachments, comments, labels, or task sharing.
- Drag-and-drop ordering or manual task rank.
- Bulk edit/delete/restore.
- Offline mode, optimistic mutation queues, or conflict resolution beyond last-write-wins.
- Active-task quotas on task creation/restoration and task-specific mutation rate limiting; any broader abuse controls remain project-wide and outside Feature 03 (`OQ-TASK-14`).
- Any endpoint or behavior not defined by the approved Task contract or a documented provisional decision.

---

## 3. User Stories

| ID | User story | Primary acceptance criteria |
|---|---|---|
| US-TASK-01 | As an authenticated user, I want to create a task with a title and optional details so that I can record work to do. | AC-TASK-CREATE-01, AC-TASK-CREATE-02 |
| US-TASK-02 | As an authenticated user, I want to see my active tasks in a predictable order so that the most urgent work is visible first. | AC-TASK-LIST-01, AC-TASK-LIST-02 |
| US-TASK-03 | As an authenticated user, I want to search and filter tasks so that I can find what I need quickly. | AC-TASK-LIST-03–06 |
| US-TASK-04 | As an authenticated user, I want to mark a task done and have completion tracked automatically so that my status is trustworthy. | AC-TASK-UPDATE-02, AC-TASK-UPDATE-03 |
| US-TASK-05 | As an authenticated user, I want to assign categories so that I can group related tasks. | AC-TASK-CREATE-03, AC-TASK-UPDATE-04, AC-TASK-OWN-03 |
| US-TASK-06 | As an authenticated user, I want to see today and overdue work in my own timezone so that dates make sense where I live. | AC-TASK-LIST-05, AC-TASK-DATE-01 |
| US-TASK-07 | As an authenticated user, I want to delete a task without losing it permanently so that I can recover mistakes. | AC-TASK-DELETE-01, AC-TASK-TRASH-01 |
| US-TASK-08 | As an authenticated user, I want to restore a trashed task with its categories so that recovery is complete. | AC-TASK-TRASH-02, AC-TASK-TRASH-03 |
| US-TASK-09 | As an authenticated user, I want my tasks to stay private so that no other account can read or change them. | AC-TASK-OWN-01–05 |
| US-TASK-10 | As a Persian-speaking user, I want task screens to be RTL, readable, and accessible, with Jalali dates and an English option. | AC-TASK-UI-01–06 |

---

## 4. Functional Requirements

### 4.1 Authentication, Ownership, and Representation

| ID | Requirement | Status |
|---|---|---|
| FR-TASK-001 | Every task endpoint MUST require a valid access token through the existing authentication middleware. Missing/malformed/expired tokens MUST return `401 UNAUTHORIZED`. | Approved (main spec §2.1, §2.7) |
| FR-TASK-002 | Every task read/write MUST be scoped by the authenticated `user_id`. A task owned by another user MUST be treated as missing and return `404 NOT_FOUND`, never `403` or its data. | Approved (main spec §2.4, §2.7) |
| FR-TASK-003 | The API MUST NOT accept client-supplied `userId`, `completedAt`, `createdAt`, `updatedAt`, `deletedAt`, or search-key fields as task input. | Approved (main spec §2.4) + Derived |
| FR-TASK-004 | Task responses MUST include `id`, `title`, `description`, `status`, `priority`, `completedAt`, `dueDate`, `categoryIds`, `categories`, `createdAt`, `updatedAt`, and `deletedAt`, exactly as main spec §2.4. | Approved |
| FR-TASK-005 | Category summaries embedded in a task MUST contain only `id`, `name`, and `color`. Internal category fields MUST NOT be exposed. | Derived |
| FR-TASK-006 | A task response MUST NOT expose `user_id`, `search_key`, SQL, stack traces, or another user’s identifiers. | Derived security rule |

### 4.2 Create

| ID | Requirement | Status |
|---|---|---|
| FR-TASK-007 | `POST /api/v1/tasks` MUST accept `{ title, description?, status?, priority?, dueDate?, categoryIds? }`. | Approved (main spec §2.4) |
| FR-TASK-008 | `title` MUST be required and validated per §5, including the approved 120-code-point maximum. | Approved (OQ-TASK-06, 2026-12-13) |
| FR-TASK-009 | `status` defaults to `TODO`; `priority` defaults to `MEDIUM`; `categoryIds` defaults to `[]`. | Approved |
| FR-TASK-010 | A successful create MUST return `201` with the created task resource. | Approved (`OQ-TASK-02`, 2026-12-13) |
| FR-TASK-011 | Created tasks MUST be active (`deletedAt = null`) and MUST have `completedAt = null` unless the initial status is `DONE`; a `DONE` create MUST set `completedAt` to the server time. | Derived from main spec §4.1 |
| FR-TASK-012 | When `categoryIds` is supplied, deduplicate UUIDs before the maximum of 100 unique IDs; every ID MUST belong to the authenticated user; missing/foreign IDs MUST return `404 NOT_FOUND`; assignment replacement MUST be atomic. | Approved (`OQ-TASK-07`, 2026-12-13; composite FK) |
| FR-TASK-013 | Assignment creation and task creation MUST be atomic: a category failure MUST create no task and no assignments. | Derived |

### 4.3 List, Search, Filter, and Sort

| ID | Requirement | Status |
|---|---|---|
| FR-TASK-014 | `GET /api/v1/tasks` MUST return only the authenticated user’s active tasks (`deletedAt = null`). | Approved |
| FR-TASK-015 | The list MUST support `status`, `priority`, `categoryId`, `dueDate`, `dueFrom`, `dueTo`, `today=true`, `overdue=true`, `q`, `sort`, `page`, and `pageSize`. | Approved (main spec §2.4) |
| FR-TASK-016 | Default active ordering MUST be `priority DESC, dueDate ASC NULLS LAST, createdAt DESC`. | Approved (main spec §4.1) |
| FR-TASK-017 | `today=true` MUST select tasks whose due date equals the user-local current date; `overdue=true` MUST select tasks due before that date. Both use the stored IANA timezone and exclude `DONE`. | Approved (`OQ-TASK-04`, 2026-12-12) |
| FR-TASK-018 | `q` MUST be canonicalized with `app_canonicalize_text` and matched as a literal substring over canonicalized title and description. `%` and `_` MUST be literal; whitespace-only input means no filter; non-empty input that canonicalizes to empty MUST return `400 VALIDATION_ERROR`. | Approved (OQ-TASK-05, 2026-12-13; main spec §3) |
| FR-TASK-019 | `categoryId` MUST filter to active tasks assigned to that owned category. A category filter that does not belong to the user MUST return an empty page, not another user’s data. | Derived |
| FR-TASK-020 | Pagination MUST use `page` (default 1) and `pageSize` (default 20, maximum 100) and return `{ items, page, pageSize, total }`. | Approved (`OQ-TASK-02`, 2026-12-13) |
| FR-TASK-021 | The list MUST use a deterministic tie-breaker by `id DESC` so pages do not duplicate or omit rows. | Derived |
| FR-TASK-022 | An empty result MUST return `200` with an empty `items` array and `total = 0`, never `404`. | Derived |

### 4.4 Detail and Update

| ID | Requirement | Status |
|---|---|---|
| FR-TASK-023 | `GET /api/v1/tasks/:taskId` MUST return an active owned task; otherwise `404 NOT_FOUND`. | Approved |
| FR-TASK-024 | `PATCH /api/v1/tasks/:taskId` MUST accept partial `title`, `description`, `status`, `priority`, `dueDate`, and `categoryIds`. | Approved |
| FR-TASK-025 | An empty PATCH body MUST return `400 VALIDATION_ERROR`. | Approved (`OQ-TASK-02`, 2026-12-13) |
| FR-TASK-026 | When `categoryIds` is present, assignments MUST be replaced atomically. `[]` clears all assignments. | Approved |
| FR-TASK-027 | Status transitions MUST enforce the `completedAt` invariant: entering `DONE` sets it to server time; staying `DONE` preserves it; leaving `DONE` clears it. | Approved |
| FR-TASK-028 | A successful PATCH MUST return `200` with the updated task; a no-op PATCH MUST return the current resource without changing `updatedAt`. | Approved (`OQ-TASK-02`, 2026-12-13) |
| FR-TASK-029 | `dueDate` supplied as `null` MUST clear the due date; `description` supplied as `null` (or empty after trimming) MUST clear the description. | Current behavior retained; OQ-TASK-06 specifically approves length limits only. |

### 4.5 Soft Delete, Trash, and Restore

| ID | Requirement | Status |
|---|---|---|
| FR-TASK-030 | `DELETE /api/v1/tasks/:taskId` MUST soft-delete an active owned task by setting `deletedAt` to server time and MUST return `204`. | Approved |
| FR-TASK-031 | Deleting a missing or foreign task MUST return `404 NOT_FOUND`. Repeating DELETE for an owned task already in Trash MUST be idempotent `204` and MUST NOT clear or alter its category assignments. | Existing API behavior and regression test |
| FR-TASK-032 | `GET /api/v1/trash/tasks` MUST return only the authenticated user’s trashed tasks, default order `deletedAt DESC`, paginated. | Approved |
| FR-TASK-033 | `POST /api/v1/trash/tasks/:taskId/restore` MUST restore a trashed owned task, set `deletedAt = null`, update `updatedAt`, and preserve assignments. | Approved |
| FR-TASK-034 | Restoring a task that is not trashed, missing, or foreign MUST return `404 NOT_FOUND`. | Provisional (`OQ-TASK-08`) |
| FR-TASK-035 | Soft-deleted tasks MUST be excluded from list, detail, search, today/overdue, and future Dashboard results. | Approved |
| FR-TASK-036 | Category deletion MUST transactionally and permanently delete every task assigned to the category, including trashed tasks, plus all associations for each affected task. Affected tasks linked to other categories are still deleted in full. | Latest approved category-deletion requirement |

### 4.6 Frontend Behavior

| ID | Requirement | Status |
|---|---|---|
| FR-TASK-037 | The authenticated app MUST provide task list, create, edit, and Trash screens plus a Home entry point. | Provisional (`OQ-TASK-09`) |
| FR-TASK-038 | The list MUST show distinct loading, empty, no-search-results, error-with-retry, refreshing, and populated states. | Derived quality requirement |
| FR-TASK-039 | The create/edit form MUST provide title, description, status, priority, due date, and category selection, with field errors, submit pending state, and server-error handling. | Derived quality requirement |
| FR-TASK-040 | Delete MUST require explicit confirmation and MUST state that the task moves to Trash and can be restored. Restore MUST be available from Trash. | Provisional (`OQ-TASK-08`) |
| FR-TASK-041 | Task screens MUST default to Persian RTL, support English LTR, mirror row layout, and keep machine-readable values readable. | Approved localization direction + Derived |
| FR-TASK-042 | Task screens MUST expose accessible labels, roles, states, live-region errors, and touch targets of at least 44×44 points; status MUST NOT be conveyed by color alone. | Derived quality requirement |
| FR-TASK-043 | The list MUST use a virtualized list and stable row callbacks; it MUST NOT map all rows inside a `ScrollView`. | Derived performance requirement |
| FR-TASK-044 | The client MUST reuse `requestWithAuth`, `ApiError`, the existing i18n/theme providers, and the source-only integration boundary; it MUST NOT introduce a shared runtime package. | Derived integration requirement |
| FR-TASK-045 | The client MUST cancel stale list/detail requests, ignore out-of-date responses, prevent duplicate submits, and avoid optimistic mutations. | Derived quality/security requirement |
| FR-TASK-046 | The current task UI selects due dates using the active locale's calendar: Jalali with RTL layout in Persian and Gregorian with LTR layout in English. The API/storage remain Gregorian `YYYY-MM-DD`; the picker choice remains tracked under `OQ-TASK-11`. | Current implementation; product input choice remains open/provisional (`OQ-TASK-11`) |
| FR-TASK-047 | Task create/update bodies, task list/Trash queries, and task parameter objects MUST reject unknown fields with `400 VALIDATION_ERROR`. | Approved (`OQ-TASK-16`, 2026-12-13) |
| FR-TASK-048 | After task create/update/restore, the client synchronizes an eligible due-date reminder with the user's notification preferences; soft delete cancels that task's local reminder. Reminder failures MUST NOT roll back or misreport the task mutation. Preference, permission, inbox, and delivery behavior follow main specification §4.1. | Cross-feature integration; notification behavior is specified in main spec §4.1 |

---

## 5. Validation and Business Rules

### 5.1 Input Validation

| Field | Rule | Status |
|---|---|---|
| `title` | Required string. Trim surrounding whitespace. 1–120 Unicode code points. Reject C0/C1 controls, line/paragraph separators, and bidi override/isolate controls. Allow Unicode letters, digits, punctuation, emoji, ZWNJ/ZWJ. | Length limit approved (`OQ-TASK-06`, 2026-12-13); remaining validation is current behavior. |
| `description` | Optional string or `null`. Trim surrounding whitespace; empty becomes `null`. Maximum 2,000 Unicode code points. Reject the same forbidden control characters except line breaks, which are allowed in a multi-line description. | Length limit approved (`OQ-TASK-06`, 2026-12-13); remaining validation is current behavior. |
| `status` | Enum `TODO`, `IN_PROGRESS`, `DONE`; default `TODO`. | Approved |
| `priority` | Enum `LOW`, `MEDIUM`, `HIGH`, `URGENT`; default `MEDIUM`. | Approved |
| `dueDate` | `YYYY-MM-DD` or `null`; must be a real Gregorian calendar date. Datetime strings are rejected. | Approved |
| `categoryIds` | Array of UUIDs. Deduplicate before enforcing a maximum of 100 unique IDs. Missing/foreign category → `404 NOT_FOUND`; replacement is atomic; response `categories` and `categoryIds` order by category name ASC, then id ASC. | Approved (`OQ-TASK-07`, 2026-12-13; `OQ-TASK-15` covered) |
| `taskId` | Valid UUID; invalid → `400 VALIDATION_ERROR`; missing/foreign → `404 NOT_FOUND`. Active-only reads/updates return `404` for trashed tasks; DELETE of an owned task already in Trash returns idempotent `204`. | Derived / existing API behavior |
| `q` | Optional; trim; maximum 100 code points; canonicalized before matching; whitespace-only means no filter; non-empty input that canonicalizes to empty returns `400 VALIDATION_ERROR`; `%`/`_` are literal. | Approved (`OQ-TASK-05`, 2026-12-13) |
| `sort` | `dueDate`, `createdAt`, `updatedAt`, or `title`, optionally prefixed with `-`. Omitted sort selects the approved default; explicit `default` and priority tokens are rejected. Descending due-date keeps nulls last. | Approved (`OQ-TASK-03`, 2026-12-13) |
| `page` | Integer ≥ 1, default 1. | Approved (`OQ-TASK-02`, 2026-12-13) |
| `pageSize` | Integer 1–100, default 20. | Approved (`OQ-TASK-02`, 2026-12-13) |
| `today` / `overdue` | Literal `true`/`false`; `true` enables the filter; both cannot be true together. | Approved (`OQ-TASK-04`, 2026-12-12) |
| `dueFrom` / `dueTo` | Optional DATE-only; inclusive; `dueFrom` must not be after `dueTo`; exact `dueDate` cannot be combined with either range bound. | Approved (`OQ-TASK-04`, 2026-12-12) |
| Create/update body and task list/Trash query | Unknown fields are rejected with `400 VALIDATION_ERROR`; PATCH must include at least one writable field. | Approved (`OQ-TASK-16`, 2026-12-13; empty PATCH `OQ-TASK-02`) |

### 5.2 Date Rules

- `dueDate` is a calendar date, not an instant. The server MUST parse it as a date-only value and MUST NOT convert it through a local timezone.
- The API MUST return the same Gregorian `YYYY-MM-DD` value that was stored.
- `today` is computed with the user’s stored IANA timezone, not the server’s local timezone and not the device timezone.
- `overdue` means `due_date < user_today` and excludes `DONE`; `today` means `due_date = user_today` and excludes `DONE`.
- The current UI presents Jalali dates in Persian/RTL and Gregorian dates in English/LTR; both locales use the same Gregorian date-only API/storage value.

### 5.3 Status and Priority Rules

- `TODO` and `IN_PROGRESS` require `completedAt = null`.
- Entering `DONE` when previously not `DONE` sets `completedAt` to the server time.
- A PATCH that keeps `DONE` preserves the existing `completedAt`.
- Leaving `DONE` for `TODO` or `IN_PROGRESS` clears `completedAt`.
- Priority rank is `URGENT > HIGH > MEDIUM > LOW`; the database enum order matches this rank for descending sorts.
- The database CHECK constraint is the final invariant authority.

### 5.4 Business Rules

| ID | Rule | Status |
|---|---|---|
| BR-TASK-01 | A task belongs to exactly one user. Ownership is never transferred. | Approved |
| BR-TASK-02 | A task may have zero or many categories; a category may have zero or many tasks. | Approved |
| BR-TASK-03 | Category assignment is same-user only, enforced by composite foreign keys. | Approved |
| BR-TASK-04 | Replacing `categoryIds` is atomic; a failure leaves the previous assignment set intact. | Approved |
| BR-TASK-05 | Trashed tasks keep their assignments, and restore preserves them. | Approved |
| BR-TASK-06 | Category deletion permanently deletes all assigned active/trashed tasks and all their associations in the same owner-scoped transaction; normal task deletion remains a reversible soft-delete to Trash. | Latest approved category-deletion requirement |
| BR-TASK-07 | A trashed task is invisible to active endpoints; detail/update return `404`, while repeat DELETE for the same owned task returns `204`. Restore is available only while the task still exists in Trash; category deletion permanently removes affected tasks. | Existing API behavior plus latest category-delete requirement |
| BR-TASK-08 | The last write wins between concurrent updates; no ETag/version field exists in the approved schema. | Derived |
| BR-TASK-09 | `completedAt` is never client-writable and is not included in create/update schemas. | Approved |
| BR-TASK-10 | Category summaries are ordered by category name ascending, then id, and `categoryIds` follows the same order for deterministic responses. | Approved (`OQ-TASK-07`; `OQ-TASK-15` covered, 2026-12-13) |
| BR-TASK-11 | A no-op PATCH returns the current task without bumping `updatedAt`. | Approved (`OQ-TASK-02`, 2026-12-13) |
| BR-TASK-12 | Restore preserves the trashed task's existing assignments. A category hard-delete cascade removes the whole assigned task, so that task is no longer restorable. | Derived from approved Trash and category-delete behavior |

---

## 6. User Flows

### 6.1 List, Search, Filter, and Sort

```mermaid
sequenceDiagram
    actor User
    participant App as Expo app
    participant API as Tasks API
    participant DB as PostgreSQL

    User->>App: Open Tasks
    App->>API: GET /api/v1/tasks?page=1&pageSize=20
    API->>DB: SELECT ... WHERE user_id = $1 AND deleted_at IS NULL
    DB-->>API: rows + total
    API-->>App: 200 { items, page, pageSize, total }
    App-->>User: Task list / empty state

    User->>App: Search / filter / sort
    App->>API: GET /api/v1/tasks?...&q=...&status=...
    API-->>App: 200 page
```

### 6.2 Create

1. User opens the create screen.
2. App loads category options for the user; a category failure is shown without blocking the title.
3. App validates title, description length, due date format, and category selection.
4. App submits once, disables the submit control, and shows a pending state.
5. On `201`, the app returns to the list and refreshes.
6. On validation failure, field-level errors are shown. On `404` for categories, the app refreshes options and shows a clear message.

### 6.3 Edit and Completion

1. App loads the active task and its categories.
2. User changes fields and/or `categoryIds`.
3. App sends only changed fields; `categoryIds` is sent as the full replacement set.
4. Status change to `DONE` is reflected by a server-managed `completedAt`; changing away clears it.
5. On success, the app returns to the list and refreshes.

### 6.4 Soft Delete and Trash

1. User chooses Delete on an active task.
2. Confirmation explains that the task moves to Trash and can be restored.
3. App sends `DELETE /tasks/:taskId`; on `204` the row disappears and the list refreshes.
4. Trash lists trashed tasks newest first.
5. Restore sends `POST /trash/tasks/:taskId/restore`; on success the task leaves Trash and reappears in active lists.

### 6.5 Empty and Error States

- No tasks: success empty state with a create action.
- No search/filter results: distinct empty state with a clear-filters action.
- Initial load failure: error state with retry.
- Refresh failure with existing rows: keep rows and surface a non-blocking error.
- Pagination failure: keep rows and offer retry for the next page.

---

## 7. API Requirements

### 7.1 Global Conventions

- Base `/api/v1`; JSON; Bearer access token on every Task endpoint.
- Error envelope: `{ "error": { "code", "message", "details"? } }`.
- Timestamps ISO 8601; `dueDate` DATE-only; enums uppercase.
- No endpoint returns `user_id`, search keys, or token material.
- Ownership failures map to `404 NOT_FOUND`.

### 7.2 Endpoint Summary

| Method | Path | Request | Success |
|---|---|---|---|
| GET | `/tasks` | Query filters + pagination | `200 { items, page, pageSize, total }` |
| POST | `/tasks` | `{ title, description?, status?, priority?, dueDate?, categoryIds? }` | `201 Task` |
| GET | `/tasks/:taskId` | — | `200 Task` |
| PATCH | `/tasks/:taskId` | Partial writable fields | `200 Task` |
| DELETE | `/tasks/:taskId` | — | `204` |
| GET | `/trash/tasks` | `page`, `pageSize` | `200 { items, page, pageSize, total }` |
| POST | `/trash/tasks/:taskId/restore` | — | `200 Task` |

### 7.3 Task Representation (`OQ-TASK-02` approved)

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

### 7.4 List Contract (`OQ-TASK-02`–`-05`, `-16` approved)

Query parameters: `status`, `priority`, `categoryId`, `dueDate`, `dueFrom`, `dueTo`, `today`, `overdue`, `q`, `sort`, `page`, `pageSize`.

Rules:

- Only active tasks are returned; all compatible supplied filters combine with AND.
- `dueDate` cannot be combined with `dueFrom`/`dueTo`; `dueFrom`/`dueTo` are inclusive and ordered; `today=true` and `overdue=true` are mutually exclusive. Today and overdue use the user’s stored timezone and exclude `DONE` (`OQ-TASK-04`, approved 2026-12-12).
- Omitted `sort` selects `priority DESC, dueDate ASC NULLS LAST, createdAt DESC, id DESC`. Explicit sort tokens are `dueDate`, `createdAt`, `updatedAt`, or `title`, optionally prefixed with `-`; `default` and priority tokens are rejected. Descending due-date keeps nulls last (`OQ-TASK-03`, approved 2026-12-13).
- Whitespace-only `q` means no filter. Non-empty input that canonicalizes to empty returns `400 VALIDATION_ERROR`. Other search input is a literal canonical substring over title and description; `%` and `_` are literal (`OQ-TASK-05`, approved 2026-12-13).
- `page` defaults to 1; `pageSize` defaults to 20 and has a maximum of 100. List and Trash responses use `{ items, page, pageSize, total }`; `total` counts matching rows, not page length (`OQ-TASK-02`, approved 2026-12-13).
- Invalid enum, UUID, date, range, page, pageSize, sort, or unknown query field returns `400 VALIDATION_ERROR`. Empty results still return `200` with an empty `items` array.

Trash list accepts only `page` and `pageSize`; unknown query fields return `400 VALIDATION_ERROR`. It returns trashed rows ordered by `deletedAt DESC, id DESC`.

### 7.5 Create/Update Validation and Errors

| Condition | Response |
|---|---|
| Missing/invalid token | `401 UNAUTHORIZED` |
| Invalid body/query/params/UUID/date/enum/page; non-empty canonical-empty search | `400 VALIDATION_ERROR` with optional `details.issues` |
| Unknown task body, query, or parameter field | `400 VALIDATION_ERROR` (strict schemas; `OQ-TASK-16`) |
| Empty PATCH body | `400 VALIDATION_ERROR`; a no-op PATCH returns the current resource without changing `updatedAt` (`OQ-TASK-02`) |
| Task missing, foreign, or trashed (where active required) | `404 NOT_FOUND` |
| Task not trashed on restore | `404 NOT_FOUND` |
| Any `categoryIds` entry missing/foreign | `404 NOT_FOUND` |
| Unexpected failure | `500 INTERNAL_SERVER_ERROR` |

---

## 8. Data Requirements

### 8.1 Enums and Tables (Approved main spec §1.1, §1.6, §1.7)

- `task_status`: `TODO`, `IN_PROGRESS`, `DONE`.
- `task_priority`: `LOW`, `MEDIUM`, `HIGH`, `URGENT`.
- `tasks`: `id`, `user_id`, `title`, `description`, `status`, `priority`, `completed_at`, `due_date`, `search_key`, `created_at`, `updated_at`, `deleted_at`.
- `task_categories`: `task_id`, `category_id`, `user_id`, `created_at`.

### 8.2 Constraints and Indexes

- `tasks PRIMARY KEY (id)`, `UNIQUE (id, user_id)`, `FK user_id → users(id) ON DELETE CASCADE`.
- `CHECK ((status = 'DONE' AND completed_at IS NOT NULL) OR (status <> 'DONE' AND completed_at IS NULL))`.
- Indexes: `(user_id, deleted_at, created_at DESC)`, `(user_id, deleted_at, due_date)`, `(user_id, deleted_at, status)`, `(user_id, deleted_at, priority)`, canonical search index.
- `task_categories PRIMARY KEY (task_id, category_id)`.
- `FK (task_id, user_id) → tasks(id, user_id) ON DELETE CASCADE`.
- `FK (category_id, user_id) → categories(id, user_id) ON DELETE CASCADE`.
- Indexes: `(category_id, task_id)`, `(user_id, task_id)`.

### 8.3 Search Key

`tasks.search_key` is maintained by a database trigger using `app_canonicalize_text(title + ' ' + coalesce(description, ''))`. Clients never write it. Query input is canonicalized by the same function. The migration creates a trigram GIN index so substring search is indexed.

### 8.4 Migration Order

1. Create `task_status` and `task_priority`.
2. Create `tasks` with FKs, CHECK, and indexes.
3. Create the search-key function, trigger, and index.
4. Create `task_categories` with both composite FKs and indexes.

The migration is additive and does not alter or drop Category or Authentication data.

---

## 9. Error Scenarios and Expected Behavior

| Scenario | Expected |
|---|---|
| No token / invalid token | `401 UNAUTHORIZED` |
| Non-UUID task/category id | `400 VALIDATION_ERROR` |
| Invalid date (`2026-02-30`, datetime) | `400 VALIDATION_ERROR` |
| `dueFrom > dueTo` | `400 VALIDATION_ERROR` |
| `today=true` with `overdue=true` | `400 VALIDATION_ERROR` |
| `dueDate` with `dueFrom`/`dueTo` | `400 VALIDATION_ERROR` |
| Foreign/nonexistent task | `404 NOT_FOUND`, no data |
| Foreign/nonexistent category in `categoryIds` | `404 NOT_FOUND`, atomic rollback |
| Category owned by another user | `404 NOT_FOUND`, no disclosure |
| Empty PATCH | `400 VALIDATION_ERROR` |
| Repeat delete of an owned task already in Trash | `204` idempotent success; preserves the existing `deletedAt` and assignments |
| Restore active task | `404 NOT_FOUND` |
| Search with only removed characters | Empty canonical query → no filter or empty result consistently; implementation returns no filter for whitespace-only input and an empty page when the canonical result is empty and input was non-empty. |
| Database/unknown failure | `500 INTERNAL_SERVER_ERROR`, no internals |

Error messages MUST never include SQL, stack traces, tokens, other users’ data, or the internal search key.

---

## 10. Acceptance Criteria

### 10.1 Authentication and Ownership

| ID | Criterion |
|---|---|
| AC-TASK-AUTH-01 | Every endpoint returns `401 UNAUTHORIZED` without a valid bearer token. |
| AC-TASK-AUTH-02 | User B cannot read, update, delete, or restore User A’s task; each attempt returns `404 NOT_FOUND`. |
| AC-TASK-OWN-01 | List and Trash never include another user’s rows. |
| AC-TASK-OWN-02 | `categoryId` filter and `categoryIds` writes cannot reference another user’s category. |
| AC-TASK-OWN-03 | `categoryIds` containing a foreign or missing category returns `404` and leaves all task data unchanged. |
| AC-TASK-OWN-04 | Cross-user assignment is impossible at the database level through composite FKs. |
| AC-TASK-OWN-05 | Responses contain no `user_id`, `search_key`, token, or internal detail. |

### 10.2 Create

| ID | Criterion |
|---|---|
| AC-TASK-CREATE-01 | A valid create returns `201`, defaults `TODO`/`MEDIUM`/`[]`, and round-trips title, description, due date, and categories. |
| AC-TASK-CREATE-02 | Missing/blank/invalid title, title over 120 code points, or description over 2,000 code points returns `400`; unknown request fields return `400 VALIDATION_ERROR` and are never written. |
| AC-TASK-CREATE-03 | `categoryIds` are persisted atomically and returned as embedded summaries. |
| AC-TASK-CREATE-04 | Creating with `status=DONE` sets a server-managed `completedAt`. |
| AC-TASK-CREATE-05 | A failed category validation creates neither the task nor assignments. |
| AC-TASK-CREATE-06 | No active-task quota blocks create or restore after the user exceeds 10,000 active tasks; task mutation routes apply no task-specific rate limiter. |

### 10.3 List, Search, Filter, Sort

| ID | Criterion |
|---|---|
| AC-TASK-LIST-01 | Only active owned tasks appear in default order `priority DESC, dueDate ASC NULLS LAST, createdAt DESC, id DESC`. |
| AC-TASK-LIST-02 | Pagination returns correct `total`, page, and pageSize with no duplicates/omissions. |
| AC-TASK-LIST-03 | `q` matches canonicalized title/description variants and treats `%`/`_` literally; whitespace-only input is unfiltered; non-empty canonical-empty input returns `400 VALIDATION_ERROR`. |
| AC-TASK-LIST-04 | Status, priority, category, due-date, and date-range filters combine correctly. |
| AC-TASK-LIST-05 | `today` and `overdue` use the user’s stored timezone and exclude `DONE`. |
| AC-TASK-LIST-06 | Supported sorts are `dueDate`, `createdAt`, `updatedAt`, or `title` with optional `-`; omitted sort uses the approved default; explicit `default`/priority tokens return `400`; descending due-date keeps nulls last. |
| AC-TASK-LIST-07 | Empty results return `200` with `total = 0`. |
| AC-TASK-LIST-08 | Unknown query fields on task list or Trash return `400 VALIDATION_ERROR`; pagination defaults to page 1 and pageSize 20, maximum 100. |

### 10.4 Detail and Update

| ID | Criterion |
|---|---|
| AC-TASK-UPDATE-01 | Detail returns an active owned task; missing/foreign/trashed returns `404`. |
| AC-TASK-UPDATE-02 | Entering `DONE` sets `completedAt`; staying `DONE` preserves it; leaving `DONE` clears it. |
| AC-TASK-UPDATE-03 | Clients cannot write `completedAt`; supplying it or any other unknown update field returns `400 VALIDATION_ERROR`. |
| AC-TASK-UPDATE-04 | `categoryIds` replacement is atomic; `[]` clears assignments; duplicates are deduplicated before the 100-unique-ID maximum; missing/foreign IDs return `404`; response categories are ordered by name then id. |
| AC-TASK-UPDATE-05 | Clearing `dueDate`/`description` with `null` works; empty PATCH returns `400`. |
| AC-TASK-UPDATE-06 | A successful changed update bumps `updatedAt`; a no-op returns the current resource without changing `updatedAt`. |

### 10.5 Delete, Trash, Restore

| ID | Criterion |
|---|---|
| AC-TASK-DELETE-01 | Delete returns `204`, sets `deletedAt`, hides the task, and preserves assignments. |
| AC-TASK-DELETE-02 | Deleting a missing/foreign task returns `404`; repeating DELETE for an owned trashed task returns idempotent `204`. |
| AC-TASK-TRASH-01 | Trash lists only trashed owned tasks, `deletedAt DESC`, paginated. |
| AC-TASK-TRASH-02 | Restore returns `200`, clears `deletedAt`, bumps `updatedAt`, and preserves assignments. |
| AC-TASK-TRASH-03 | Restoring a non-trashed/foreign/missing task returns `404`. |
| AC-TASK-TRASH-04 | Deleting a category permanently deletes every assigned active or trashed task and each affected task's full set of category associations, atomically with the category. |

### 10.6 Frontend and UX

| ID | Criterion |
|---|---|
| AC-TASK-UI-01 | List shows loading, empty, no-results, error+retry, refreshing, and populated states. |
| AC-TASK-UI-02 | Create/edit shows field validation, submit pending state, duplicate-submit prevention, and server errors. |
| AC-TASK-UI-03 | Delete confirmation explains Trash/restore; Trash offers restore. |
| AC-TASK-UI-04 | Persian RTL is default; English LTR works; layouts mirror correctly. |
| AC-TASK-UI-05 | The current date picker presents Jalali dates in Persian RTL and Gregorian dates in English LTR; selecting a date sends the equivalent Gregorian `YYYY-MM-DD` without timestamp/timezone shifting. Product-choice status remains under `OQ-TASK-11`. |
| AC-TASK-UI-06 | Controls meet accessible label/role/state/touch-target requirements and do not rely on color alone. |
| AC-TASK-UI-07 | Lists are virtualized and rows use stable keys/callbacks. |
| AC-TASK-UI-08 | Stale requests are cancelled/ignored and errors never leak internals. |

---

## 11. Dependencies

- Feature 01 Authentication: middleware, `requestWithAuth`, token refresh, error envelope, and session-expiry behavior.
- Feature 02 Categories: `categories` table, `UNIQUE (id, user_id)`, and the approved canonicalization function.
- PostgreSQL 13+ for `normalize(..., NFKC)`; `pg_trgm` extension for the canonical search index.
- Prisma, Express, Zod, React Native/Expo Router, and the existing i18n/theme layers.

### 11.1 Explicit Non-Dependencies

- No shared frontend/backend package.
- No new npm dependency for Tasks.
- No new external service, queue, cache, or scheduler.
- No dashboard endpoint in this slice.
- No changes to the Authentication contract.

---

## 12. Edge Cases

| Case | Behavior |
|---|---|
| Title with only whitespace or only canonicalized-away characters | `400` (trimmed title must be non-empty; visible characters required). |
| Description with only whitespace | Stored as `null`. |
| Due date `2024-02-29` | Valid; `2026-02-29` invalid. |
| User changes timezone between requests | Today/overdue recalculate per request using the stored timezone. |
| Task due today and status `DONE` | Excluded from `today`/`overdue`; visible in unfiltered lists. |
| Category deleted while task is trashed | The category transaction permanently deletes the assigned task and its associations; restore then returns `404`. |
| `categoryIds` duplicate entries | Deduplicated; no error. |
| `categoryIds` order differs | Response order is canonical (category name, id). |
| Task deleted twice | Second DELETE for the same owned task returns `204`; no further data change occurs. |
| Restore twice | Second restore `404`. |
| PATCH `status=DONE` twice | `completedAt` from the first transition preserved. |
| PATCH `title` to same value | No-op response; `updatedAt` unchanged. |
| Search input `%` or `_` | Literal match only. |
| Page beyond last page | `200` with empty `items`, requested page, and correct `total`. |
| Two users use the same title/category names | Allowed; ownership scopes isolation. |
| Concurrent updates | Last write wins; DB invariant still holds. |
| Cross-user category in `categoryIds` | `404`, transaction rollback. |

---

## 13. Out of Scope

See §1.4 and §2.2. In particular, this feature does not implement Dashboard, permanent delete, recurring tasks, notification preferences/inbox/delivery policy, attachments, collaboration, offline queues, bulk actions, or any category/auth redesign. Task-bound local reminder synchronization is a cross-feature integration documented in main specification §4.1; remote push delivery is not implemented.

---

## 14. Open Questions and Decisions

Seven OQ items remain open or deferred. Approved decisions and scope exclusions are recorded in `product-decisions.md` and reflected in this specification; remaining recommendations are marked **PROVISIONAL — NOT PRODUCT OWNER APPROVED**.

| OQ | Topic | Status |
|---|---|---|
| `OQ-TASK-01` | Confirm Tasks as Feature 03 and order after Categories | Open |
| `OQ-TASK-02` | Response envelope, statuses, page-based pagination, no-op semantics | Approved, 2026-12-13 |
| `OQ-TASK-03` | `sort` token semantics | Approved, 2026-12-13 |
| `OQ-TASK-04` | Date-filter combinations and today/overdue pending-only semantics | Approved, 2026-12-12 |
| `OQ-TASK-05` | Search scope/index and empty canonical query | Approved, 2026-12-13 |
| `OQ-TASK-06` | Title/description limits and normalization | Length limits approved; existing normalization retained |
| `OQ-TASK-07` | `categoryIds` validation, duplicates, maximum, error mapping | Approved, 2026-12-13 |
| `OQ-TASK-08` | Trash UX and delete/restore idempotency | Open |
| `OQ-TASK-09` | Navigation entry and screen placement | Open |
| `OQ-TASK-10` | Quick status toggle vs form-only status | Open |
| `OQ-TASK-11` | Due-date input/display and Jalali behavior | Open (current implementation uses a localized calendar picker; product choice remains to be recorded) |
| `OQ-TASK-12` | Whether `completedAt` is displayed | Deferred |
| `OQ-TASK-13` | Offline/caching/optimistic updates | Deferred |
| `OQ-TASK-14` | Task caps/rate limiting | Out of scope: no task quota or task-specific mutation rate limiting |
| `OQ-TASK-15` | Category summary ordering | Covered by `OQ-TASK-07` approval, 2026-12-13 |
| `OQ-TASK-16` | Unknown-field policy alignment with Authentication `OQ-22` | Approved, 2026-12-13 |

---

## 15. Traceability to the Approved Specification

| Approved source | Implemented here |
|---|---|
| §0 locked decisions (Jalali display, DATE-only due dates, user timezone, Trash/restore) | `FR-TASK-017`, `FR-TASK-030`–`036`, `FR-TASK-046`, §5.2, §6.4, AC-TASK-UI-05 |
| §1.1 enums | §8.1 |
| §1.6 `tasks` | §8.1–8.2 |
| §1.7 `task_categories` | §8.1–8.2, BR-TASK-03–06 |
| §2.4 endpoints and response | §7.2–7.5 |
| §2.7 error codes/envelope | §7.5, §9 |
| §3 canonicalization/search | FR-TASK-018, §8.3 |
| §4.1 task behavior | §5, §6, §10 |
| §4.2 category deletion guarantee | BR-TASK-06, AC-TASK-TRASH-04 |

---

## 16. Consistency Verification and Change Control

### 16.1 Checks Performed

- Feature 03 identified from the main specification and the Feature 02 sequencing note as Tasks, not invented.
- Endpoint paths, enum values, defaults, sort order, date semantics, Trash behavior, and response fields match main spec §2.4 and §4.1.
- Category integration matches the `task_categories` contract reserved by Feature 02.
- Provisional choices are explicitly separated from approved behavior.
- Acceptance criteria are testable and map to planned backend/frontend tests.

### 16.2 Unresolved Items

- Product Owner decisions for `OQ-TASK-01`, `-08` through `-13` remain open or deferred as listed in §14.
- `OQ-TASK-11` remains open: the current implementation uses a localized calendar picker (Jalali/RTL in Persian and Gregorian/LTR in English) and serializes selections as Gregorian date-only strings. This current UI behavior is not recorded as a separate Product Owner decision.
- Whether Trash should eventually auto-expire or support permanent delete; permanent task deletion remains out of scope.
- Page-based pagination is the approved Feature 03 contract; revisit cursor pagination only as a future scale concern, not as an open Feature 03 decision.
- Task quotas and task-specific mutation rate limiting remain out of scope (`OQ-TASK-14`).

### 16.3 Change Control

Any change to endpoint paths, statuses, request/response fields, error codes, date semantics, or Trash behavior requires Product Owner approval and an update to the main specification first. Engineering-only changes that preserve the external contract may update `technical-design.md` directly.
