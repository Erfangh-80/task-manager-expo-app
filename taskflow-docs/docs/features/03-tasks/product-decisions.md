# Tasks — Product Decision Brief

| Field | Value |
|---|---|
| Feature | `03-tasks` |
| Status | **No Product Owner decisions recorded — 16 open questions; recommendations applied provisionally** |
| Source of truth | [`docs/specification.md`](../../specification.md) |
| Feature requirements | [`specification.md`](specification.md) |
| Architecture context | [`docs/architecture/system-architecture.md`](../../system-architecture.md) |
| Dependencies | [`02-categories/product-decisions.md`](../02-categories/product-decisions.md), [`01-authentication/product-decisions.md`](../01-authentication/product-decisions.md) |
| Decision owner | Product Owner |
| Technical design | [`technical-design.md`](technical-design.md) |
| Purpose | Record the unresolved contract/UX questions for Tasks and the provisional choices used to deliver Feature 03 |

> **Authority notice.** The main specification remains the source of truth. Approved Task behavior in `docs/specification.md` §1.6–§1.7, §2.4, §3, §4.1, and §5 is preserved and is not reopened here. Decisions recorded in the Decision Log (`§7`) are authoritative only when the Product Owner signs them.

> **Provisional delivery notice.** Feature 03 was implemented before Product Owner sign-off. To avoid blocking delivery, the recommendations below were applied as **PROVISIONAL — NOT PRODUCT OWNER APPROVED** decisions. They are internally consistent, documented, and covered by tests, but they do not replace explicit approval. Each provisional choice is logged in `§7.2` for review and revision.

---

## 0. How to use this brief

### 0.1 Decision states

| State | Meaning |
|---|---|
| **Open** | No explicit Product Owner decision exists. All 16 questions in this brief are Open. |
| **Decided** | The Product Owner has recorded an explicit decision, date, and rationale in `§7`. |
| **Provisional** | A recommendation was implemented to unblock Feature 03. It is not approved and must be confirmed or revised. |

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

The provisional answers are deliberately conservative. They reuse the existing error envelope, authentication helper, category API, i18n/theme system, and PostgreSQL canonicalization. No new runtime dependency, shared package, external service, or unrelated redesign was introduced.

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
- Persian default RTL, English LTR, Jalali display, Gregorian API/storage.
- No `users.locale`, no shared package, HTTP JSON only.

---

## 2. Decision dashboard

| OQ | Topic | Priority | Provisional choice | PO decision |
|---|---|---|---|---|
| `OQ-TASK-01` | Confirm Tasks as Feature 03 and order after Categories | Important | Tasks 03; implemented after Categories | — |
| `OQ-TASK-02` | Response envelope, statuses, page pagination, no-op semantics | **Blocking** | `{items,page,pageSize,total}`; `201`/`200`/`204`; no-op `200`; empty PATCH `400` | — |
| `OQ-TASK-03` | `sort` token semantics | **Blocking** | Field token with optional `-` prefix; `default` uses approved ordering | — |
| `OQ-TASK-04` | Date-filter combinations; today/overdue and DONE | **Blocking** | today/overdue exclude DONE; contradictory date filters → `400` | — |
| `OQ-TASK-05` | Search scope, index, empty canonical query | **Blocking** | Canonical substring over title+description; trigram GIN; empty input = no filter | — |
| `OQ-TASK-06` | Title/description limits and normalization | **Blocking** | Title 1–200 code points; description ≤5,000; trim; empty description → null | — |
| `OQ-TASK-07` | `categoryIds` validation, duplicates, max, errors | **Blocking** | Max 100; dedupe; same-user required; missing/foreign → `404` | — |
| `OQ-TASK-08` | Trash UX and delete/restore idempotency | Important | Confirm delete; Trash+restore; repeated DELETE of an owned trashed task → `204`; repeated restore → `404` | Existing tests/contracts fix repeat-delete behavior; restore behavior remains as recorded below. |
| `OQ-TASK-09` | Navigation and screen placement | Important | Home card → Tasks stack + Trash screen | — |
| `OQ-TASK-10` | Quick status toggle vs form-only | Important | Status edited in form; no optimistic quick toggle in MVP | — |
| `OQ-TASK-11` | Due-date input/display and Jalali | **Blocking** | Jalali display; ISO Gregorian text input with Jalali preview; no picker | — |
| `OQ-TASK-12` | Display `completedAt` | Deferred | Read-only display of completion state; no separate timestamp card | — |
| `OQ-TASK-13` | Offline/caching/optimistic updates | Deferred | Online-only; refetch on focus; no optimistic mutations | — |
| `OQ-TASK-14` | Task caps/rate limiting | Deferred | No hard cap in MVP | — |
| `OQ-TASK-15` | Category summary ordering | Deferred | Category name ASC, then id | — |
| `OQ-TASK-16` | Unknown-field policy | Deferred | Zod strips unknown keys; never mass-assign | — |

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
- **Recommendation (provisional):**
  - Direct Task resource for create/detail/update/restore.
  - List/Trash `{ items, page, pageSize, total }`.
  - `POST`/restore `201`/`200`, `GET`/`PATCH` `200`, `DELETE` `204`.
  - `page` default 1, `pageSize` default 20, max 100.
  - Empty PATCH → `400`; no-op PATCH → `200` current resource; repeated DELETE of an owned trashed task → `204`; repeated restore → `404`.
- **Rationale:** The main specification names `page` and `pageSize`, so page-based pagination is the literal reading. `total` is required for usable page navigation. The status choices mirror Categories and established HTTP semantics.
- **Risk:** Large offsets degrade with scale; cursor pagination may be required later.

### OQ-TASK-03 — `sort` token semantics

- **Question:** How does `sort` select an order?
- **Recommendation (provisional):** Accept `default`, `priority`, `dueDate`, `createdAt`, `updatedAt`, `title`; an optional leading `-` reverses direction. `default` = `priority DESC, dueDate ASC NULLS LAST, createdAt DESC, id DESC`. Natural directions: priority DESC, dueDate ASC NULLS LAST, createdAt DESC, updatedAt DESC, title ASC. Always append `id DESC` as tie-breaker.
- **Rationale:** One compact token is easy to validate/test and does not require a second `order` parameter absent from the main specification.
- **Alternatives:** `sortBy` + `order` (new parameter, not approved); multiple sort keys (complex UI).
- **Risk:** A leading `-` on `default` is meaningless; reject or ignore consistently. Implementation rejects `-default` as invalid.

### OQ-TASK-04 — Date filters and today/overdue semantics

- **Question:** How do `dueDate`, `dueFrom`, `dueTo`, `today`, and `overdue` combine, and do they include `DONE`?
- **Recommendation (provisional):**
  - All filters combine with AND.
  - `today=true` → `dueDate = user-local today` and status `TODO|IN_PROGRESS`.
  - `overdue=true` → `dueDate < user-local today` and status `TODO|IN_PROGRESS`.
  - `today=true` and `overdue=true` together → `400`.
  - `dueDate` cannot combine with `dueFrom`/`dueTo` → `400`.
  - `dueFrom <= dueTo`, inclusive.
- **Rationale:** Matches Dashboard’s pending/today/overdue semantics in main spec §5 and avoids contradictory filters.
- **Risk:** Users may want completed tasks in today/overdue history; a later `includeDone` flag could be added.

### OQ-TASK-05 — Search scope, index, and empty canonical query

- **Question:** Which fields does `q` search, how is it indexed, and what happens when canonicalization empties the query?
- **Recommendation (provisional):** Search canonicalized title + description using `app_canonicalize_text`, substring match with literal `%`/`_`, backed by a `pg_trgm` GIN index on `tasks.search_key`. Whitespace-only input means no filter; non-empty input that canonicalizes to empty returns an empty page.
- **Rationale:** Reuses the approved canonicalization function. `pg_trgm` is the explicitly allowed implementation detail in main spec §3.3 and keeps `contains` practical.
- **Alternatives:** `ILIKE` without an index (simpler, slower); FTS (Persian stemming limited).
- **Risk:** Adds the `pg_trgm` extension dependency; migration documents it explicitly. Production image must permit extensions.

### OQ-TASK-06 — Title/description limits and normalization

- **Question:** What are the maximum lengths and normalization rules?
- **Recommendation (provisional):** Title: required, trimmed, 1–200 Unicode code points, reject C0/C1 controls, line/paragraph separators, and bidi override/isolate controls; allow Unicode/emoji/ZWNJ/ZWJ. Description: optional, trimmed, max 5,000 code points, empty → `null`, line breaks allowed, bidi overrides rejected.
- **Rationale:** Bounds abuse and UI layout while allowing legitimate Persian text and emoji. Matches the spirit of Category name validation without copying its 50-character limit.
- **Risk:** 200/5,000 are arbitrary; Product Owner may prefer different limits.

### OQ-TASK-07 — `categoryIds` validation, duplicates, maximum, and errors

- **Question:** How are category IDs validated and what happens on failure?
- **Recommendation (provisional):** Array of UUIDs, max 100, duplicates deduplicated. Every ID must belong to the authenticated user. Missing/foreign category → `404 NOT_FOUND`. Assignment replacement is atomic; on failure nothing changes. Response order is category name ASC, then id.
- **Rationale:** Composite FKs already guarantee same-user assignment at the database level. `404` avoids existence disclosure and matches ownership conventions.
- **Alternatives:** `400` for unknown categories (leaks less but less consistent with ownership policy); silently dropping unknown IDs (data loss).
- **Risk:** A user with many categories could hit the cap; no cap is approved in the main spec.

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
- **Recommendation (provisional):** Rows and summaries show Jalali dates. The form accepts a Gregorian `YYYY-MM-DD` text value and shows a Jalali preview plus a clear button. No native date picker, no Jalali text parser, no time component.
- **Rationale:** Keeps Gregorian API parity unambiguous, avoids a new dependency, and still satisfies the locked Jalali display decision.
- **Risk:** Users unfamiliar with Gregorian ISO input may struggle. A future picker should write the same `YYYY-MM-DD` contract.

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
- **Recommendation (provisional):** No hard cap in the MVP. Revisit with project-wide rate limiting/abuse controls.
- **Rationale:** No approved limit or quota exists; adding one would create an undocumented error path.
- **Risk:** Abuse/storage growth; operational concern, not product behavior.

### OQ-TASK-15 — Category summary ordering

- **Question:** In what order are `categories` and `categoryIds` returned?
- **Recommendation (provisional):** Category name ASC, then id ASC; `categoryIds` follows the same order.
- **Rationale:** Deterministic responses simplify tests and UI rendering.
- **Risk:** A canonical name sort might be preferred; display order is not user-configurable.

### OQ-TASK-16 — Unknown-field policy

- **Question:** How are unknown JSON fields handled?
- **Recommendation (provisional):** Zod object schemas strip unknown keys. Unknown fields are ignored, never persisted, and cannot override `userId`, `completedAt`, `deletedAt`, or timestamps.
- **Rationale:** Prevents mass assignment without inventing a stricter rejection policy while Authentication `OQ-22` remains open.
- **Risk:** Clients sending typos receive no error; may be revisited project-wide.

---

## 5. Remaining decisions

`OQ-TASK-12`, `OQ-TASK-13`, and `OQ-TASK-14` are deferred operational/UX refinements. `OQ-TASK-16` depends on the project-wide policy. None blocks the implemented contract.

---

## 6. Minimum decision set to start Technical Design

The provisional implementation required concrete answers for `OQ-TASK-02`–`07` and `11`. Those answers are recorded above and in `technical-design.md`. The minimum set is: response envelope/pagination, sort tokens, date-filter semantics, search scope, validation limits, category assignment behavior, and due-date display.

---

## 7. Decision log

Record only explicit Product Owner decisions here. Empty rows mean the question remains **Open**.

| OQ | Decision (option or modified option) | Rationale | Documents to update | Decided by | Date |
|---|---|---|---|---|---|
| `OQ-TASK-01` | | | | | |
| `OQ-TASK-02` | | | | | |
| `OQ-TASK-03` | | | | | |
| `OQ-TASK-04` | | | | | |
| `OQ-TASK-05` | | | | | |
| `OQ-TASK-06` | | | | | |
| `OQ-TASK-07` | | | | | |
| `OQ-TASK-08` | | | | | |
| `OQ-TASK-09` | | | | | |
| `OQ-TASK-10` | | | | | |
| `OQ-TASK-11` | | | | | |
| `OQ-TASK-12` | | | | | |
| `OQ-TASK-13` | | | | | |
| `OQ-TASK-14` | | | | | |
| `OQ-TASK-15` | | | | | |
| `OQ-TASK-16` | | | | | |

### 7.1 Sign-off checklist

- [ ] Every blocking OQ has an explicit decision.
- [ ] Every important OQ is decided or explicitly deferred.
- [ ] No provisional decision contradicts `docs/specification.md`.
- [ ] Any contract change is reflected in the main specification first.
- [ ] The decision log contains no recommendation treated as approved.

### 7.2 Provisional implementation decisions (not Product Owner approved)

**PROVISIONAL — NOT PRODUCT OWNER APPROVED.**

| OQ | Provisional decision applied | Basis | Risk / future action | Date |
|---|---|---|---|---|
| `OQ-TASK-01` | Tasks is Feature 03, implemented after Categories. | Main spec Task contract + Feature 02 sequencing. | Renumber if product order changes. | 2026-12-10 |
| `OQ-TASK-02` | Direct Task resource; list/Trash `{items,page,pageSize,total}`; `201`/`200`/`204`; no-op PATCH `200`; empty PATCH `400`; page default 1, pageSize default 20/max 100. | Literal main-spec `page`/`pageSize` + Categories conventions. | Offset pagination may need cursor later; confirm `total`. | 2026-12-10 |
| `OQ-TASK-03` | `sort` accepts field token with optional `-`; default uses approved ordering; always id tie-breaker. | Single approved `sort` parameter. | Reject/ignore `-default`; document client behavior. | 2026-12-10 |
| `OQ-TASK-04` | Date filters combine with AND; today/overdue exclude DONE; contradictory date filters `400`. | Dashboard pending semantics (main spec §5). | Product may want DONE history in today/overdue. | 2026-12-10 |
| `OQ-TASK-05` | Canonical substring over title+description; `pg_trgm` GIN index; whitespace query = no filter; canonical-empty = empty page. | Main spec §3 canonicalization + allowed trigram detail. | Extension must exist in deployment image. | 2026-12-10 |
| `OQ-TASK-06` | Title 1–200 code points; description ≤5,000; reject control/bidi overrides; description empty → null. | Bounds abuse; Category validation style. | Limits are not approved; change schema/tests if revised. | 2026-12-10 |
| `OQ-TASK-07` | `categoryIds` max 100, dedupe, same-user required, missing/foreign → `404`, atomic replace, name-asc order. | Composite FK ownership + ownership→404 convention. | Cap/order not approved; may need `400` instead. | 2026-12-10 |
| `OQ-TASK-08` | Normal task DELETE soft-deletes to Trash; repeat DELETE for an owned trashed task is `204`; restore remains `404` when not restorable. Category DELETE permanently cascades assigned active/trashed tasks with explicit preview/warning. | Existing regression tests and latest approved task/category requirements. | Category cascade is destructive and must keep exact count, review, and warning copy aligned with the affected task set. | 2026-12-12 |
| `OQ-TASK-09` | Home card → Tasks stack (`index`, `new`, `[taskId]`, `trash`). | Mirrors Categories navigation. | May move to tabs with Dashboard. | 2026-12-10 |
| `OQ-TASK-10` | Status edited in form; no quick toggle/optimistic mutation. | Single validated completion path. | Extra taps; revisit with interaction design. | 2026-12-10 |
| `OQ-TASK-11` | Jalali display; ISO Gregorian input with Jalali preview; no date picker/dependency. | Jalali display locked; no new dependency. | UX friction for Jalali-only users. | 2026-12-10 |
| `OQ-TASK-12` | Show status/completion state; no separate `completedAt` timestamp card. | Approved scope does not require display. | Future history UI. | 2026-12-10 |
| `OQ-TASK-13` | Online-only; refetch on focus; stale-request cancellation; no optimistic mutations. | Categories precedent. | Flaky-network UX. | 2026-12-10 |
| `OQ-TASK-14` | No task cap/rate limiting in this feature. | No approved quota; project-wide concern. | Operational risk. | 2026-12-10 |
| `OQ-TASK-15` | Category summaries and `categoryIds` ordered by name ASC, then id. | Deterministic output. | May prefer canonical/creation order. | 2026-12-10 |
| `OQ-TASK-16` | Unknown JSON fields stripped; never mass-assigned. | Zod default; avoids conflict with Auth `OQ-22`. | Typos silently ignored. | 2026-12-10 |

### 7.3 Accepted implementation assumptions

- The API error envelope, auth middleware, and refresh behavior from Feature 01 are reused unchanged.
- Feature 02 category deletion now transactionally hard-deletes all assigned tasks (including Trash) and all their associations; Tasks provides the task schema, Trash state, and composite FKs used by that cascade.
- The app remains Persian-first and online-only, and uses the existing design tokens and i18n providers.
- No physical-device verification is claimed by this feature report; web export and automated tests are the validation evidence.
