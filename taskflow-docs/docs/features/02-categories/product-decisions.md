# Categories — Product Decision Brief

| Field | Value |
|---|---|
| Feature | `02-categories` |
| Status | **No decisions recorded — 14 open questions; recommendations only** |
| Source of truth | [`docs/specification.md`](../../specification.md) |
| Feature requirements | [`specification.md`](specification.md) |
| Architecture context | [`docs/architecture/system-architecture.md`](../../architecture/system-architecture.md) |
| Authentication context | [`docs/features/01-authentication/product-decisions.md`](../01-authentication/product-decisions.md) |
| Decision owner | Product Owner |
| Technical Design | [`technical-design.md`](technical-design.md) |
| Purpose | Give the Product Owner enough information to make explicit decisions on the unresolved questions in the Categories Feature Specification (`§14`) |

> **Authority notice.** The main specification remains the source of truth. The Categories Feature Specification defines the proposed feature behavior. Decisions recorded in the Decision Log (`§7`) are authoritative for the scope they cover. Approved Authentication decisions and the approved main-specification category rules are preserved and are not reopened here.

> **No silent resolution.** An OQ is decided only when the Product Owner records an explicit decision in the Decision Log (`§7`). No row in that log is filled in this document. Every recommendation below remains a **proposal only** and must not be treated as approved behavior or copied into the main specification until the Product Owner decides it.
>
> **Current implementation disclosure (2026-12-12).** Category API, frontend, and database implementation now exists and follows some recommendations provisionally. This records code reality only: it does not fill any decision-log row, resolve an OQ, or approve the behavior. All 14 category OQs remain Open.

---

## 0. How to use this brief

### 0.1 Decision states

| State | Meaning |
|---|---|
| **Open** | No explicit Product Owner decision exists. The question is unresolved. All 14 questions in this brief are Open. |
| **Decided** | The Product Owner has recorded an explicit decision, date, and rationale in the Decision Log (`§7`). Only then does the decision become authoritative input for Technical Design. |
| **Deferred** | The Product Owner has explicitly accepted deferral until a stated milestone. The related behavior must remain unimplemented or contract-neutral until decided. |

### 0.2 Priority legend used in this brief

| Label | Meaning |
|---|---|
| **Blocking (P0)** | Technical Design cannot finalize the endpoint contract, validation schema, query/pagination design, or tests for the affected area without this decision. |
| **Important (P1)** | Technical Design may start, but the affected UX or behavior cannot be completed, tested, or declared done until this decision is made. |
| **Deferred (P2)** | Development may proceed using documented approved behavior; decide before production hardening or before the related polish work. |

The priority assigned here is the planning baseline. An item marked Important may become Blocking if implementation would otherwise freeze a conflicting contract.

### 0.3 Rules for recording a decision

1. State the chosen option (or an explicitly modified option).
2. State the rationale.
3. Name the affected documents that must be updated (main specification and/or feature specification and/or Technical Design).
4. If the decision adds or changes an error code, HTTP status, request field, or response field, mark the contract change for main-specification review.
5. Do not mark an OQ decided merely because a recommendation exists in this brief.
6. Do not implement a Blocking OQ until the decision is recorded.

---

## 1. Executive summary

The Categories Feature Specification contains **14 open questions** (`OQ-CAT-01` … `OQ-CAT-14`). None is decided.

**Blocking Technical Design (6):** `OQ-CAT-02`, `OQ-CAT-03`, `OQ-CAT-04`, `OQ-CAT-05`, `OQ-CAT-06`, `OQ-CAT-09`.

**Important, not blocking the initial design (5):** `OQ-CAT-01`, `OQ-CAT-07`, `OQ-CAT-10`, `OQ-CAT-11`, `OQ-CAT-12`.

**Deferred (3):** `OQ-CAT-08`, `OQ-CAT-13`, `OQ-CAT-14`.

The blocking set is small but consequential. It freezes:

- What a category looks like in JSON.
- How lists are paginated and ordered.
- How search matches.
- What names and colors are valid.
- Whether PATCH/DELETE are idempotent or strict.

The recommended options are internally consistent and deliberately conservative: they reuse the existing Authentication contracts, the approved category schema, and the only fully specified pagination pattern in the main specification (the session list’s `limit`/`cursor` shape). They do not add a new error code, a new dependency, or a new cross-user behavior.

### 1.1 Approved decisions that are **not** open

The following are already fixed by `docs/specification.md` or approved Authentication decisions. They are listed only so they are not reopened by accident:

- Category fields are `id`, `user_id`, `name`, `name_key`, optional `color`, `created_at`, and `updated_at` (main spec §1.5).
- `name_key` is maintained by a database trigger calling `app_canonicalize_text(name)` (main spec §1.5, §3.2).
- Per-user canonical uniqueness is `UNIQUE (user_id, name_key)`; the database is the final authority and application validation is advisory (main spec §1.5, §4.2).
- `UNIQUE (id, user_id)` is the composite FK target for the future `task_categories` (main spec §1.5, §1.7).
- `user_id` references `users(id) ON DELETE CASCADE` (main spec §1.5).
- The list index is `(user_id, created_at DESC)` (main spec §1.5).
- Category endpoints are `GET /categories`, `POST /categories`, `GET /categories/:categoryId`, `PATCH /categories/:categoryId`, and `DELETE /categories/:categoryId` (main spec §2.5).
- `POST` accepts `{ name, color? }`; `PATCH` accepts `{ name?, color? }`; delete returns `204` (main spec §2.5).
- Canonical name conflicts return `409 CATEGORY_NAME_TAKEN` (main spec §2.5, §2.7).
- Deleting a category cascades only `task_categories`; tasks are never deleted (main spec §1.7, §4.2).
- Ownership failures are mapped to `404 NOT_FOUND`; `FORBIDDEN` is not used for normal ownership scoping (main spec §2.7).
- The error envelope is `{ error: { code, message, details? } }` (Authentication `OQ-13`, main spec §2.7).
- All category endpoints require a valid access token; access-token validation is stateless and returns `401 UNAUTHORIZED` on failure (Authentication feature; main spec §2.1).
- Canonicalization follows main spec §3.1: NFKC, Arabic-to-Persian Yeh/Kaf mapping, Persian/Arabic digit mapping to ASCII, removal of tashkeel/tatweel/ZWNJ/ZWJ, whitespace collapse, and `lower()`.
- The app defaults to Persian (`fa`) with RTL layout and supports English (`en`) (main spec §0; Authentication implementation).
- No `users.locale` field exists; language preference is local to the app (Authentication approved decision).
- The project uses a modular monolith: frontend, backend, and documentation are separate project directories in one Git repository; the frontend/backend integration boundary is HTTP JSON (system architecture).

---

## 2. Decision dashboard

The “PO decision” column is intentionally empty. A recommendation is not a decision.

| OQ | Topic | Priority | Recommended option (proposal only) | PO decision |
|---|---|---|---|---|
| `OQ-CAT-01` | Confirm Categories as Feature 02 and order before Tasks | Important | Categories 02 → Tasks 03 → Dashboard 04 | — |
| `OQ-CAT-02` | Category name validation | **Blocking** | Trim; 1–50 code points; reject controls/bidi overrides; allow Unicode/emoji/ZWNJ; canonical non-empty | — |
| `OQ-CAT-03` | Color format and clearing | **Blocking** | Optional `#RRGGBB`, uppercase normalize, `null` clears; no alpha/named/3-digit | — |
| `OQ-CAT-04` | Response shape, statuses, list envelope, pagination | **Blocking** | Direct resource; `201`/`200`/`204`; `{ items, nextCursor }`; `limit`/`cursor` | — |
| `OQ-CAT-05` | Default list sort | **Blocking** | `createdAt DESC, id DESC` | — |
| `OQ-CAT-06` | `q` search semantics | **Blocking** | Canonical substring; literal `%`/`_`; empty = no filter | — |
| `OQ-CAT-07` | Delete confirmation UX | Important | Custom confirm modal; explicit “tasks are not deleted” copy; no undo | — |
| `OQ-CAT-08` | Task counts in category responses | Deferred | No counts in MVP | — |
| `OQ-CAT-09` | PATCH no-op and DELETE idempotency | **Blocking** | No-op PATCH `200`; empty PATCH `400`; second DELETE `404` | — |
| `OQ-CAT-10` | Default categories / empty state | Important | No auto-provisioning; empty state with CTA | — |
| `OQ-CAT-11` | Color selection UX | Important | Curated preset palette + “No color”; no free hex in MVP | — |
| `OQ-CAT-12` | Navigation entry point | Important | Home entry card/button → dedicated category stack screens | — |
| `OQ-CAT-13` | Offline/caching/optimistic updates | Deferred | Online-only; refetch on focus; no optimistic mutations | — |
| `OQ-CAT-14` | Maximum categories per user | Deferred | No hard cap in MVP; revisit with rate limiting | — |

---

## 3. Dependency map

Some decisions constrain others. Decide these first, or decide them as a set.

| Dependency | Effect |
|---|---|
| `OQ-CAT-04` → `OQ-CAT-05`, `OQ-CAT-06`, `OQ-CAT-09` | The response envelope and pagination shape determine what the sort cursor and no-op/delete statuses must look like. |
| `OQ-CAT-05` → `OQ-CAT-04` | The chosen sort order determines the cursor payload and the index needed for pagination. |
| `OQ-CAT-06` → `OQ-CAT-05` | Substring vs prefix search affects whether the `(user_id, name_key)` index can support the query and whether an additional index is needed. |
| `OQ-CAT-02` → `OQ-CAT-03` | Both are request-validation decisions; they are implemented together but can be decided independently. |
| `OQ-CAT-03` → `OQ-CAT-11` | The API color format constrains the UI color control, but the UI may offer a narrower palette than the API accepts. |
| `OQ-CAT-07` → `OQ-CAT-09` | The delete UX must handle the chosen second-delete behavior (`404` vs `204`). |
| `OQ-CAT-10` → `OQ-CAT-12` | Whether defaults exist affects the first-run empty state and the navigation entry point. |
| `OQ-CAT-08` → `OQ-CAT-04` | Adding `taskCount` changes the category representation and requires a Tasks-feature join. |
| `OQ-CAT-14` → `OQ-CAT-04` | A hard cap affects pagination limits and abuse handling. |
| `OQ-CAT-01` → all | If Categories is not Feature 02, this documentation set must be renumbered and the cross-feature order must be re-planned. |
| `OQ-CAT-13` → `OQ-CAT-12` | Offline/caching decisions affect the screen/state architecture but not the navigation entry point itself. |

---

## 4. Priority decisions — contract, sequencing, and delete UX

This section analyzes the six **Blocking** decisions together with three decisions that are tightly coupled to the same contract/UI surface: `OQ-CAT-01` (Important, planning), `OQ-CAT-07` (Important, delete UX), and `OQ-CAT-08` (Deferred, representation). Only the six Blocking items must be decided before the Technical Design is frozen; the others are grouped here because they constrain the same endpoint or screen design. None is decided.

---

### OQ-CAT-01 — Feature 02 selection and ordering before Tasks

**Source:** Feature specification `§0` sequencing note and `§14`; main specification has no explicit feature numbering; `docs/features/` contains only `01-authentication`.

**Decision needed:** Confirm that Categories is Feature 02 and that it is implemented before Tasks. If not, state which capability is Feature 02 and how the category-dependent Task contract is handled.

**Why it matters:** The approved Task contract already uses `categoryIds: string[]`, embeds `categories: [{ id, name, color }]`, and relies on `task_categories`. Building Tasks first would require either placeholder category behavior, a staged Task contract that changes later, or implementing category storage inside the Tasks feature. The main specification also makes category canonicalization the shared normalization foundation for search. The order affects repository numbering, documentation links, migration order, and the review sequence.

**Options:**

- **A. Categories is Feature 02; order is Auth → Categories → Tasks → Dashboard/Trash/Search → remaining account features.** Categories depends only on Authentication and is a prerequisite for the approved Task contract.
- **B. Tasks is Feature 02; Categories is Feature 03.** Tasks would ship without real category assignment, or its contract would be introduced in stages.
- **C. Another capability is Feature 02 (for example profile/settings or session management), with Categories later.** This delays the category contract and the shared canonicalization foundation.

**Trade-offs:**

- **A** is dependency-safe, keeps each slice reviewable, freezes the category contract before Tasks consumes it, and lets the shared canonicalization function be tested before task search uses it. It delays task work by one small feature.
- **B** delivers task CRUD sooner but either omits the approved `categoryIds`/`categories` fields temporarily or creates a contract that must change. It also risks duplicating category validation inside Tasks.
- **C** is possible but has no dependency advantage; it postpones the prerequisite for Tasks and search.

**Recommendation (proposal only — not approved):** **A — Categories as Feature 02, before Tasks.** Justification: Categories has the smallest dependency surface (Authentication only), the approved Task contract already references it, and the category canonicalization function is a prerequisite for task search consistency. The documentation is placed under `02-categories` on this basis; if the Product Owner chooses otherwise, renumber the folder and update the cross-feature links.

**Impact:**

- **UX:** Categories become available before task assignment; the first-run category experience can be designed independently.
- **Business:** Dependency-safe delivery; no placeholder task-category contract.
- **API:** The category contract is frozen before the task contract consumes it.
- **Data:** `categories` is created before `tasks`/`task_categories`; migration order stays aligned with main spec §1.

**Priority:** **Important (P1).** It does not block the category design itself, but it blocks repository numbering and cross-feature ordering.

---

### OQ-CAT-02 — Category name validation

**Source:** Feature specification `§5.1`, `§5.4`, `FR-CAT-005`, `AC-CAT-CREATE-05/06/08`; main spec §1.5 says “User-visible trimmed name” but gives no length or character rule.

**Decision needed:** What are the minimum and maximum lengths, how is length counted, is the name trimmed, and which characters are rejected? Must a name whose canonical key is empty be rejected?

**Why it matters:** This fixes the Zod schema, the database check/trigger expectations, the UI counter and error messages, the boundary tests, and the definition of a valid category. A too-permissive rule allows control-character spoofing and unreadable names; a too-restrictive rule rejects legitimate Persian text, emoji, or ZWNJ.

**Options:**

- **A. Trim; 1–50 Unicode code points; reject C0/C1 controls, line/paragraph separators, and bidi override/isolate controls; allow letters (any script), digits, spaces, punctuation, emoji, ZWNJ, and ZWJ; reject if canonicalization produces an empty key.** Internal whitespace is preserved for display but collapsed for `name_key`.
- **B. Trim; 1–100 code points; otherwise the same character rules as A.** This matches the proposed `displayName` range but is long for a category chip.
- **C. Trim; 1–40 code points; letters/digits/spaces only; no emoji or punctuation.** This is the most restrictive and would reject legitimate names such as “کار‌های عقب‌افتاده” or “R&D”.

**Trade-offs:**

- **A** balances readability, Persian correctness, and abuse resistance. It requires code-point counting and a small bidi/control rejection list. ZWNJ/ZWJ remain allowed because they are legitimate in Persian.
- **B** gives more room but makes list rows and chips harder to scan and increases the chance of a name being used as a description.
- **C** is simple to validate but rejects valid Persian and mixed-script names and is likely to frustrate users.

**Recommendation (proposal only — not approved):** **A — trim, 1–50 code points, reject controls/bidi overrides, allow Unicode letters/digits/spaces/punctuation/emoji/ZWNJ/ZWJ, and reject canonical-empty names.** Justification: 50 code points fits a label, the character policy supports Persian and mixed-script names, and the canonical-empty rule closes a database-uniqueness loophole where many names would collapse to an empty key.

**Impact:**

- **UX:** Clear field counter and error messages; names remain scannable in list rows.
- **Business:** Fewer unusable or spoofed names; no change to ownership or uniqueness semantics.
- **API:** `400 VALIDATION_ERROR` for empty, too long, control-containing, bidi-control-containing, or canonical-empty names.
- **Data:** `name` remains `text`; validation is application-level; `name_key` remains trigger-maintained. A DB check constraint for length is optional and should match the chosen code-point rule.

**Priority:** **Blocking (P0).**

---

### OQ-CAT-03 — Color format, normalization, omission, and clearing

**Source:** Feature specification `§5.1`, `FR-CAT-006`, `FR-CAT-025`, `AC-CAT-CREATE-02/07`, `AC-CAT-UPDATE-03`; main spec §1.5 says “Optional validated color” without a format.

**Decision needed:** What exact color format does the API accept? Is it required or optional? What happens when it is omitted? Can a PATCH clear it? Is it normalized? Are colors unique?

**Why it matters:** The color field is part of the create/update contract and the category representation. Without a format, the backend cannot validate it, the frontend cannot render it consistently, and tests cannot assert a stable value. A free-form string invites CSS injection, invalid values, and inconsistent rendering.

**Options:**

- **A. Optional `#RRGGBB` (six hex digits); normalize to uppercase; omit on create means `null`; explicit `null` on PATCH clears; no alpha, named colors, or 3-digit shorthand; colors are not unique.**
- **B. A fixed set of named palette tokens (for example `teal`, `blue`, `amber`) stored as an enum-like string.** This is safer for UI consistency but less flexible and requires a contract list.
- **C. Any non-empty string up to a length limit.** This is the most flexible but unsafe and hard to validate/render.

**Trade-offs:**

- **A** is a small, testable, widely understood format. It supports the UI palette and future custom colors. Uppercase normalization avoids duplicate-looking values. It does not constrain the UI to the full color space.
- **B** gives perfect design-system control but adds a named-color contract and makes future custom colors a breaking change.
- **C** is not recommended: it invites invalid CSS/React Native colors and inconsistent contrast.

**Recommendation (proposal only — not approved):** **A — optional `#RRGGBB`, uppercase-normalized, `null` means no color, explicit `null` clears, colors are not unique.** Justification: it is minimal, testable, and compatible with both a curated UI palette and future custom colors. The UI may offer a narrower preset palette (`OQ-CAT-11`) while the API remains general.

**Impact:**

- **UX:** Color is optional; the UI can show a neutral swatch when absent. A preset palette avoids invalid input.
- **Business:** No uniqueness or identity impact; color is decorative/grouping metadata.
- **API:** Invalid values return `400 VALIDATION_ERROR`; response returns uppercase `#RRGGBB` or `null`.
- **Data:** `color` remains `text NULL`; no enum migration. A DB check constraint for the hex shape is optional but recommended for defense in depth.

**Priority:** **Blocking (P0).**

---

### OQ-CAT-04 — Category response shape, success statuses, list envelope, and pagination

**Source:** Feature specification `§7.3`–`§7.8`, `FR-CAT-007`, `FR-CAT-013`, `FR-CAT-028`, `FR-CAT-038`, `AC-CAT-CREATE-01`, `AC-CAT-LIST-04/05`; main spec §2.5 says “optional q, pagination” but does not define the response or parameter names.

**Decision needed:** What fields does a category resource return? Is it returned directly or wrapped? What are the success statuses? What is the list envelope? Are pagination parameters `limit`/`cursor` or `page`/`pageSize`? What are the defaults and caps?

**Why it matters:** This is the contract the frontend types, pagination logic, tests, and future Tasks feature consume. A wrong choice creates a second contract change when Tasks embeds `categories`. It also determines whether the client can paginate stably.

**Options:**

- **A. Direct resource `{ id, name, color, createdAt, updatedAt }`; `POST` → `201` resource, `GET`/`PATCH` → `200` resource, `DELETE` → `204`; list → `{ items, nextCursor }` with `limit` (default 50, max 100) and opaque `cursor`.**
- **B. Wrapped resource `{ category: ... }`; list → `{ items, page, pageSize, total }` with `page`/`pageSize`, matching the task list’s named pagination style.**
- **C. No pagination in the MVP; `GET /categories` returns `{ items }` with all categories.** This is simplest but conflicts with the main specification’s statement that pagination is supported.

**Trade-offs:**

- **A** is consistent with the fully specified session-list pagination contract (`limit`/`cursor`, `nextCursor`), gives stable keyset pagination, and keeps the resource shape identical to the `categories` objects embedded in the approved Task response. It adds cursor encode/decode work.
- **B** is consistent with the task list’s `page`/`pageSize` naming and gives a total count, but offset pagination can drift under concurrent inserts and requires an extra count query. The wrapped resource differs from the embedded Task category shape.
- **C** is the least work but contradicts “pagination supported” and would need a later contract change for users with many categories.

**Recommendation (proposal only — not approved):** **A — direct resource, `201`/`200`/`204`, `{ items, nextCursor }`, `limit`/`cursor` with default 50 and max 100.** Justification: the embedded Task category shape is `{ id, name, color }`, so a direct category resource extends it naturally; cursor pagination is already the only fully specified pagination pattern in the main specification; and a default of 50 keeps a typical category list in one page. If the Product Owner prefers consistency with the task list’s `page`/`pageSize`, choose B, but update the Task embedding contract and pagination tests accordingly.

**Impact:**

- **UX:** Simple list loading and “load more”; no total count unless B is chosen.
- **Business:** No change to ownership or uniqueness.
- **API:** Freezes response fields, statuses, query parameters, and cursor behavior.
- **Data:** Cursor ordering depends on `OQ-CAT-05`; no schema change beyond the approved index.

**Priority:** **Blocking (P0).**

---

### OQ-CAT-05 — Default list sort order

**Source:** Feature specification `§7.4`, `FR-CAT-014`, `AC-CAT-LIST-01/04`; main spec §1.5 defines only `INDEX (user_id, created_at DESC)` and does not state a default order.

**Decision needed:** In what order does `GET /categories` return items by default? Is there a client-selectable sort parameter?

**Why it matters:** The order determines the index, the pagination cursor payload, the UI’s visual order, and the tests. An unstable order can duplicate or omit rows across pages. An alphabetical order is often easier to scan but may require a different index/collation.

**Options:**

- **A. `createdAt DESC, id DESC`.** Newest first; matches the approved `(user_id, created_at DESC)` index; stable tie-breaker by id.
- **B. `name_key ASC, id ASC`.** Alphabetical by canonical name; easier to scan for large lists; requires an index on `(user_id, name_key)` (the unique index exists but is `(user_id, name_key)`, so it can support this order) and a collation decision for display.
- **C. Client-selectable `sort=createdAt|name`.** Most flexible but expands the contract, the cursor, and the tests; not required by the main specification.

**Trade-offs:**

- **A** is index-backed, simple, and stable. Newly created categories appear at the top, which is useful immediately after creation but less useful for scanning an established list.
- **B** is better for findability but may surprise users who expect newest first; the canonical key order is not necessarily natural Persian alphabetical order.
- **C** adds product and implementation scope without a stated requirement.

**Recommendation (proposal only — not approved):** **A — `createdAt DESC, id DESC` for the MVP.** Justification: it directly uses the approved index, keeps the cursor simple, and makes a newly created category immediately visible. If the Product Owner prioritizes alphabetical scanning, choose B and add a display-collation decision; do not choose C until a sort UI is planned.

**Impact:**

- **UX:** Newest-first list; a newly created category is easy to find.
- **Business:** No ownership/uniqueness impact.
- **API:** Cursor payload includes `createdAt` and `id`; no `sort` parameter in the MVP.
- **Data:** Uses the approved `(user_id, created_at DESC)` index; no new index for A.

**Priority:** **Blocking (P0).**

---

### OQ-CAT-06 — `q` search semantics

**Source:** Feature specification `§7.4`, `FR-CAT-012`, `FR-CAT-016/017`, `AC-CAT-LIST-02/03/07`; main spec §2.5 says “optional q” and §3.3 requires the same canonicalization as `name_key`, but does not define matching.

**Decision needed:** Does `q` match an exact canonical key, a prefix, or a substring? Is it case-insensitive? How are `%` and `_` handled? What does an empty/whitespace-only query do? Is there a maximum length?

**Why it matters:** This determines the SQL predicate, index usability, the client search experience, and tests. A naive `LIKE '%q%'` without canonicalization misses Persian/Arabic variants; without escaping it treats user input as wildcards; with a prefix-only rule it may surprise users who search a middle word.

**Options:**

- **A. Canonical substring match on `name_key` (contains), case-insensitive by canonicalization; `%` and `_` escaped as literals; empty/whitespace-only means no filter; max 100 characters.**
- **B. Canonical prefix match (`name_key LIKE 'q%'`), which can use the unique index and is faster for large lists.**
- **C. Exact canonical match, which is the most predictable but least useful for search.**

**Trade-offs:**

- **A** is the most user-friendly and matches “find a category by part of its name.” It cannot use the btree index efficiently for leading-wildcard queries, but per-user category counts are expected to be small and pagination limits the result. Escaping is required.
- **B** is index-friendly and fast but fails when the user remembers a middle word (for example searching “work” for “Deep work”).
- **C** is simple but is not really search.

**Recommendation (proposal only — not approved):** **A — canonical substring match, literal `%`/`_`, empty query means no filter, max 100 characters.** Justification: category lists are small, findability matters more than index optimality at this scale, and canonicalization ensures Persian/Arabic variants match. If profiling later shows a problem, add a trigram index or switch to prefix matching as a separate decision.

**Impact:**

- **UX:** Users can search any part of a name; results match Persian/Arabic variants.
- **Business:** No ownership/uniqueness impact.
- **API:** `q` is trimmed and canonicalized; overlong `q` returns `400`.
- **Data:** Uses `name_key`; a trigram index is optional and deferred.

**Priority:** **Blocking (P0).**

---

### OQ-CAT-07 — Delete confirmation and warning copy

**Source:** Feature specification `§6.4`, `FR-CAT-042`, `AC-CAT-UI-05`; main spec §2.5 only says delete cascades assignments and never deletes tasks.

**Decision needed:** Does deleting a category require confirmation? What does the confirmation say? Is there an undo? Is deletion immediate or deferred?

**Why it matters:** Deleting a category is irreversible and removes assignments from tasks. Users need to understand that tasks are not deleted but will lose the category. A confirmation reduces accidental data loss; an undo pattern would require a different data model (soft delete or delayed hard delete) that the main specification does not define.

**Options:**

- **A. A custom confirmation dialog with explicit copy: “Tasks in this category will not be deleted. They will no longer have this category.” Cancel and destructive Delete actions; no undo; the row is removed after `204`.**
- **B. Swipe-to-delete with an undo snackbar.** This requires a delayed delete or a restore endpoint, neither of which is approved.
- **C. No confirmation.** This is fast but risks accidental loss of assignments and is not acceptable for a destructive action.

**Trade-offs:**

- **A** is clear, accessible, and matches the approved hard-delete contract. It adds one tap and a modal component.
- **B** gives a modern UX but conflicts with immediate hard delete and requires new product/API behavior (restore or soft delete for categories).
- **C** is the least safe.

**Recommendation (proposal only — not approved):** **A — confirmation dialog with explicit non-destructive-task copy, no undo.** Justification: it matches the approved hard-delete behavior, prevents accidental deletion, and avoids inventing a category restore feature. Use a cross-platform modal rather than a native-only alert so the copy and accessibility are consistent on iOS, Android, and web preview.

**Impact:**

- **UX:** One confirmation step; clear consequences; no undo.
- **Business:** Reduces accidental assignment loss; no new restore contract.
- **API:** No change; the client sends `DELETE` only after confirmation.
- **Data:** No soft-delete column; hard delete remains.

**Priority:** **Important (P1).**

---

### OQ-CAT-08 — Task counts in category responses

**Source:** Feature specification `§1.4`, `§7.3`, `BR-CAT-09`; main spec does not include a count in the category representation.

**Decision needed:** Should `GET /categories` or `GET /categories/:id` return a `taskCount` (or similar) field? If so, does it count active tasks, trashed tasks, or both?

**Why it matters:** Counts are useful for a category list (“Work · 12 tasks”) but require a join/aggregation against `tasks` and `task_categories`, which do not exist yet. They also raise questions about trashed tasks, deleted categories, and performance. Adding them later is a representation change that the frontend and tests must absorb.

**Options:**

- **A. No task counts in the MVP.** The category resource is exactly `{ id, name, color, createdAt, updatedAt }`.
- **B. Add `taskCount` in the category list/detail, counting active tasks only.** This requires the Tasks feature and an aggregate query.
- **C. Add a separate `GET /categories/stats` endpoint.** This keeps the resource lean but adds an endpoint not in the main specification.

**Trade-offs:**

- **A** keeps the category contract independent of Tasks and avoids an empty/meaningless count before task assignment exists.
- **B** improves the list’s usefulness but couples Categories to Tasks and needs a clear trashed-task rule.
- **C** avoids changing the resource but adds a new endpoint and a second request.

**Recommendation (proposal only — not approved):** **A — no task counts in the MVP; defer B until the Tasks feature exists and the Product Owner defines whether trashed tasks count.** Justification: the main specification does not include counts, and implementing them now would require a table that this feature must not create.

**Impact:**

- **UX:** The list shows names/colors only; no count badges.
- **Business:** No analytics/usage signal in the MVP.
- **API:** No new field or endpoint.
- **Data:** No join/aggregation; avoids a dependency on `tasks`.

**Priority:** **Deferred (P2).**

---

### OQ-CAT-09 — PATCH no-op and DELETE idempotency

**Source:** Feature specification `§7.7`, `§7.8`, `FR-CAT-027`, `FR-CAT-032`, `AC-CAT-UPDATE-06`, `AC-CAT-DELETE-02`; main spec defines `204` delete but not second-delete or no-op PATCH behavior.

**Decision needed:** What happens when a PATCH changes nothing (for example the same name and color, or only whitespace/case changes that canonicalize to the same key)? What happens when a PATCH body is empty? What happens when DELETE is called twice?

**Why it matters:** The client needs deterministic behavior for double-taps, stale screens, and retries. The API contract and tests need a stable status. A no-op PATCH that returns `409` would be surprising; a second DELETE that returns `204` can hide a stale UI; an empty PATCH that returns `200` would silently do nothing.

**Options:**

- **A. No-op PATCH (at least one field supplied, but values are unchanged) → `200` with the current resource; empty PATCH (no fields) → `400 VALIDATION_ERROR`; second DELETE → `404 NOT_FOUND`.**
- **B. No-op PATCH → `400 VALIDATION_ERROR`; second DELETE → `204 No Content` (idempotent).**
- **C. No-op PATCH → `200`; second DELETE → `204`.**

**Trade-offs:**

- **A** is explicit: an empty request is a client bug, a no-op update is harmless, and a second delete means the resource is gone. It matches the ownership convention that missing resources are `404`.
- **B** treats PATCH as “must change something” and DELETE as idempotent. It is defensible but makes a double-tap delete look successful even if another device already deleted it.
- **C** is the most forgiving but hides stale state and makes the second delete indistinguishable from the first.

**Recommendation (proposal only — not approved):** **A — no-op PATCH `200`, empty PATCH `400`, second DELETE `404`.** Justification: it gives clients a clear “nothing to change” success, rejects malformed empty updates, and surfaces a stale screen on delete so the client can refresh. The client treats `404` on delete as “already gone” and refreshes the list.

**Impact:**

- **UX:** Double-tap delete refreshes the list instead of showing a false success; no-op save is harmless.
- **Business:** No data-loss impact.
- **API:** Status behavior is frozen for PATCH and DELETE.
- **Data:** No schema change; no soft delete.

**Priority:** **Blocking (P0).**

---

## 5. Remaining decisions

These items are Important or Deferred. They do not prevent the initial Technical Design, but they must be decided before the related UX or production work is declared complete.

---

### OQ-CAT-10 — Default categories and empty-state provisioning

**Source:** Feature specification `§6.5`, `BR-CAT-08`, `AC-CAT-UI-01`; main spec does not mention default categories.

**Decision needed:** Does a new user get default categories (for example Personal, Work)? If yes, when are they created: at registration, at first category-screen visit, or by a migration? If no, what does the empty state say?

**Why it matters:** Default categories affect first-run UX, data seeding, idempotency, localization, and deletion/re-creation behavior. Auto-provisioning at registration couples Categories to the Authentication registration flow; first-visit provisioning adds a write on a GET-like screen; no defaults keeps the feature simple.

**Options:**

- **A. No default categories. The first-run empty state explains categories and offers a create CTA.**
- **B. Seed a small localized set on the first category-screen visit, only if the user has never had categories.**
- **C. Seed defaults at registration.**

**Trade-offs:**

- **A** is the simplest and avoids surprising data, but new users must create their first category manually.
- **B** improves first-run usefulness but adds a write path, an idempotency flag (to avoid re-seeding after deletion), and localization questions.
- **C** couples Categories to registration and changes the Authentication transaction/contract; it is the least desirable.

**Recommendation (proposal only — not approved):** **A — no default categories; a clear empty state with a create CTA.** Justification: the main specification does not define defaults, the feature is small enough to start empty, and this avoids coupling to registration or adding a hidden write. If defaults are desired later, choose B with an explicit “has been seeded” flag.

**Impact:**

- **UX:** New users see an explanatory empty state and a create action.
- **Business:** No automatic data; users choose their own taxonomy.
- **API:** No new endpoint or seed behavior.
- **Data:** No seed rows; no migration data.

**Priority:** **Important (P1).**

---

### OQ-CAT-11 — Color selection UX

**Source:** Feature specification `§5.1`, `FR-CAT-041`, `AC-CAT-UI-07`; main spec only says “optional validated color.”

**Decision needed:** Does the UI offer a curated preset palette, a free-form hex input, or a full color picker? Can the user choose “no color”? How are selected colors and contrast handled?

**Why it matters:** The color control determines the form complexity, accessibility, and whether invalid values can be entered. A full picker adds a dependency; a free hex input requires LTR handling and validation; a preset palette is simple and consistent with the design tokens.

**Options:**

- **A. A curated preset palette (for example 8–10 swatches) plus a “No color” option. The API still accepts any valid `#RRGGBB` for future use.**
- **B. Preset palette plus a custom hex input.** More flexible but adds validation, LTR input behavior, and error states.
- **C. A full third-party color picker.** The most flexible but adds a dependency and significant accessibility/complexity cost.

**Trade-offs:**

- **A** is accessible, fast, and consistent with the existing theme. It limits choice but covers most users.
- **B** gives power users flexibility at the cost of more UI and validation.
- **C** is not justified for a small category feature.

**Recommendation (proposal only — not approved):** **A — curated preset palette plus “No color”; no free hex input in the MVP.** Justification: it keeps the form simple and accessible, avoids invalid input, and matches the existing curated category swatch palette. The app-wide purple/indigo theme is a separate brand treatment; category colors remain user-selected metadata. The API format decision (`OQ-CAT-03`) remains broader so custom colors can be added later without a contract change.

**Impact:**

- **UX:** Fast color selection; no typing; clear selected state; “No color” is explicit.
- **Business:** Consistent visual taxonomy; no dependency.
- **API:** No change; the client sends a preset hex or omits color.
- **Data:** No change.

**Priority:** **Important (P1).**

---

### OQ-CAT-12 — Navigation entry point and screen placement

**Source:** Feature specification `§4.8`, `FR-CAT-039`, `AC-CAT-UI-11`; the current app shell has only `/(app)/home`.

**Decision needed:** Where do users find Categories? Is it a bottom tab, a card/button on Home, a Settings subpage, or part of the future Tasks screen? What routes are used?

**Why it matters:** Navigation affects the app shell, deep links, the empty-state CTA, and future feature placement. A bottom tab commits shell space before Tasks/Dashboard exist; a Home entry is reversible and low-risk.

**Options:**

- **A. Add a Categories card/button on the authenticated Home screen, leading to a dedicated stack: `/(app)/categories`, `/(app)/categories/new`, `/(app)/categories/[categoryId]`.**
- **B. Add a bottom tab for Categories now.** This changes the app shell and reserves navigation space before Tasks/Dashboard.
- **C. Put Categories under a Settings/Profile subpage.** This hides a primary organizational feature behind settings.

**Trade-offs:**

- **A** is discoverable, reversible, and does not commit the future tab bar. It adds one Home entry and three routes.
- **B** is the most discoverable but premature; the shell currently has no tab bar and the future information architecture is not decided.
- **C** is the least discoverable and does not match the feature’s importance.

**Recommendation (proposal only — not approved):** **A — Home entry card/button plus dedicated category stack screens.** Justification: it makes Categories reachable without prematurely freezing the app’s tab architecture, and the routes can later move under a tab or Tasks section without changing the category API.

**Impact:**

- **UX:** One extra tap from Home; clear back navigation.
- **Business:** No change.
- **API:** No change.
- **Data:** No change.

**Priority:** **Important (P1).**

---

### OQ-CAT-13 — Offline, caching, and optimistic updates

**Source:** Feature specification `FR-CAT-045`, `AC-CAT-UI-08/09`; main spec does not define offline behavior.

**Decision needed:** Is the category feature online-only? Does the client cache categories? Does it apply optimistic create/update/delete, or wait for the server? How does it refresh after returning from a form?

**Why it matters:** This determines the client state architecture, error/rollback behavior, and test complexity. Optimistic updates require rollback on `409`/`404` and can show data that the server rejected. Caching adds invalidation rules.

**Options:**

- **A. Online-only; no persistent cache; refetch on screen focus; show pending states; no optimistic mutations.**
- **B. In-memory cache plus optimistic mutations with rollback.**
- **C. Persistent offline cache and a mutation queue.**

**Trade-offs:**

- **A** is simple, predictable, and consistent with the server as the source of truth. It requires a network for every change and shows a short pending state.
- **B** feels faster but adds rollback complexity and can conflict with canonicalization/`409` handling.
- **C** is the most complex and is not justified for the MVP.

**Recommendation (proposal only — not approved):** **A — online-only, refetch on focus, no optimistic mutations.** Justification: it keeps the server authoritative, makes `409`/`404` handling straightforward, and avoids inventing offline semantics that the main specification does not define.

**Impact:**

- **UX:** Brief loading states; changes appear after server confirmation; no offline editing.
- **Business:** No offline promise.
- **API:** No change.
- **Data:** No client cache or queue.

**Priority:** **Deferred (P2).**

---

### OQ-CAT-14 — Maximum categories per user

**Source:** Feature specification `§1.4`, `§5`, `OQ-CAT-04`; main spec does not define a cap.

**Decision needed:** Is there a maximum number of categories per user? If yes, what is it, and what error is returned when exceeded?

**Why it matters:** A cap limits abuse and keeps list/pagination bounded, but it adds a new error condition and a count query. The main specification has no cap and no rate-limiting contract for this feature.

**Options:**

- **A. No hard cap in the MVP; pagination bounds the response. Revisit with project-wide rate limiting.**
- **B. Cap at 100 categories per user; return `400 VALIDATION_ERROR` or a new `409` code when exceeded.**
- **C. Cap at 500 categories per user.** This is effectively no cap for normal use but still adds a check.

**Trade-offs:**

- **A** is the simplest and matches the current specification, but does not prevent a scripted user from creating many rows.
- **B** protects the database but adds a new error condition and a count on every create; the error code/status is not approved.
- **C** is a middle ground but still adds the same complexity for little practical benefit.

**Recommendation (proposal only — not approved):** **A — no hard cap in the MVP; rely on pagination and revisit when rate limiting is designed.** Justification: the main specification does not define a cap or an error for it, and adding one now would require a new contract decision. If abuse becomes a concern, choose B with an explicitly approved error code.

**Impact:**

- **UX:** No “limit reached” state.
- **Business:** No artificial limit; abuse handling deferred.
- **API:** No new error code.
- **Data:** No count query on create.

**Priority:** **Deferred (P2).**

---

## 6. Minimum decision set to start Technical Design

Technical Design for Categories may start only after the six Blocking items are decided. The planning confirmation (`OQ-CAT-01`) should also be resolved before repository numbering or cross-feature links are finalized, but it does not block the category design itself. The Important items can be decided in parallel with design, but the related UX cannot be declared complete until they are resolved.

**Blocking set (required before freezing the design):**

| Order | OQ | Why it matters | Status |
|---:|---|---|---|
| 1 | `OQ-CAT-04` | Defines the resource shape, statuses, list envelope, and pagination. | Open |
| 2 | `OQ-CAT-05` | Defines the order and cursor payload. | Open |
| 3 | `OQ-CAT-06` | Defines the search predicate and query behavior. | Open |
| 4 | `OQ-CAT-02` | Defines name validation and boundary tests. | Open |
| 5 | `OQ-CAT-03` | Defines color validation and clearing. | Open |
| 6 | `OQ-CAT-09` | Defines no-op PATCH and second-DELETE behavior. | Open |

**Planning confirmation (before numbering/links are finalized):**

- `OQ-CAT-01` — confirms Categories as Feature 02 and the order before Tasks.

After the blocking set, the Important items can be decided before the related frontend work is completed:

- `OQ-CAT-07` — before the delete UI is finalized.
- `OQ-CAT-10` — before the first-run empty state is finalized.
- `OQ-CAT-11` — before the color picker is finalized.
- `OQ-CAT-12` — before the app-shell entry point is finalized.

Deferred items can be decided before production hardening:

- `OQ-CAT-08`, `OQ-CAT-13`, `OQ-CAT-14`.

---

## 7. Decision log

Record only explicit Product Owner decisions here. An empty row means the question remains **Open**. No row is filled in this brief.

| OQ | Decision (option or modified option) | Rationale | Documents to update | Decided by | Date |
|---|---|---|---|---|---|
| `OQ-CAT-01` | | | | | |
| `OQ-CAT-02` | | | | | |
| `OQ-CAT-03` | | | | | |
| `OQ-CAT-04` | | | | | |
| `OQ-CAT-05` | | | | | |
| `OQ-CAT-06` | | | | | |
| `OQ-CAT-07` | | | | | |
| `OQ-CAT-08` | | | | | |
| `OQ-CAT-09` | | | | | |
| `OQ-CAT-10` | | | | | |
| `OQ-CAT-11` | | | | | |
| `OQ-CAT-12` | | | | | |
| `OQ-CAT-13` | | | | | |
| `OQ-CAT-14` | | | | | |

### 7.1 Sign-off checklist

- [ ] Every blocking OQ has an explicit decision.
- [ ] Every Important OQ is either decided or explicitly deferred to a named milestone.
- [ ] Every Deferred OQ is either decided or explicitly accepted as deferred.
- [ ] No decision contradicts `docs/specification.md`.
- [ ] Any new error code, HTTP status, request field, or response field has been approved for the main specification.
- [ ] Any decision that changes a contract has been reflected in the feature specification and Technical Design.
- [ ] The decision log contains no recommendation treated as approved.

### 7.2 Provisional implementation decisions (not Product Owner approved)

Feature 02 was implemented before the Product Owner signed off on the Open Questions. To avoid blocking delivery, the team applied the recommendations in this document as **provisional** decisions. They are recorded here for traceability only; they do not replace the explicit decisions required in §7 and are expected to be confirmed or revised during review.

| OQ | Provisional decision applied | Basis | Provisional? | Date |
|---|---|---|---|---|
| `OQ-CAT-01` | Categories is Feature 02, implemented before Tasks (Feature 03). | Documented feature order. | Yes | 2026-12-07 |
| `OQ-CAT-02` | Trim; 1–50 Unicode code points; reject control/line-separator/bidi-override characters; allow letters, digits, spaces, punctuation, emoji, ZWNJ/ZWJ; reject canonical-empty; preserve internal spaces in the visible name. | Recommendation in §OQ-CAT-02. | Yes | 2026-12-07 |
| `OQ-CAT-03` | Optional `#RRGGBB`; uppercase normalization; `null` clears on PATCH; no alpha, named, or 3-digit colors; colors are not unique. | Recommendation in §OQ-CAT-03. | Yes | 2026-12-07 |
| `OQ-CAT-04` | Direct resource `{id,name,color,createdAt,updatedAt}`; `POST 201`, `GET/PATCH 200`, `DELETE 204`; list `{items,nextCursor}`; `limit` default 50 / max 100; opaque cursor. | Recommendation in §OQ-CAT-04. | Yes | 2026-12-07 |
| `OQ-CAT-05` | Default sort `createdAt DESC, id DESC`; cursor is base64url JSON `{v:1,id}`; cursor row must be owned; deleted cursor row returns `400 VALIDATION_ERROR`. | Recommendation in §OQ-CAT-05. | Yes | 2026-12-07 |
| `OQ-CAT-06` | `q` trimmed and canonicalized; substring match on `name_key`; literal `%`/`_`; empty means no filter; max 100 characters. | Recommendation in §OQ-CAT-06. | Yes | 2026-12-07 |
| `OQ-CAT-07` | Destructive confirmation states that tasks in the category are **not** deleted and only lose the category link. | Recommendation in §OQ-CAT-07. | Yes | 2026-12-07 |
| `OQ-CAT-08` | No task counts in category responses; no task-count badge in the MVP. | Recommendation in §OQ-CAT-08. | Yes | 2026-12-07 |
| `OQ-CAT-09` | PATCH no-op returns `200` with the current resource; empty PATCH returns `400`; second DELETE returns `404`. | Recommendation in §OQ-CAT-09. | Yes | 2026-12-07 |
| `OQ-CAT-10` | No default or seeded categories; first run shows an empty state with a create action. | Recommendation in §OQ-CAT-10. | Yes | 2026-12-07 |
| `OQ-CAT-11` | Curated preset palette plus a “No color” option; no free hex input in the MVP. | Recommendation in §OQ-CAT-11. | Yes | 2026-12-07 |
| `OQ-CAT-12` | Home entry card/button opens a dedicated Categories stack (`/(app)/categories`, `new`, `[categoryId]`). | Recommendation in §OQ-CAT-12. | Yes | 2026-12-07 |
| `OQ-CAT-13` | Online-only; refetch on focus; no optimistic mutations or offline queue. | Recommendation in §OQ-CAT-13. | Yes | 2026-12-07 |
| `OQ-CAT-14` | No maximum number of categories per user in the MVP. | Recommendation in §OQ-CAT-14. | Yes | 2026-12-07 |

**Assumption used during implementation:** the API error envelope, auth middleware, and refresh behaviour from Feature 01 are reused unchanged; the Categories backend adds no new error taxonomy beyond `VALIDATION_ERROR`, `NOT_FOUND`, `CONFLICT` (may already exist for auth), and the existing envelope.
