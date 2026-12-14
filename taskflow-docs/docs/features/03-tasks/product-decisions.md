# Tasks — Product Decision Brief

| Field | Value |
|---|---|
| Feature | `03-tasks` |
| Status | **7 Product Owner approvals cover 8 OQ items; 7 questions remain open; task quotas and task-specific mutation rate limiting are out of scope** |
| Source of truth | [`docs/specification.md`](../../specification.md) |
| Feature requirements | [`specification.md`](specification.md) |
| Architecture context | [`docs/architecture/system-architecture.md`](../../architecture/system-architecture.md) |
| Dependencies | [`02-categories/product-decisions.md`](../02-categories/product-decisions.md), [`01-authentication/product-decisions.md`](../01-authentication/product-decisions.md) |
| Decision owner | Product Owner |
| Technical design | [`technical-design.md`](technical-design.md) |
| Purpose | Record the unresolved contract/UX questions for Tasks and the provisional choices used to deliver Feature 03 |

> **Authority notice.** The main specification remains the source of truth. Approved Task behavior in `docs/specification.md` §1.6–§1.7, §2.4, §3, §4.1, and §5 is preserved and is not reopened here. Decisions recorded in the Decision Log (`§7`) are authoritative only when the Product Owner signs them.

> **Decision status.** The Product Owner approved `OQ-TASK-02`, `-03`, `-05`, `-06`, `-07`, and `-16` on 2026-12-13; `OQ-TASK-04` was approved on 2026-12-12. Those decisions are recorded in `§7` and reflected in the feature specification and technical design. Other recommendations remain **PROVISIONAL — NOT PRODUCT OWNER APPROVED** unless explicitly marked out of scope. Task creation/restoration quotas and task-specific mutation rate limiting are out of scope for Feature 03.

---

## 0. How to use this brief

### 0.1 Decision states

| State | Meaning |
|---|---|
| **Open** | No explicit Product Owner decision exists. Seven questions remain open; OQ-TASK-15 is covered by the OQ-TASK-07 category-response-order selection, and OQ-TASK-14 is out of scope. See the dashboard and `§7`. |
| **Decided** | The Product Owner has recorded an explicit decision, date, and rationale in `§7`. |
| **Provisional** | A recommendation was implemented to unblock Feature 03. It is not approved and must be confirmed or revised. |
| **Out of scope** | Feature 03 does not implement task quotas or task-specific mutation rate limiting; broader abuse controls are project-wide concerns. |

### 0.2 Priority legend

| Label | Meaning |
|---|---|
| **Blocking (P0)** | Endpoint contract, validation, query design, or tests cannot be finalized without a decision. |
| **Important (P1)** | Development can proceed, but UX/behavior cannot be called complete without a decision. |
| **Deferred (P2)** | May remain as documented provisional behavior until production hardening. |

### 0.3 Rules for recording a decision

1. State the chosen option or an explicitly modified option.
2. State the rationale.
3. Name affected documents.
4. Flag any change to an error code, status, request field, or response field for main-specification review.
5. Do not treat a recommendation or provisional implementation as Product Owner approval.

---

## 1. Executive summary

The main specification fixes the Task data model, endpoints, response fields, status/`completedAt` invariant, priority ordering, DATE-only due dates, Trash behavior, and category assignment. It does **not** fix several details needed to build and test the slice:

- the list/Trash response envelope and pagination style (the main spec names `page`/`pageSize`);
- `sort` token semantics;
- how `today`/`overdue` combine with other filters and `DONE`;
- search scope and index behavior;
- title/description limits;
- `categoryIds` limits, duplicates, and error mapping;
- delete/restore idempotency and Trash UX;
- navigation, quick status toggling, due-date input, `completedAt` display, offline behavior, caps, category ordering, and unknown-field handling.

The Product Owner has now approved the current implementation choices for response/pagination and write statuses (`OQ-TASK-02`), sort tokens (`-03`), search canonical-empty behavior (`-05`), title/description length caps (`-06`), category-ID replacement (`-07`), and strict unknown-field rejection (`-16`); the date-filter semantics in `-04` were approved earlier. Remaining recommendations continue to be provisional. The implementation reuses the existing error envelope, authentication helper, category API, i18n/theme system, and PostgreSQL canonicalization. No new runtime dependency, shared package, external service, or unrelated redesign was introduced.

### 1.1 Approved decisions that are **not** open

- Task fields and schema (main spec §1.6).
- `task_categories` schema, composite FKs, and cascade rules (main spec §1.7).
- Endpoint paths and response fields (main spec §2.4).
- `task_status` and `task_priority` enums; defaults `TODO`/`MEDIUM`.
- Status/`completedAt` invariant; `completedAt` is not client-writable.
- Priority rank and default active sort `priority DESC, dueDate ASC NULLS LAST, createdAt DESC`.
- Trash default sort `deletedAt DESC`; restore preserves assignments.
- DATE-only `dueDate`; today/overdue use the user’s stored IANA timezone.
- Ownership failures map to `404 NOT_FOUND`; error envelope is `{ error: { code, message, details? } }`.
- Normal task DELETE soft-deletes active tasks to Trash; a repeated DELETE for the same owned trashed task is idempotent `204`. Category DELETE is separately approved to permanently delete all assigned active/trashed tasks and their associations transactionally.
- Persian default RTL, English LTR, Jalali/Gregorian localized date selection in the current implementation, Gregorian API/storage; `OQ-TASK-11` remains open until the Product Owner records the input choice.
- Task reminder preferences, local scheduling, and the in-app inbox are cross-feature Notifications behavior defined in main specification §4.1. Core Task CRUD does not define delivery policy or remote push; its client integration synchronizes reminders after successful writes/restores and cancels on soft delete.
- No `users.locale`, no shared package, HTTP JSON only.

---

## 2. Decision dashboard

| OQ | Topic | Priority | Current choice / scope | PO decision |
|---|---|---|---|---|
| `OQ-TASK-01` | Confirm Tasks as Feature 03 and order after Categories | Important | Tasks 03; implemented after Categories | — |
| `OQ-TASK-02` | Response envelope, statuses, page pagination, no-op semantics | **Blocking** | `{items,page,pageSize,total}`; page 1/pageSize 20 (max 100); current create/GET/PATCH/restore/delete statuses; empty PATCH `400`; no-op PATCH returns current resource | Approved: retain current behavior, 2026-12-13 |
| `OQ-TASK-03` | `sort` token semantics | **Blocking** | `dueDate`, `createdAt`, `updatedAt`, `title` with optional `-`; omitted sort uses approved default; explicit `default`/priority sorts rejected; descending dueDate keeps nulls last | Approved: retain current behavior, 2026-12-13 |
| `OQ-TASK-04` | Date-filter combinations; today/overdue and DONE | **Blocking** | today/overdue exclude DONE; contradictory date filters → `400` | Approved: Feature 03 §7.4 semantics, 2026-12-12 |
| `OQ-TASK-05` | Search scope, index, empty canonical query | **Blocking** | Canonical substring over title+description; trigram GIN; whitespace-only = no filter; non-empty canonical-empty query → `400 VALIDATION_ERROR` | Approved: retain current search behavior except canonical-empty is validation error, 2026-12-13 |
| `OQ-TASK-06` | Title/description limits and normalization | **Blocking** | Keep current 120-code-point title and 2,000-code-point description limits | Approved: retain current length limits, 2026-12-13 |
| `OQ-TASK-07` | `categoryIds` validation, duplicates, max, errors | **Blocking** | Deduplicate before max 100; same-owner atomic replacement; missing/foreign → `404`; summaries name then id | Approved: retain current behavior, 2026-12-13 |
| `OQ-TASK-08` | Trash UX and delete/restore idempotency | Important | Confirm delete; Trash+restore; repeated DELETE of an owned trashed task → `204`; repeated restore → `404` | Existing tests/contracts fix repeat-delete behavior; restore behavior remains as recorded below. |
| `OQ-TASK-09` | Navigation and screen placement | Important | Home card → Tasks stack + Trash screen | — |
| `OQ-TASK-10` | Quick status toggle vs form-only | Important | Status edited in form; no optimistic quick toggle in MVP | — |
| `OQ-TASK-11` | Due-date input/display and Jalali | Important | Current implementation uses a localized picker (Jalali/RTL in Persian, Gregorian/LTR in English) and serializes Gregorian `YYYY-MM-DD`; explicit product selection remains unrecorded | — |
| `OQ-TASK-12` | Display `completedAt` | Deferred | Read-only display of completion state; no separate timestamp card | — |
| `OQ-TASK-13` | Offline/caching/optimistic updates | Deferred | Online-only; refetch on focus; no optimistic mutations | — |
| `OQ-TASK-14` | Task caps/rate limiting | Out of scope | No task quota on create/restore; no task-specific mutation rate limiter. Broader abuse controls remain project-wide. | Feature scope; no separate PO decision recorded |
| `OQ-TASK-15` | Category summary ordering | Decided via `OQ-TASK-07` | Category summaries and `categoryIds` are name ASC, then id ASC | Included in OQ-TASK-07 approval, 2026-12-13 |
| `OQ-TASK-16` | Unknown-field policy | Deferred | Reject unknown fields with strict schema validation; never mass-assign | Approved: strict rejection, 2026-12-13 |

---

## 3. Dependency map

| Dependency | Effect |
|---|---|
| `OQ-TASK-02` → `03`, `04`, `05` | Pagination/envelope shape constrains query tests and frontend hooks. |
| `OQ-TASK-03` → `02` | Sort tokens must be expressible in the list contract and client controls. |
| `OQ-TASK-04` → `03` | Date filters interact with default ordering and `DONE` exclusion. |
| `OQ-TASK-05` → `06` | Search scope depends on which fields are validated and stored. |
| `OQ-TASK-07` → `02` | Category validation determines rollback behavior and error status. |
| `OQ-TASK-08` → `009` | Trash UX and navigation are designed together. |
| `OQ-TASK-09` → `10`, `11` | Screen structure constrains quick actions and date input. |
| `OQ-TASK-11` → `08` | Jalali display affects row rendering and restore/list copy. |
| `OQ-TASK-13` → `09` | Offline/optimistic choices affect hook/state architecture. |
| `OQ-TASK-16` → all writes | Unknown-field handling must not conflict with Authentication `OQ-22`. |

---

## 4. Priority decisions

### OQ-TASK-01 — Confirm Tasks as Feature 03 and order after Categories

- **Question:** Is Tasks the third feature, after Authentication and Categories?
- **Recommendation (provisional):** Yes. Tasks is Feature 03.
- **Rationale:** The main specification defines Task endpoints and references `categoryIds` and `task_categories`. Feature 02 explicitly reserved `task_categories` for Tasks because it references `tasks`. Implementing Tasks before Categories would require placeholders or a later contract change.
- **Alternatives considered:** Dashboard before Tasks (rejected: Dashboard depends on Task formulas); Trash as a separate feature (rejected: Trash is part of the Task contract).
- **Risk if changed:** Folder numbering, docs links, migration order, and tests must change.

### OQ-TASK-02 — Response envelope, statuses, pagination, and no-op semantics

- **Question:** What does a list response look like, which statuses are returned, and how are no-op writes handled?
- **Approved selection (Product Owner, 2026-12-13):** Retain the current contract: direct Task resource for create/detail/update/restore; list and Trash return `{ items, page, pageSize, total }`; page defaults to 1 and pageSize defaults to 20 (maximum 100); create returns `201`, task and Trash list/detail GETs return `200`, PATCH and restore return `200`, and DELETE returns `204`; empty PATCH returns `400 VALIDATION_ERROR`; no-op PATCH returns the current resource without changing `updatedAt`.
- **Rationale:** Preserve the established response contract and predictable page-based pagination. The current status behavior is consistent across the API and already exercised by tests.
- **Risk:** Large offsets degrade with scale; cursor pagination may be required later.
- **Scope note:** This selection covers the listed create/GET/PATCH/restore/delete statuses and PATCH semantics; it does not decide repeated-restore idempotency, which remains tracked under `OQ-TASK-08`.

### OQ-TASK-03 — `sort` token semantics

- **Question:** How does `sort` select an order?
- **Approved selection (Product Owner, 2026-12-13):** Keep the current tokens: `dueDate`, `createdAt`, `updatedAt`, and `title`, each optionally prefixed with `-`. Omitting `sort` selects the approved default ordering. Explicit `default`, `priority`, and `-priority` sort values remain rejected. Descending due-date ordering keeps null due dates last; all orders retain the deterministic `id DESC` tie-breaker.
- **Rationale:** Preserve the supported API and current UI sort choices while keeping the approved default priority ordering available when `sort` is omitted.
- **Risk:** Priority is not an explicit user-selectable sort token; adding one requires a later product decision.

### OQ-TASK-04 — Date filters and today/overdue semantics

- **Question:** How do `dueDate`, `dueFrom`, `dueTo`, `today`, and `overdue` combine, and do they include `DONE`?
- **Approved selection (Product Owner, 2026-12-12; Feature 03 §7.4):**
  - All compatible filters combine with AND.
  - `today=true` → `dueDate = user-local today` and status `TODO|IN_PROGRESS`.
  - `overdue=true` → `dueDate < user-local today` and status `TODO|IN_PROGRESS`.
  - `today=true` and `overdue=true` together → `400`.
  - `dueDate` cannot combine with `dueFrom` or `dueTo` → `400`.
  - `dueFrom <= dueTo`, inclusive.
- **Rationale:** Matches Dashboard’s pending/today/overdue semantics in main spec §5 and avoids contradictory filters.
- **Risk:** Users may want completed tasks in today/overdue history; a later `includeDone` flag could be added.

### OQ-TASK-05 — Search scope, index, and empty canonical query

- **Question:** Which fields does `q` search, how is it indexed, and what happens when canonicalization empties the query?
- **Approved selection (Product Owner, 2026-12-13):** Search canonicalized title + description using `app_canonicalize_text`, with literal `%`/`_` substring matching and the existing `pg_trgm` GIN index. Whitespace-only input means no filter. Non-empty input that canonicalizes to empty returns `400 VALIDATION_ERROR`.
- **Rationale:** Reuses the approved canonicalization function and existing index while distinguishing an intentionally blank search from input that contains no searchable characters.
- **Alternatives:** `ILIKE` without an index (simpler, slower); FTS (Persian stemming limited).
- **Risk:** Adds the `pg_trgm` extension dependency; migration documents it explicitly. Production image must permit extensions.

### OQ-TASK-06 — Title/description limits and normalization

- **Question:** What are the maximum lengths and normalization rules?
- **Approved selection (Product Owner, 2026-12-13):** Keep the current limits: a required title of at most 120 Unicode code points and an optional description of at most 2,000 Unicode code points. The existing trimming, empty-description, Unicode, and control-character handling remains as documented in the feature specification; this decision does not add new normalization rules.
- **Rationale:** Retain the current input bounds and avoid an unrequested limit change.
- **Risk:** Longer task text requires a later explicit decision if product needs change.

### OQ-TASK-07 — `categoryIds` validation, duplicates, maximum, and errors

- **Question:** How are category IDs validated and what happens on failure?
- **Approved selection (Product Owner, 2026-12-13):** Deduplicate submitted UUIDs before enforcing the maximum of 100 unique IDs. Every ID must belong to the authenticated user; missing or foreign categories return `404 NOT_FOUND`. Create/update category assignment is validated and replaced atomically. Task response categories are ordered by name ASC, then id ASC, with `categoryIds` in the same order.
- **Rationale:** Composite FKs guarantee same-user assignment at the database level; `404` avoids existence disclosure and atomic replacement avoids partial updates.
- **Risk:** The 100-unique-category limit is a product constraint; revisit only with an explicit decision.

### OQ-TASK-08 — Trash UX and delete/restore idempotency

- **Question:** How do delete and restore behave, and what does the UI explain?
- **Current behavior:** Normal task DELETE requires confirmation in the UI, sets `deletedAt` and returns `204`; repeated DELETE for the same owned task already in Trash also returns idempotent `204` and preserves assignments. Missing/foreign tasks return `404`. Restore returns `200` and preserves the task's remaining assignments; restoring an active/missing/foreign task returns `404`.
- **Permanent deletion distinction:** There is no standalone task-permanent-delete endpoint. Category DELETE is an explicit exception that transactionally hard-deletes all tasks assigned to the category, active or trashed, and all their associations.
- **Rationale:** Normal Trash remains reversible; category deletion's consequences are disclosed through an exact count, read-only preview, and explicit permanent-delete warning.
- **Status:** Supersedes the earlier proposal that a repeated task DELETE returns `404`; implementation and regression tests assert `204`.

### OQ-TASK-09 — Navigation and screen placement

- **Question:** Where do Tasks live in the app?
- **Recommendation (provisional):** Home card → `/(app)/tasks` list, `/(app)/tasks/new`, `/(app)/tasks/[taskId]`, and `/(app)/tasks/trash`.
- **Rationale:** Mirrors the Categories stack and keeps authenticated screens in the existing `(app)` group.
- **Risk:** Tab navigation may be preferable once Dashboard is added.

### OQ-TASK-10 — Quick status toggle vs form-only

- **Question:** Can the list mark a task done directly?
- **Recommendation (provisional):** Status is edited in the form. No optimistic quick toggle in the MVP.
- **Rationale:** Avoids accidental completion and complex per-row mutation state; keeps `completedAt` handling behind one validated path.
- **Risk:** Completing a task takes more taps than users may expect.

### OQ-TASK-11 — Due-date input/display and Jalali

- **Question:** How does the user enter and see due dates?
- **Current implementation (provisional):** The task form uses a locale-specific calendar picker: Persian (`fa`) presents Jalali dates in RTL; English (`en`) presents Gregorian dates in LTR. The clear control remains available, and selections serialize to Gregorian `YYYY-MM-DD` without adding a time component. This current UI replaces the earlier provisional ISO text input; it does not change the approved DATE-only API/storage contract.
- **Product decision status:** Open. The implementation is verified by frontend tests, but the Product Owner has not recorded an explicit input-choice decision in `§7`.
- **Rationale:** Localized calendar selection removes the need for users to manually enter Gregorian ISO dates while preserving the backend date-only contract.
- **Risk:** Native-device visual behavior, safe-area behavior, and platform-specific calendar behavior have not been device-verified; user expectations for locale-specific calendar behavior still require product confirmation.

### OQ-TASK-12 — Display `completedAt`

- **Question:** Should the UI show the exact completion timestamp?
- **Recommendation (provisional):** Show completion state (`DONE`) and status badge; do not add a separate completion timestamp card in the MVP.
- **Rationale:** The value remains in the API for future Dashboard/history use; extra display is not required by the approved scope.
- **Risk:** Users cannot see when a task was completed; future enhancement.

### OQ-TASK-13 — Offline, caching, and optimistic updates

- **Question:** Does the MVP support offline editing or optimistic mutations?
- **Recommendation (provisional):** Online-only. Refetch on focus, cancel stale requests, show errors, and never keep authoritative offline copies.
- **Rationale:** Consistent with Categories; avoids conflict resolution and cache invalidation complexity.
- **Risk:** Poor experience on flaky networks; acceptable for MVP.

### OQ-TASK-14 — Task caps and rate limiting

- **Question:** Is there a maximum number of tasks per user?
- **Feature scope:** Task creation and restoration have no active-task quota, and task mutation routes do not apply task-specific rate limiting. Broader abuse controls are a project-wide operational concern and are not implemented in Feature 03.
- **Rationale:** Feature 03 explicitly excludes per-user task caps and rate limiting; adding them would create an unapproved product error path.
- **Status:** Out of scope, not a separate Product Owner decision. The standalone optional rate-limit helper does not affect task routes.

### OQ-TASK-15 — Category summary ordering

- **Question:** In what order are `categories` and `categoryIds` returned?
- **Approved selection (covered by Product Owner's OQ-TASK-07 approval, 2026-12-13):** Category summaries and `categoryIds` are ordered by category name ASC, then id ASC.
- **Rationale:** The selection makes response ordering deterministic and directly covers the category-order question.

### OQ-TASK-16 — Unknown-field policy

- **Question:** How are unknown JSON fields handled?
- **Approved selection (Product Owner, 2026-12-13):** Strict request schemas reject unknown fields with `400 VALIDATION_ERROR`; unknown values are never ignored or mass-assigned. This applies to task create/update bodies and list/Trash query objects.
- **Rationale:** Surfacing unsupported fields catches client typos and prevents writable-field ambiguity; server-managed fields remain unaccepted.
- **Risk:** Clients with stale or misspelled fields must correct their requests before the operation succeeds.

---

## 5. Remaining decisions

`OQ-TASK-01` and `-08` through `-13` remain open or deferred as shown in the dashboard. `OQ-TASK-14` is outside Feature 03 scope: there is no task quota or task-specific mutation rate limiter, and no separate PO decision is implied. `OQ-TASK-15` is covered by the OQ-TASK-07 response-order approval. `OQ-TASK-16` is decided: unknown fields are rejected strictly.

---

## 6. Minimum decision set to start Technical Design

The core API questions `OQ-TASK-02` through `-07` are now decided (`-04` was approved on 2026-12-12; `-02`, `-03`, and `-05` through `-07` on 2026-12-13). Due-date input/display (`OQ-TASK-11`) remains provisional. The still-open Product Owner choices are tracked separately in the dashboard and `§7`.

---

## 7. Decision log

Record explicit Product Owner decisions here. Empty rows have no standalone decision; consult the dashboard for any scope exclusion or OQ explicitly covered by another decision.

| OQ | Decision (option or modified option) | Rationale | Documents to update | Decided by | Date |
|---|---|---|---|---|---|
| `OQ-TASK-01` | | | | | |
| `OQ-TASK-02` | Approve current list/Trash envelope `{ items, page, pageSize, total }`; defaults page 1/pageSize 20, max 100; approve current create/GET/PATCH/restore/delete statuses; empty PATCH is `400`; no-op PATCH returns current resource. | Preserve the implemented API contract and pagination behavior. | Feature 03 specification, technical design, and API tests. | Product Owner | 2026-12-13 |
| `OQ-TASK-03` | Keep current sort tokens (`dueDate`, `createdAt`, `updatedAt`, `title`, optional `-`); omitted sort uses approved default; explicit `default` and priority sorts remain rejected; descending due-date keeps nulls last. | Preserve current sort API and deterministic null behavior. | Feature 03 specification, technical design, schema/service tests. | Product Owner | 2026-12-13 |
| `OQ-TASK-04` | Feature 03 §7.4: compatible filters combine with AND; exact `dueDate` cannot combine with `dueFrom`/`dueTo`; today and overdue are mutually exclusive (`400`); both exclude DONE; range bounds are inclusive and ordered. | Avoid contradictory date inputs while preserving user-timezone pending-task semantics. | Feature 03 specification, task query schema/service, and integration tests. | Product Owner | 2026-12-12 |
| `OQ-TASK-05` | Whitespace-only search means no filter; non-empty input that canonicalizes to empty returns `400 VALIDATION_ERROR`. Keep canonical substring search over title/description with literal wildcard handling and the existing index. | Distinguish intentional blank search from non-searchable input without changing search scope. | Feature 03 specification, task query schema/service, and API/unit tests. | Product Owner | 2026-12-13 |
| `OQ-TASK-06` | Keep title maximum 120 Unicode code points and description maximum 2,000 Unicode code points. | Retain current input bounds; no normalization behavior change was requested. | Feature 03 specification, technical design, and schema tests. | Product Owner | 2026-12-13 |
| `OQ-TASK-07` | Deduplicate category IDs before max 100; require same-owner IDs and atomic replacement; missing/foreign IDs return `404`; response categories sort name then ID. | Preserve current ownership, replacement, and deterministic response behavior. | Feature 03 specification, technical design, and task/category API tests. | Product Owner | 2026-12-13 |
| `OQ-TASK-08` | | | | | |
| `OQ-TASK-09` | | | | | |
| `OQ-TASK-10` | | | | | |
| `OQ-TASK-11` | | | | | |
| `OQ-TASK-12` | | | | | |
| `OQ-TASK-13` | | | | | |
| `OQ-TASK-14` | | | | | |
| `OQ-TASK-15` | Covered by the OQ-TASK-07 approval: category summaries and `categoryIds` order by category name ASC, then id ASC. | The Product Owner's OQ-TASK-07 selection explicitly includes response ordering. | Feature 03 specification, technical design, and task/category response tests. | Product Owner (within OQ-TASK-07 approval) | 2026-12-13 |
| `OQ-TASK-16` | Reject unknown request fields with strict validation. | Catch unsupported or misspelled fields and prevent ambiguous writes. | Feature 03 specification, technical design, and schema tests. | Product Owner | 2026-12-13 |

### 7.1 Sign-off checklist

- [ ] Every blocking OQ has an explicit decision.
- [ ] Every important OQ is decided or explicitly deferred.
- [ ] No provisional decision contradicts `docs/specification.md`.
- [ ] Any contract change is reflected in the main specification first.
- [ ] The decision log contains no recommendation treated as approved.

### 7.2 Provisional implementation decisions (not Product Owner approved)

**PROVISIONAL — NOT PRODUCT OWNER APPROVED.** The rows below list unresolved implementation recommendations only. `OQ-TASK-02`, `-03`, `-05`, `-06`, `-07`, and `-16` were approved on 2026-12-13; `OQ-TASK-04` was approved on 2026-12-12. `OQ-TASK-14` is an explicit Feature 03 scope exclusion, not a provisional implementation decision.

| OQ | Provisional decision applied | Basis | Risk / future action | Date |
|---|---|---|---|---|
| `OQ-TASK-01` | Tasks is Feature 03, implemented after Categories. | Main spec Task contract + Feature 02 sequencing. | Renumber if product order changes. | 2026-12-10 |
| `OQ-TASK-08` | Normal task DELETE soft-deletes to Trash; repeat DELETE for an owned trashed task is `204`; restore remains `404` when not restorable. Category DELETE permanently cascades assigned active/trashed tasks with explicit preview/warning. | Existing regression tests and latest approved task/category requirements. | Category cascade is destructive and must keep exact count, review, and warning copy aligned with the affected task set. | 2026-12-12 |
| `OQ-TASK-09` | Home card → Tasks stack (`index`, `new`, `[taskId]`, `trash`). | Mirrors Categories navigation. | May move to tabs with Dashboard. | 2026-12-10 |
| `OQ-TASK-10` | Status edited in form; no quick toggle/optimistic mutation. | Single validated completion path. | Extra taps; revisit with interaction design. | 2026-12-10 |
| `OQ-TASK-11` | Current implementation uses a locale-specific calendar picker (Jalali/RTL for Persian; Gregorian/LTR for English) and serializes `YYYY-MM-DD`; explicit product input choice remains open. | Preserve Gregorian DATE-only API while reducing manual ISO entry; this implementation supersedes the earlier text-field recommendation but is not a recorded PO decision. | Native-device and product-choice verification remain. | 2026-12-12 |
| `OQ-TASK-12` | Show status/completion state; no separate `completedAt` timestamp card. | Approved scope does not require display. | Future history UI. | 2026-12-10 |
| `OQ-TASK-13` | Online-only; refetch on focus; stale-request cancellation; no optimistic mutations. | Categories precedent. | Flaky-network UX. | 2026-12-10 |

### 7.3 Accepted implementation assumptions

- The API error envelope, auth middleware, and refresh behavior from Feature 01 are reused unchanged.
- Feature 02 category deletion now transactionally hard-deletes all assigned tasks (including Trash) and all their associations; Tasks provides the task schema, Trash state, and composite FKs used by that cascade.
- The app remains Persian-first and online-only, and uses the existing design tokens and i18n providers.
- No physical-device verification is claimed by this feature report; web export and automated tests are the validation evidence.
