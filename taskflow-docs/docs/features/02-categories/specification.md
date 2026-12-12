# TaskFlow — Categories Feature Specification

| Field | Value |
|---|---|
| Feature ID | `02-categories` |
| Status | **Draft for product and technical review — not Product Owner approved; current code is provisional** |
| Feature owner | Product Owner |
| Source of truth | [`docs/specification.md`](../../specification.md) |
| Related architecture | [`docs/architecture/system-architecture.md`](../../architecture/system-architecture.md) |
| Authentication dependency | [`docs/features/01-authentication/specification.md`](../01-authentication/specification.md) |
| Product decisions | [`product-decisions.md`](product-decisions.md) |
| Technical design | [`technical-design.md`](technical-design.md) |
| Implementation status | Category API, frontend flows, canonicalization, and migrations exist and use provisional recommendations. All 14 product OQs remain open. Frontend checks pass; backend unit/schema tests pass, while Prisma/database and integration behavior remain unverified. See `technical-design.md` and the system architecture. |

> **Authority note.** This document defines the product behavior of the Categories feature. It is subordinate to the approved main specification in `docs/specification.md`. If this document and the main specification conflict, the main specification wins and this document must be corrected. This document does not replace the main specification and does not restate unrelated Task, Dashboard, Search, Trash, Profile, or Session features.

> **Decision status note.** No product decision in this document is approved merely because a recommendation appears here, in `product-decisions.md`, or in current code. Items marked **Proposed** depend on an open question (`OQ-CAT-*`) and remain proposals until the Product Owner records a decision in the decision log. Acceptance criteria marked **†** depend on an open OQ. The implementation uses some proposed choices provisionally; that does not alter their status.

> **Sequencing note.** The main specification does not assign feature numbers. The recommended order is `01-authentication` (approved and implemented), `02-categories`, `03-tasks`, then dashboard/trash/search and remaining account features. The rationale is that the approved Task contract already references `categoryIds`, `categories`, and `task_categories`; Categories must therefore exist before Tasks can be delivered without placeholder behavior or a later contract change. This placement is itself a planning recommendation and is recorded as `OQ-CAT-01`.

---

## 0. Terminology and Conventions

| Term | Meaning in this document |
|---|---|
| Category | A user-owned label used to group tasks. A category may have zero or many tasks. |
| Category name | The user-visible display string stored in `categories.name`. |
| Canonical key | The internal, trigger-maintained value in `categories.name_key`, produced by `app_canonicalize_text(name)`. |
| Canonicalization | The shared normalization procedure in main spec §3 that makes Persian/Arabic variants, digit forms, whitespace, and Latin case compare consistently. |
| Category color | An optional user-visible color value. Its API format is an open decision (`OQ-CAT-03`). |
| Assignment | A row in the `task_categories` join table linking one task to one category; the table is created by the Tasks migration. |
| Owner | The authenticated user identified by the access token; every category belongs to exactly one owner. |
| Category resource | The API representation of one category. Its field set is proposed in `OQ-CAT-04`. |

**Conventions**

- `MUST`, `MUST NOT`, `SHOULD`, and `MAY` are requirement keywords.
- Endpoint paths use the approved API base `/api/v1`.
- Normative references point to `docs/specification.md` sections (for example “main spec §2.5”).
- Requirements derived from the main specification but not stated verbatim are marked **derived**.
- Open product decisions are listed in §14 and are not silently decided by this document.
- Implementation mechanisms (frameworks, libraries, module layout, SQL, state management, component structure) belong to Technical Design and are intentionally excluded here.
- **Contract status legend:** **Approved** = fixed by the main specification or an approved decision; **Derived** = a necessary consequence of approved behavior; **Proposed** = a recommendation pending an open OQ and not approved.

---

## 1. Feature Overview and Goals

### 1.1 Overview

Categories give a user a lightweight way to group tasks. A user can create, list, search, rename, recolor, and delete their own categories. Categories are private to their owner and are never shared between users.

The feature is deliberately small, but it carries two architectural responsibilities that later features depend on:

1. **Canonical uniqueness.** Two category names that are equivalent after the approved canonicalization procedure (for example Arabic Yeh versus Persian Yeh, Arabic Kaf versus Persian Kaf, Persian/Arabic digits versus ASCII digits, or Latin case variants) must be treated as the same name for uniqueness. The database is the final authority; application checks are advisory.
2. **Safe deletion.** Deleting a category removes only its task assignments. It must never delete tasks. The `task_categories` foreign keys are created in the Tasks migration and enforce this guarantee.

**Current implementation and verification.** Category CRUD/search/pagination, frontend flows, canonicalization, and the related database constraints exist in source. Some open-question recommendations were implemented provisionally; all 14 `OQ-CAT-*` questions remain open. The frontend suite, typecheck, and lint pass, and category schema/cursor unit tests pass. PostgreSQL constraints and HTTP integration behavior were not verified in this mission because no safe test database was available; see the technical design and system architecture.

### 1.2 Problem

Without categories, tasks can only be organized by status, priority, and due date. Users who want to separate work, personal, study, or project tasks have no user-defined grouping. Adding free-text labels directly to tasks would create inconsistent duplicates (for example “کار”, “كار”, and “کار ” with different Arabic/Persian characters or spacing), make filtering unreliable, and make deletion semantics dangerous if removing a label could remove tasks.

Categories solve this by making the label a first-class, user-owned resource with canonical uniqueness and an explicit, non-destructive deletion contract.

### 1.3 Goals

| Goal | Description |
|---|---|
| G1 — User-owned grouping | Let an authenticated user create and manage categories that are visible only to that user. |
| G2 — Canonical uniqueness | Prevent duplicate category names per user after the approved canonicalization procedure, including Persian/Arabic character variants, digit forms, whitespace, and Latin case. |
| G3 — Safe deletion | Delete a category without deleting any task; only its assignments are removed. |
| G4 — Findability | Let a user list categories in a deterministic order and search them with a canonicalized query. |
| G5 — Contract readiness for Tasks | Freeze the category representation and ownership rules that the approved Task contract already references through `categoryIds` and `categories`. |
| G6 — Persian-first, accessible UI | Provide a usable category management experience in Persian RTL and English LTR, with accessible touch targets, labels, states, and destructive-action confirmation. |
| G7 — No data leakage | Never expose another user’s categories, internal canonical keys, or implementation details. |

### 1.4 Non-goals

Categories does not define:

- Task creation, editing, deletion, restore, search, sorting, filtering by category, or assignment of categories to tasks. Those belong to the Tasks feature.
- The physical `task_categories` table and its foreign keys are outside the Categories migration; they are created with Tasks because the table references task records.
- Dashboard summaries, trash behavior, global search, or category-based analytics.
- Nested categories, tags, labels with multiple values per task, category sharing, collaboration, or public categories.
- Default/seed categories, category templates, import/export, bulk operations, or category archiving.
- Category task counts or usage statistics in the MVP.
- Offline editing, background synchronization, or conflict resolution.
- Admin, moderation, or cross-user category management.
- Rate limiting and abuse infrastructure (a project-wide concern; see `OQ-CAT-14` for a possible per-user cap).

---

## 2. Scope

### 2.1 In Scope

| Area | Included behavior |
|---|---|
| Create | `POST /api/v1/categories` with a required name and optional color; trim, validate, canonicalize, and enforce per-user uniqueness. |
| List | `GET /api/v1/categories` for the authenticated user, with optional canonical search and pagination. |
| Detail | `GET /api/v1/categories/:categoryId` scoped to the owner; missing or foreign categories return `404 NOT_FOUND`. |
| Update | `PATCH /api/v1/categories/:categoryId` for partial name and/or color changes; canonical uniqueness on rename. |
| Delete | `DELETE /api/v1/categories/:categoryId`; hard-delete the category; never delete tasks; existing task assignments cascade only. |
| Ownership and authorization | Every operation is scoped by the authenticated `user_id`; no cross-user access or existence disclosure. |
| Canonicalization | Shared `app_canonicalize_text()` function and a trigger that maintains `name_key`; database unique index as final authority. |
| Data model | `categories` table, constraints, indexes, trigger, and migration; no `task_categories` table in this feature. |
| Validation and errors | Approved error envelope and codes, including `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`, and `409 CATEGORY_NAME_TAKEN`. |
| Frontend | Category list, search, empty/loading/error states, create form, edit form, delete confirmation, and navigation entry point. |
| Localization and accessibility | Persian default RTL, English LTR, accessible labels/roles/states, 44 px touch targets, contrast-safe color rendering. |
| Acceptance and testing | Testable acceptance criteria, backend unit/integration/API tests, frontend component/integration tests, and manual checks. |

### 2.2 Out of Scope

The following are explicitly **not** part of this feature:

- Creating, editing, deleting, restoring, searching, or filtering tasks.
- Assigning categories to tasks; validating `categoryIds` on task create/update; replacing assignments atomically.
- Creating `task_categories`, its composite foreign keys, or its indexes. This is a Tasks-feature migration because it references `tasks`.
- Category task counts, “most used” sorting, analytics, or dashboard widgets.
- Default categories created at registration or first login.
- Category sharing, collaboration, roles, or public visibility.
- Category icons, images, descriptions, nested hierarchies, ordering by drag-and-drop, or pinned/favorite categories.
- Bulk create/update/delete, import/export, or CSV support.
- Offline mode, optimistic mutation queues, or conflict resolution beyond last-write-wins.
- Rate limiting, abuse detection, audit tables, or administrative controls.
- Any endpoint or behavior not defined in the approved main specification, unless a product decision explicitly adds it.

### 2.3 Scope Boundary Requiring Product-Owner Confirmation

The main specification defines category endpoints and the category data model, but it does not define several contract details that implementation needs: the category response shape, list envelope and pagination parameter names, default sort order, search matching semantics, name length, color format, PATCH/DELETE no-op behavior, and UI entry point. These are recorded as open questions in §14 and analyzed in `product-decisions.md`.

This specification deliberately distinguishes approved behavior from proposed behavior so that reviewers do not mistake a recommendation for a decision.

---

## 3. User Stories

| ID | User story | Primary acceptance criteria |
|---|---|---|
| US-CAT-01 | As an authenticated user, I want to see a list of my categories so that I know how my tasks can be grouped. | AC-CAT-LIST-01, AC-CAT-UI-01 |
| US-CAT-02 | As an authenticated user, I want to create a category with a name and optional color so that I can organize related tasks. | AC-CAT-CREATE-01, AC-CAT-UI-02 |
| US-CAT-03 | As an authenticated user, I want duplicate names to be rejected consistently, even when they differ only by Persian/Arabic characters, digits, spacing, or Latin case, so that my list stays clean. | AC-CAT-CREATE-03, AC-CAT-CREATE-04, AC-CAT-CANON-01 |
| US-CAT-04 | As an authenticated user, I want to rename or recolor a category so that it stays meaningful as my work changes. | AC-CAT-UPDATE-01, AC-CAT-UPDATE-02, AC-CAT-UI-04 |
| US-CAT-05 | As an authenticated user, I want to delete a category without losing my tasks so that cleanup is safe. | AC-CAT-DELETE-01, AC-CAT-DELETE-03, AC-CAT-UI-05 |
| US-CAT-06 | As an authenticated user, I want to search my categories so that I can find one quickly when the list grows. | AC-CAT-LIST-02, AC-CAT-LIST-03, AC-CAT-UI-08 |
| US-CAT-07 | As a Persian-speaking user, I want the category screens to be RTL, readable, and accessible in Persian, with an English option. | AC-CAT-UI-06, AC-CAT-UI-07 |
| US-CAT-08 | As an authenticated user, I want an empty state that explains what categories are and lets me create the first one. | AC-CAT-UI-01, AC-CAT-LIST-05 |
| US-CAT-09 | As an authenticated user, I want my categories to remain private so that another account cannot read or change them. | AC-CAT-AUTH-02, AC-CAT-SEC-01 |
| US-CAT-10 | As a user with many categories, I want the list to load predictably and paginate without duplicates or omissions. | AC-CAT-LIST-04, AC-CAT-UI-09 |

---

## 4. Functional Requirements

### 4.1 Authentication and Ownership

| ID | Requirement | Status |
|---|---|---|
| FR-CAT-001 | Every category endpoint MUST require a valid access token using the existing authentication middleware. Missing, malformed, or expired access tokens MUST return `401 UNAUTHORIZED` with the approved error envelope. | Approved (main spec §2.1, §2.7) |
| FR-CAT-002 | Every category read or write MUST be scoped to the authenticated `user_id`. A category owned by another user MUST be treated as missing and MUST return `404 NOT_FOUND`, never `403 FORBIDDEN` and never its data. | Approved (main spec §2.7 ownership convention) |
| FR-CAT-003 | The API MUST NOT accept a client-supplied `userId`, `nameKey`, `createdAt`, or `updatedAt` as writable category fields. Ownership comes only from the access token; timestamps and canonical keys are server-managed. | Derived |

### 4.2 Create

| ID | Requirement | Status |
|---|---|---|
| FR-CAT-004 | `POST /api/v1/categories` MUST accept `{ name, color? }` and create one category for the authenticated user. | Approved (main spec §2.5) |
| FR-CAT-005 | `name` MUST be required, trimmed, non-empty, and validated according to §5. The stored `name` MUST preserve the user-visible trimmed string; `name_key` MUST be generated by the database trigger. | Approved + Proposed (name limits in `OQ-CAT-02`) |
| FR-CAT-006 | `color` MUST be optional. If omitted, the category MUST be stored with no color (`null`). If supplied, it MUST pass the approved format rule. | Approved + Proposed (format in `OQ-CAT-03`) |
| FR-CAT-007 | A successful create MUST return `201 Created` with the category resource. The exact envelope and status are proposed in `OQ-CAT-04`. | Proposed (`OQ-CAT-04`) |
| FR-CAT-008 | If the canonical name already exists for the same user, the request MUST fail with `409 CATEGORY_NAME_TAKEN` and MUST NOT create or mutate a category. The database unique constraint is the final authority. | Approved (main spec §2.5, §4.2) |
| FR-CAT-009 | The same canonical name MAY be used by different users; uniqueness is per user, not global. | Derived (main spec §1.5, §4.2) |
| FR-CAT-010 | A name that canonicalizes to an empty string (for example only diacritics, tatweel, ZWNJ, or whitespace) MUST be rejected with `400 VALIDATION_ERROR`. | Derived from canonicalization and uniqueness rules |

### 4.3 List and Search

| ID | Requirement | Status |
|---|---|---|
| FR-CAT-011 | `GET /api/v1/categories` MUST return only the authenticated user’s categories. | Approved (main spec §2.5) |
| FR-CAT-012 | The list MUST support an optional search query `q`. The query MUST be canonicalized with the same procedure as `name_key` before matching. | Approved (main spec §3, §3.3) + Proposed semantics (`OQ-CAT-06`) |
| FR-CAT-013 | The list MUST support pagination. Parameter names, defaults, maximums, cursor/offset shape, and response envelope are proposed in `OQ-CAT-04`. | Approved that pagination exists + Proposed contract |
| FR-CAT-014 | The list MUST use a deterministic order. The proposed default is `createdAt DESC, id DESC`; alternatives and the final decision are in `OQ-CAT-05`. | Proposed (`OQ-CAT-05`) |
| FR-CAT-015 | An empty result MUST return a successful empty list, not `404`. | Derived |
| FR-CAT-016 | Search MUST treat `%` and `_` as literal characters, not SQL wildcards. | Derived security/correctness rule |
| FR-CAT-017 | An omitted, empty, or whitespace-only `q` MUST apply no search filter. | Proposed (`OQ-CAT-06`) |
| FR-CAT-018 | The list MUST NOT expose `name_key`, `user_id`, or any other internal field. | Derived |

### 4.4 Detail

| ID | Requirement | Status |
|---|---|---|
| FR-CAT-019 | `GET /api/v1/categories/:categoryId` MUST return the category when it exists and belongs to the authenticated user. | Approved (main spec §2.5) |
| FR-CAT-020 | A missing category, a category owned by another user, or a deleted category MUST return `404 NOT_FOUND` without disclosing which condition occurred. | Approved + Derived |
| FR-CAT-021 | A syntactically invalid `categoryId` (not a UUID) MUST return `400 VALIDATION_ERROR`. | Derived from approved UUID validation error |

### 4.5 Update

| ID | Requirement | Status |
|---|---|---|
| FR-CAT-022 | `PATCH /api/v1/categories/:categoryId` MUST accept a partial body containing `name` and/or `color`. | Approved (main spec §2.5) |
| FR-CAT-023 | A PATCH with neither `name` nor `color` MUST return `400 VALIDATION_ERROR`. | Derived |
| FR-CAT-024 | When `name` is supplied, it MUST be validated and canonicalized exactly as on create. A conflict with another category of the same user MUST return `409 CATEGORY_NAME_TAKEN` and MUST leave the existing category unchanged. | Approved (main spec §2.5) |
| FR-CAT-025 | When `color` is supplied as a valid value, it MUST replace the stored color. When supplied as `null`, it MUST clear the stored color. | Proposed (`OQ-CAT-03`) |
| FR-CAT-026 | Updating a category MUST update `updated_at`. | Derived (main spec §1.5) |
| FR-CAT-027 | A PATCH that changes nothing MAY return the current category without an error, or MAY return `400 VALIDATION_ERROR`; the final semantics are `OQ-CAT-09`. | Proposed (`OQ-CAT-09`) |
| FR-CAT-028 | A successful PATCH MUST return the updated category resource. The exact status/envelope is proposed in `OQ-CAT-04`. | Proposed (`OQ-CAT-04`) |

### 4.6 Delete

| ID | Requirement | Status |
|---|---|---|
| FR-CAT-029 | `DELETE /api/v1/categories/:categoryId` MUST permanently delete the category row for the authenticated user. | Approved (main spec §2.5) |
| FR-CAT-030 | Deleting a category MUST NOT delete any task. It may remove only `task_categories` assignments through the approved `ON DELETE CASCADE` foreign key. | Approved (main spec §1.7, §4.2) |
| FR-CAT-031 | A successful delete MUST return `204 No Content` with an empty body. | Approved (main spec §2.5) |
| FR-CAT-032 | Deleting a missing, already-deleted, or foreign category MUST return `404 NOT_FOUND`. The exact second-delete behavior is proposed in `OQ-CAT-09`. | Proposed (`OQ-CAT-09`) |
| FR-CAT-033 | Deleting a category MUST NOT require or perform any task lookup. The category row is deleted directly; the `task_categories` foreign key handles assignments. | Derived |

### 4.7 Representation and Errors

| ID | Requirement | Status |
|---|---|---|
| FR-CAT-034 | Category responses MUST use the approved error envelope for failures: `{ "error": { "code", "message", "details"? } }`. | Approved (auth decision `OQ-13`; main spec §2.7) |
| FR-CAT-035 | Category responses MUST NOT include `name_key`, `user_id`, password/token material, SQL, stack traces, or other internal details. | Derived security rule |
| FR-CAT-036 | A duplicate canonical name MUST return `409 CATEGORY_NAME_TAKEN` with a generic message that does not reveal the other category’s id, name, or owner. | Approved + Derived |
| FR-CAT-037 | Unknown request fields MUST NOT be treated as writable category fields. The project-wide unknown-field policy is still open (`OQ-22` in the Authentication decision brief); this feature must not invent a conflicting policy. | Proposed / dependent on `OQ-22` |
| FR-CAT-038 | The category resource MUST include `id`, `name`, `color`, `createdAt`, and `updatedAt`. Whether it is returned directly or wrapped, and whether additional fields are included, is proposed in `OQ-CAT-04`. | Proposed (`OQ-CAT-04`) |

### 4.8 Frontend Behavior

| ID | Requirement | Status |
|---|---|---|
| FR-CAT-039 | The authenticated app MUST provide a category list screen, a create screen, and an edit screen. | Proposed (`OQ-CAT-12`) |
| FR-CAT-040 | The list screen MUST show loading, empty, no-search-results, error-with-retry, and populated states. | Derived quality requirement |
| FR-CAT-041 | The create/edit form MUST show a required name field, an optional color selector, field-level validation, a submitting state, and a server-error state. | Derived quality requirement |
| FR-CAT-042 | Deleting a category MUST require explicit confirmation that explains tasks are not deleted and only lose the category. | Proposed (`OQ-CAT-07`) |
| FR-CAT-043 | Category screens MUST follow the app’s Persian-first RTL behavior and support English LTR without layout breakage. | Approved localization direction (main spec §0) + Derived |
| FR-CAT-044 | Category screens MUST provide accessible names, roles, states, touch targets of at least 44×44 points, and contrast-safe rendering. Color MUST NOT be the only way to identify a category or a selected color. | Derived quality requirement |
| FR-CAT-045 | The client MUST NOT store category data as authoritative offline state, MUST refetch or refresh on focus, and MUST NOT perform optimistic mutations in the MVP unless `OQ-CAT-13` decides otherwise. | Proposed (`OQ-CAT-13`) |
| FR-CAT-046 | The client MUST reuse the existing authenticated request helper (`requestWithAuth`) so that token refresh and session-expiry behavior remain consistent with Authentication. | Derived integration requirement |
| FR-CAT-047 | The category list MUST use a virtualized list rather than mapping all rows inside a `ScrollView`. | Derived performance requirement |

---

## 5. Validation and Business Rules

### 5.1 Input Validation

| Field | Rule | Status |
|---|---|---|
| `name` (create) | Required string. Trim surrounding whitespace. After trimming, length MUST be 1–50 Unicode code points. Whitespace-only is invalid. | Proposed (`OQ-CAT-02`) |
| `name` (update) | Optional. If present, same rules as create; `null` is invalid. | Proposed (`OQ-CAT-02`) |
| `name` characters | MUST reject C0/C1 control characters, line/paragraph separators, and Unicode bidi override/isolate controls. MUST allow Unicode letters (including Persian/Arabic), digits, spaces, punctuation, emoji, ZWNJ, and ZWJ in the display name. | Proposed (`OQ-CAT-02`) |
| `name` canonical result | After canonicalization, the key MUST be non-empty; otherwise `400 VALIDATION_ERROR`. | Derived |
| `color` | Optional. Proposed format: exactly `#RRGGBB` (six hexadecimal digits), normalized to uppercase. `null` clears on PATCH. No alpha, no named colors, no 3-digit shorthand. | Proposed (`OQ-CAT-03`) |
| `categoryId` | Must be a valid UUID. Invalid UUID → `400 VALIDATION_ERROR`; valid but missing/foreign → `404 NOT_FOUND`. | Derived |
| `q` | Optional string, maximum 100 characters after trimming. Canonicalized before matching. Empty/whitespace-only means no filter. `%` and `_` are literal. | Proposed (`OQ-CAT-06`) |
| `limit` | Integer 1–100, default 50, if cursor pagination is approved. | Proposed (`OQ-CAT-04`) |
| `cursor` | Opaque, server-generated cursor. Invalid/tampered cursor → `400 VALIDATION_ERROR`. | Proposed (`OQ-CAT-04`) |
| PATCH body | Must contain at least one of `name` or `color`. | Derived |
| Unknown fields | Must not become writable fields. Project-wide policy is open (`OQ-22`). | Dependent |

### 5.2 Canonicalization Rules

The database function and trigger implement main spec §3.1 exactly:

1. Unicode-normalize the input to NFKC.
2. Map Arabic Yeh `U+064A` and Alef Maksura `U+0649` to Persian Yeh `U+06CC`.
3. Map Arabic Kaf `U+0643` to Persian Kaf `U+06A9`.
4. Map Persian-Indic digits `U+06F0–U+06F9` to ASCII `0–9`.
5. Map Arabic-Indic digits `U+0660–U+0669` to ASCII `0–9`.
6. Remove tashkeel/diacritics `U+064B–U+065F`, `U+0670`, tatweel `U+0640`, ZWNJ `U+200C`, and ZWJ `U+200D`.
7. Trim and collapse all whitespace runs to one ASCII space.
8. Apply Latin case folding with `lower()`.

Rules:

- `name_key` is server-managed and MUST NOT be accepted from clients.
- `name_key` MUST be recomputed on insert and whenever `name` changes.
- The unique constraint `UNIQUE (user_id, name_key)` is the final uniqueness authority.
- Application-level duplicate checks are advisory and may race; the database violation must still map to `409 CATEGORY_NAME_TAKEN`.
- Two names that canonicalize to the same key are duplicates for the same user even if their display strings differ.

### 5.3 Business Rules

| ID | Rule | Status |
|---|---|---|
| BR-CAT-01 | A category belongs to exactly one user. Ownership is never transferred. | Approved |
| BR-CAT-02 | Category names are unique per user after canonicalization; names may repeat across users. | Approved |
| BR-CAT-03 | The display `name` preserves the user’s trimmed input; canonicalization affects only `name_key`, not the displayed text. | Derived |
| BR-CAT-04 | Color is optional, is not unique, and does not affect identity or uniqueness. | Approved + Derived |
| BR-CAT-05 | A category may exist with zero tasks. | Derived |
| BR-CAT-06 | Deleting a category never deletes a task and never changes task status, priority, due date, or trash state. | Approved |
| BR-CAT-07 | A deleted category’s name becomes available again for the same user. | Derived |
| BR-CAT-08 | No default categories are created automatically unless `OQ-CAT-10` decides otherwise. | Proposed (`OQ-CAT-10`) |
| BR-CAT-09 | Category task counts are not part of the MVP representation unless `OQ-CAT-08` decides otherwise. | Proposed (`OQ-CAT-08`) |
| BR-CAT-10 | Renaming a category to a name that canonicalizes to its current key is allowed and does not conflict with itself; the exact no-op/update semantics are `OQ-CAT-09`. | Proposed (`OQ-CAT-09`) |
| BR-CAT-11 | Assigning categories to tasks is validated by the Tasks feature after same-user ownership checks; this feature only guarantees the category exists and is owned. | Approved dependency |
| BR-CAT-12 | The last write wins when two updates race. There is no version/ETag field in the approved schema. A delete racing an update causes the update to return `404 NOT_FOUND` if the row is gone. | Derived |

### 5.4 Character and Length Details

- Length is measured in Unicode code points, not UTF-16 code units, so an emoji counts as one code point where possible. The exact counting rule is part of `OQ-CAT-02`.
- Internal whitespace is preserved in the display name but collapsed in `name_key`.
- A name consisting only of characters removed by canonicalization (for example only tashkeel) is invalid because its key would be empty.
- Bidi control characters are rejected to reduce display spoofing; ZWNJ/ZWJ remain allowed because they are legitimate in Persian text.
- The server MUST treat names as plain text. It MUST NOT render HTML or interpret markup.

---

## 6. User Flows

### 6.1 List and Search

```mermaid
sequenceDiagram
    actor User
    participant App as Expo app
    participant API as Categories API
    participant DB as PostgreSQL

    User->>App: Open Categories
    App->>API: GET /api/v1/categories?limit=50
    API->>DB: SELECT ... WHERE user_id = $1 ORDER BY ...
    DB-->>API: rows
    API-->>App: 200 { items, nextCursor }
    App-->>User: Render list / empty state

    User->>App: Type search text
    App->>App: Debounce 300 ms
    App->>API: GET /api/v1/categories?q=...&limit=50
    API->>API: canonicalize q
    API->>DB: SELECT ... WHERE user_id = $1 AND name_key LIKE ...
    DB-->>API: matching rows
    API-->>App: 200 { items, nextCursor }
    App-->>User: Render matches / no-results state
```

### 6.2 Create

```mermaid
flowchart TD
    A[User taps Add category] --> B[Open create form]
    B --> C[Enter name and optional color]
    C --> D[Client trims and validates shape]
    D -->|invalid| E[Show field errors]
    D -->|valid| F[POST /api/v1/categories]
    F -->|201| G[Return to list and refresh]
    F -->|409 CATEGORY_NAME_TAKEN| H[Show name conflict error]
    F -->|400 VALIDATION_ERROR| I[Map details to fields]
    F -->|401 UNAUTHORIZED| J[Auth refresh / sign-in flow]
    F -->|network error| K[Show retry message]
```

### 6.3 Edit

```mermaid
flowchart TD
    A[User taps a category] --> B[Open edit form]
    B --> C[Load category by id]
    C -->|404| D[Show not-found and return to list]
    C -->|200| E[Prefill name and color]
    E --> F[User changes name or color]
    F --> G[PATCH /api/v1/categories/:id]
    G -->|200| H[Return to list and refresh]
    G -->|409 CATEGORY_NAME_TAKEN| I[Show name conflict error]
    G -->|400 VALIDATION_ERROR| J[Map details to fields]
    G -->|404| D
```

### 6.4 Delete

```mermaid
flowchart TD
    A[User opens edit screen] --> B[Tap Delete]
    B --> C[Show confirmation dialog]
    C -->|Cancel| D[Close dialog, no request]
    C -->|Confirm| E[DELETE /api/v1/categories/:id]
    E -->|204| F[Return to list and refresh]
    E -->|404| G[Treat as already deleted; return to list and refresh]
    E -->|error| H[Show error and keep category]
```

### 6.5 Empty State

When the user has no categories and no search query is active, the list shows a short explanation (“Categories help you group related tasks”) and a primary action to create the first category. It MUST NOT show a blank screen.

When a search returns no matches, the list shows a distinct “No categories match your search” state with a clear-search action. It MUST NOT show the first-run empty state, because categories may exist.

---

## 7. API Requirements

### 7.1 Global Conventions

- Base path: `/api/v1`.
- Authentication: `Authorization: Bearer <accessToken>` on every category endpoint.
- Content type: JSON request/response where a body exists.
- Timestamps: ISO 8601 strings.
- Error envelope: `{ "error": { "code": "CODE", "message": "Human-readable message", "details"?: ... } }`.
- Ownership failures are `404 NOT_FOUND`, not `403 FORBIDDEN`.
- The API MUST NOT return internal keys, owner ids, or SQL details.

### 7.2 Endpoint Summary

| Method | Path | Auth | Success | Failure behavior |
|---|---|---|---:|---|
| GET | `/categories` | Yes | `200` list | `400 VALIDATION_ERROR` for invalid query; `401 UNAUTHORIZED` |
| POST | `/categories` | Yes | `201` category | `400 VALIDATION_ERROR`; `401`; `409 CATEGORY_NAME_TAKEN` |
| GET | `/categories/:categoryId` | Yes | `200` category | `400` invalid UUID; `401`; `404 NOT_FOUND` |
| PATCH | `/categories/:categoryId` | Yes | `200` category | `400`; `401`; `404`; `409 CATEGORY_NAME_TAKEN` |
| DELETE | `/categories/:categoryId` | Yes | `204` empty | `400` invalid UUID; `401`; `404 NOT_FOUND` |

The `201`/`200`/`204` choices and the exact success envelopes are proposed in `OQ-CAT-04`; the failure codes are approved or derived from the main specification.

### 7.3 Category Representation (Proposed — `OQ-CAT-04`)

```json
{
  "id": "uuid",
  "name": "Work",
  "color": "#0F766E",
  "createdAt": "2026-12-07T10:00:00.000Z",
  "updatedAt": "2026-12-07T10:00:00.000Z"
}
```

Rules:

- `id`: server-generated UUID.
- `name`: trimmed user-visible name.
- `color`: normalized color string or `null`.
- `createdAt`/`updatedAt`: ISO 8601 timestamps.
- No `userId`, `nameKey`, `taskCount`, or assignment data in the MVP.

### 7.4 List Contract (Proposed — `OQ-CAT-04`, `OQ-CAT-05`, `OQ-CAT-06`)

Request:

```http
GET /api/v1/categories?q=work&limit=50&cursor=opaque
Authorization: Bearer <accessToken>
```

Query parameters:

| Parameter | Type | Required | Proposed default | Behavior |
|---|---|---|---:|---|
| `q` | string | No | — | Canonical substring search; trimmed; empty means no filter. |
| `limit` | integer | No | 50 | Page size, 1–100. |
| `cursor` | string | No | — | Opaque cursor from the previous response. |

Response:

```json
{
  "items": [
    {
      "id": "uuid",
      "name": "Work",
      "color": "#0F766E",
      "createdAt": "2026-12-07T10:00:00.000Z",
      "updatedAt": "2026-12-07T10:00:00.000Z"
    }
  ],
  "nextCursor": null
}
```

- `nextCursor` is `null` when there are no more rows.
- The list MUST NOT return duplicates or omit rows across pages under the chosen deterministic order.
- An empty result is `{ "items": [], "nextCursor": null }`.

### 7.5 Create Contract

Request:

```http
POST /api/v1/categories
Authorization: Bearer <accessToken>
Content-Type: application/json
```

```json
{
  "name": "Work",
  "color": "#0F766E"
}
```

Success (proposed):

```http
201 Created
```

```json
{
  "id": "uuid",
  "name": "Work",
  "color": "#0F766E",
  "createdAt": "2026-12-07T10:00:00.000Z",
  "updatedAt": "2026-12-07T10:00:00.000Z"
}
```

Conflict:

```http
409 Conflict
```

```json
{
  "error": {
    "code": "CATEGORY_NAME_TAKEN",
    "message": "A category with this name already exists."
  }
}
```

### 7.6 Detail Contract

`GET /api/v1/categories/:categoryId` returns the same category representation as create, or `404 NOT_FOUND`.

### 7.7 Update Contract

Request:

```http
PATCH /api/v1/categories/:categoryId
Authorization: Bearer <accessToken>
Content-Type: application/json
```

```json
{
  "name": "Deep work",
  "color": null
}
```

- At least one of `name` or `color` is required.
- `color: null` clears the color (proposed).
- A successful update returns the updated category (proposed `200`).
- A canonical name conflict returns `409 CATEGORY_NAME_TAKEN` and leaves the existing category unchanged.

### 7.8 Delete Contract

```http
DELETE /api/v1/categories/:categoryId
Authorization: Bearer <accessToken>
```

Success:

```http
204 No Content
```

No body. A second delete of the same id is proposed to return `404 NOT_FOUND` (`OQ-CAT-09`).

### 7.9 Error Codes Used by This Feature

| Code | HTTP | When |
|---|---:|---|
| `VALIDATION_ERROR` | 400 | Invalid body, name, color, query, cursor, or UUID. |
| `UNAUTHORIZED` | 401 | Missing, malformed, expired, or invalid access token. |
| `NOT_FOUND` | 404 | Category missing, already deleted, or owned by another user. |
| `CATEGORY_NAME_TAKEN` | 409 | Canonical name conflict for the same user. |
| `INTERNAL_SERVER_ERROR` | 500 | Unexpected server failure; no internals are exposed. |

`FORBIDDEN` is not used for category ownership. `409` is only for canonical name conflict, not for color conflicts (colors are not unique).

---

## 8. Data Requirements

### 8.1 `categories` Table (Approved — main spec §1.5)

| Column | Type | Null | Default | Notes |
|---|---|---:|---|---|
| `id` | `uuid` | No | `gen_random_uuid()` | Primary key. |
| `user_id` | `uuid` | No | — | FK `users(id) ON DELETE CASCADE`. |
| `name` | `text` | No | — | Trimmed user-visible name. |
| `name_key` | `text` | No | — | Trigger-maintained canonical key. |
| `color` | `text` | Yes | — | Optional validated color. |
| `created_at` | `timestamptz` | No | `now()` | |
| `updated_at` | `timestamptz` | No | `now()` | |

Constraints and indexes:

- `PRIMARY KEY (id)`.
- `UNIQUE (id, user_id)` — composite FK target used by `task_categories`.
- `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`.
- `UNIQUE (user_id, name_key)` — database-level canonical uniqueness authority.
- `INDEX (user_id, created_at DESC)` — proposed default list order support.

### 8.2 Canonicalization Function and Trigger (Approved behavior — main spec §3.2)

- `app_canonicalize_text(text) RETURNS text` implements the §5.2 procedure.
- A `BEFORE INSERT OR UPDATE OF name` trigger on `categories` sets `NEW.name_key = app_canonicalize_text(NEW.name)`.
- The application never writes `name_key`.
- Golden fixtures must verify app-side and database-side canonicalization produce identical results for the approved fixture set.

### 8.3 Deletion and Task Assignments

- The category row is deleted directly.
- The `task_categories` table uses `FOREIGN KEY (category_id, user_id) REFERENCES categories(id, user_id) ON DELETE CASCADE`.
- Therefore, deleting a category removes assignment rows only; tasks remain.
- The join table is created by the Tasks migration, not the Categories migration. The task integration suite includes a regression case for category deletion preserving tasks; execution status is recorded in the system architecture.

### 8.4 Migration Order

1. Shared enums and `users` already exist from Authentication.
2. Create `categories` with constraints and indexes.
3. Create `app_canonicalize_text()` and the `categories` trigger.
4. Regenerate the Prisma client.
5. In the Tasks feature, create `tasks` and `task_categories` with the approved composite foreign keys.

### 8.5 Data Integrity Rules

- `name_key` must never be null or empty for a valid category.
- `user_id` must reference an existing user.
- Deleting a user cascades to their categories (existing users FK).
- Colors are not unique.
- No soft-delete column exists for categories; deletion is hard.
- Timestamps are server-managed.

---

## 9. Error Scenarios and Expected Behavior

### 9.1 Scenario Matrix

| Scenario | Expected result | Client behavior |
|---|---|---|
| No access token | `401 UNAUTHORIZED` | Existing auth flow refreshes or signs the user out. |
| Expired access token | `401 UNAUTHORIZED` | Existing auth flow refreshes once and retries; on failure, signs out. |
| Invalid create body | `400 VALIDATION_ERROR` with details | Show field-level or form-level validation. |
| Duplicate canonical name | `409 CATEGORY_NAME_TAKEN` | Show name field error; keep the form open. |
| Duplicate name in another user’s account | Success (per-user uniqueness) | No conflict shown. |
| Invalid category UUID | `400 VALIDATION_ERROR` | Show a generic invalid-request state; do not retry blindly. |
| Missing/foreign category | `404 NOT_FOUND` | Show “no longer available” and return to the list. |
| Delete success | `204` | Remove/refresh the list. |
| Second delete | Proposed `404 NOT_FOUND` | Treat as already deleted; refresh the list. |
| Network failure | No HTTP response | Show retry; do not clear local auth state. |
| Unexpected server error | `500 INTERNAL_SERVER_ERROR` | Show generic error; allow retry. |
| Search with `%` or `_` | Literal match, not wildcard | No special client behavior. |
| Empty search result | `200` empty list | Show no-results state, not first-run empty state. |

### 9.2 Error Message Security

- `CATEGORY_NAME_TAKEN` must not include the conflicting category’s id or name.
- `NOT_FOUND` must be identical for “missing” and “owned by another user.”
- `VALIDATION_ERROR` details may include field paths and issue codes but not raw database errors.
- Server logs must not contain access tokens, refresh tokens, passwords, or full request bodies.

---

## 10. Acceptance Criteria

> **†** marks an acceptance criterion that depends on an open OQ and is therefore a proposed target, not approved behavior.

### 10.1 Authentication and Ownership

| ID | Criterion | Verification |
|---|---|---|
| AC-CAT-AUTH-01 | Every category endpoint returns `401 UNAUTHORIZED` without a valid access token and returns no category data. | API tests for all five endpoints. |
| AC-CAT-AUTH-02 | A user cannot read, update, or delete another user’s category; each attempt returns `404 NOT_FOUND` with no existence disclosure. | Two-user API integration tests. |
| AC-CAT-AUTH-03 | Two different users can create the same canonical category name successfully. | Two-user API test. |
| AC-CAT-AUTH-04 | The authenticated `user_id` is the only owner used for reads/writes; client-supplied owner fields are ignored or rejected and never change ownership. | API test with `userId` in body. |

### 10.2 Create

| ID | Criterion | Verification |
|---|---|---|
| AC-CAT-CREATE-01 | `POST /categories` with a valid name returns `201` and a category with `id`, trimmed `name`, `color` (`null` if omitted), `createdAt`, and `updatedAt`. † | API test. |
| AC-CAT-CREATE-02 | A valid color is stored and returned in the approved normalized form. † | API test with lowercase hex. |
| AC-CAT-CREATE-03 | A duplicate canonical name for the same user returns `409 CATEGORY_NAME_TAKEN` and creates no row. | API + DB count test. |
| AC-CAT-CREATE-04 | Persian/Arabic variants (Yeh, Kaf), digit variants, whitespace variants, and Latin case variants are treated as duplicates. | API/DB tests with fixture pairs. |
| AC-CAT-CREATE-05 | A name with surrounding whitespace is stored trimmed; a whitespace-only name returns `400`. | API test. |
| AC-CAT-CREATE-06 | A name at the approved maximum length is accepted; one code point above is rejected with `400`. † | Boundary API test. |
| AC-CAT-CREATE-07 | An invalid color format returns `400 VALIDATION_ERROR`. † | API test. |
| AC-CAT-CREATE-08 | A name that canonicalizes to an empty key (for example only tashkeel or ZWNJ) returns `400`. | API test. |
| AC-CAT-CREATE-09 | Concurrent creates of the same canonical name result in exactly one `201` and at least one `409`; only one row exists. | Concurrency integration test. |
| AC-CAT-CREATE-10 | A successful create never returns `nameKey`, `userId`, or another user’s data. | Response assertion. |

### 10.3 List and Search

| ID | Criterion | Verification |
|---|---|---|
| AC-CAT-LIST-01 | The list returns only the authenticated user’s categories in the approved deterministic order. † | Two-user API test. |
| AC-CAT-LIST-02 | `q` matches canonical substrings case-insensitively and matches Persian/Arabic variants. † | API tests. |
| AC-CAT-LIST-03 | `%` and `_` in `q` are treated as literal characters. † | API test. |
| AC-CAT-LIST-04 | Pagination returns stable pages with no duplicates or omissions, and `nextCursor` becomes `null` on the last page. † | Pagination integration test. |
| AC-CAT-LIST-05 | An empty list returns `200` with `items: []` and `nextCursor: null`. | API test. |
| AC-CAT-LIST-06 | An invalid `limit` or `cursor` returns `400 VALIDATION_ERROR`. † | API test. |
| AC-CAT-LIST-07 | A whitespace-only `q` applies no filter. † | API test. |

### 10.4 Detail and Update

| ID | Criterion | Verification |
|---|---|---|
| AC-CAT-DETAIL-01 | `GET /categories/:id` returns the owner’s category. | API test. |
| AC-CAT-DETAIL-02 | A missing, deleted, or foreign category returns `404 NOT_FOUND`; an invalid UUID returns `400`. | API test. |
| AC-CAT-UPDATE-01 | A PATCH with only `name` updates the name and leaves the color unchanged. | API test. |
| AC-CAT-UPDATE-02 | A PATCH with only `color` updates the color and leaves the name unchanged. | API test. |
| AC-CAT-UPDATE-03 | A PATCH with `color: null` clears the color. † | API test. |
| AC-CAT-UPDATE-04 | Renaming to another category’s canonical name returns `409` and leaves both categories unchanged. | API + DB test. |
| AC-CAT-UPDATE-05 | An empty PATCH body returns `400 VALIDATION_ERROR`. | API test. |
| AC-CAT-UPDATE-06 | A PATCH that changes nothing returns the current category or `400` according to the final `OQ-CAT-09` decision. † | API test after decision. |
| AC-CAT-UPDATE-07 | `updatedAt` changes on a real update. | API test. |
| AC-CAT-UPDATE-08 | A foreign category cannot be updated and returns `404`. | Two-user API test. |

### 10.5 Delete

| ID | Criterion | Verification |
|---|---|---|
| AC-CAT-DELETE-01 | Deleting an owned category returns `204` with an empty body and removes the row. | API + DB test. |
| AC-CAT-DELETE-02 | A second delete returns the approved behavior (`404` proposed). † | API test. |
| AC-CAT-DELETE-03 | Deleting a category never deletes a task. The guarantee is enforced by the `task_categories` FK created in the Tasks migration and covered by a Tasks integration regression case. | Contract review + `tests/tasks/tasks-ownership.test.ts`; run result is recorded separately. |
| AC-CAT-DELETE-04 | A foreign category cannot be deleted and returns `404`. | Two-user API test. |
| AC-CAT-DELETE-05 | A deleted category’s name can be reused by the same user. | API test. |

### 10.6 Canonicalization and Data Integrity

| ID | Criterion | Verification |
|---|---|---|
| AC-CAT-CANON-01 | The database unique index rejects a canonical duplicate even when application validation is bypassed. | Direct SQL/DB integration test. |
| AC-CAT-CANON-02 | The trigger sets `name_key` on insert and on name update; an application attempt to write `name_key` cannot override it. | DB trigger test. |
| AC-CAT-CANON-03 | The TypeScript canonicalizer and `app_canonicalize_text()` return identical results for the approved golden fixture set. | CI parity test. |
| AC-CAT-CANON-04 | The canonicalization fixtures cover Latin case, Persian/Arabic Yeh/Kaf, Persian/Arabic digits, ZWNJ/ZWJ, tashkeel, tatweel, whitespace, mixed strings, and empty/removed-only strings. | Fixture inventory review. |
| AC-CAT-DATA-01 | `categories` has the approved columns, `UNIQUE(id, user_id)`, `UNIQUE(user_id, name_key)`, the user FK with cascade, and the `(user_id, created_at DESC)` index. | Migration/schema inspection. |
| AC-CAT-DATA-02 | Deleting a user cascades to their categories. | DB integration test. |

### 10.7 Frontend and UX

| ID | Criterion | Verification |
|---|---|---|
| AC-CAT-UI-01 | The list screen renders loading, empty-with-CTA, no-results, error-with-retry, and populated states. | RNTL tests + manual check. |
| AC-CAT-UI-02 | The create form validates the name locally, disables submission while pending, and navigates back/refreshes on success. | RNTL test. |
| AC-CAT-UI-03 | A `409 CATEGORY_NAME_TAKEN` response is shown as a name-field error and keeps the form open. | RNTL test with mocked API. |
| AC-CAT-UI-04 | The edit screen loads and prefills the category, saves changes, and handles `404` by returning to the list. | RNTL test. |
| AC-CAT-UI-05 | Delete requires confirmation; cancel sends no request; confirm sends `DELETE`; the copy states that tasks are not deleted and only lose the category. † | RNTL test. |
| AC-CAT-UI-06 | Persian is the default UI; category text, rows, headers, back/chevron icons, and color swatches mirror correctly in RTL; English renders LTR without broken layout. | RTL style tests + manual check. |
| AC-CAT-UI-07 | Interactive controls have accessible names/roles/states and at least 44×44 point targets; color is not the only identifier; text contrast meets 4.5:1. | Accessibility review + tests. |
| AC-CAT-UI-08 | Search is debounced, stale responses cannot overwrite newer results, and clearing search restores the full list. | RNTL test with deferred responses. |
| AC-CAT-UI-09 | The list loads additional pages on demand and supports pull-to-refresh without duplicate rows. † | RNTL test. |
| AC-CAT-UI-10 | The category list uses a virtualized list and does not map all rows inside a `ScrollView`. | Code review. |
| AC-CAT-UI-11 | The category screens are reachable from the authenticated app shell. † | Navigation test. |

### 10.8 Security and Privacy

| ID | Criterion | Verification |
|---|---|---|
| AC-CAT-SEC-01 | Category responses never contain `name_key`, `user_id`, tokens, or another user’s data. | Response assertions. |
| AC-CAT-SEC-02 | All category queries are parameterized; a `q` containing SQL metacharacters does not alter the query. | API test + code review. |
| AC-CAT-SEC-03 | A duplicate-name error does not reveal the conflicting category’s id or name. | Response assertion. |
| AC-CAT-SEC-04 | Server logs do not contain access tokens, refresh tokens, passwords, or full request bodies. | Log capture test/review. |

---

## 11. Dependencies

| Dependency | Why it matters | Status |
|---|---|---|
| Authentication feature `01-authentication` | Provides access-token middleware (`requireAuth`), authenticated user/session context, `401 UNAUTHORIZED`, token refresh behavior, and the client `requestWithAuth` helper. | Implemented; reuse without redesign. |
| Main specification §1.5 | Defines the `categories` columns, constraints, indexes, and FK. | Approved. |
| Main specification §2.5 | Defines the category endpoints and the `CATEGORY_NAME_TAKEN` error. | Approved. |
| Main specification §3 | Defines canonicalization and the database function/trigger strategy. | Approved. |
| Main specification §4.2 | Defines ownership, per-user canonical uniqueness, and non-destructive deletion. | Approved. |
| Approved error envelope (`OQ-13`) | Every failure must use `{ error: { code, message, details? } }`. | Decided in Authentication. |
| PostgreSQL 13+ | Required for `normalize(text, NFKC)` and the canonicalization function. The project targets PostgreSQL 16. | Approved technical dependency. |
| Tasks feature `03-tasks` | Creates `tasks` and `task_categories`; verifies the cascade guarantee; consumes `categoryIds`/`categories`. | Implemented; the cascade regression test exists, but its current run result must be checked in the validation record. |
| Frontend auth infrastructure | `AuthProvider`, `requestWithAuth`, navigation guards, i18n, theme tokens, form primitives. | Implemented; reuse. |
| UI/UX and RN skills | Govern list virtualization, accessibility, RTL, empty/error states, and destructive confirmation. | Applied in Technical Design. |

**Authentication behavior inherited by this feature.** Access-token validation remains stateless. An inactive user with an unexpired access token can still call category endpoints until the token’s original `exp`; once it expires, refresh returns `401 INVALID_REFRESH_TOKEN` and the existing client flow signs the user out. Categories must not add a separate active-user check or change this approved Authentication behavior.

### 11.1 Explicit Non-Dependencies

- Categories does not depend on Dashboard, Trash, Search, Profile, Settings, or Session Management.
- Categories does not require a new environment variable.
- Categories does not require a new external service, queue, cache, or background job.
- Category CRUD remains isolated from task assignment writes; the already-created `task_categories` FK enforces the cascade guarantee.

---

## 12. Edge Cases

| Case | Expected behavior |
|---|---|
| User has no categories | `200` empty list; UI shows first-run empty state with a create CTA. |
| Search has no matches | `200` empty list; UI shows no-results state with clear-search. |
| Name is only whitespace | `400 VALIDATION_ERROR`. |
| Name is only tashkeel/ZWNJ/tatweel | `400 VALIDATION_ERROR` because the canonical key is empty. |
| Name contains Arabic Yeh/Kaf | Stored display string is preserved; canonical key maps to Persian forms; duplicates are detected. |
| Name contains Persian/Arabic digits | Canonical key maps to ASCII digits; `q` matching also canonicalizes. |
| Name contains internal multiple spaces | Display preserves the trimmed input; canonical key collapses whitespace. |
| Name is exactly the maximum length | Accepted. |
| Name exceeds the maximum by one code point | `400 VALIDATION_ERROR`. |
| Name contains an emoji | Accepted if within the length and character rules; canonicalization leaves it unchanged. |
| Name contains bidi override/isolate controls | `400 VALIDATION_ERROR` (proposed). |
| Color omitted | Stored and returned as `null`. |
| Color supplied lowercase | Normalized to uppercase (proposed). |
| Color cleared with `null` | Color becomes `null` (proposed). |
| Color is `#FFF` or `red` | `400 VALIDATION_ERROR` (proposed). |
| Two categories share a color | Allowed; colors are not unique. |
| Create races with create of the same canonical name | One succeeds; the other returns `409`; one row exists. |
| Rename races with rename to the same name | At most one succeeds; the other returns `409`; no partial mutation. |
| Delete races with update | Update returns `404` if the row is gone; no resurrection. |
| Delete races with delete | One returns `204`; the other returns `404` (proposed). |
| Category deleted while the edit screen is open | Save returns `404`; UI returns to the list and refreshes. |
| Access token expires mid-flow | `requestWithAuth` refreshes once and retries; if refresh fails, the existing sign-out flow runs. |
| User enters `%` or `_` in search | Treated literally. |
| User enters a very long search query | `400` if over the approved max; UI limits input length. |
| Cursor is tampered with or malformed | `400 VALIDATION_ERROR`; client restarts from the first page. |
| Category id is not a UUID | `400 VALIDATION_ERROR`. |
| Category id is a valid UUID but belongs to another user | `404 NOT_FOUND`. |
| Category has assigned tasks | Delete removes assignments only; tasks remain and keep their other fields. |
| Task is soft-deleted | Its assignment remains; restoring the task preserves the category assignment. This behavior is implemented by Feature 03 and covered by its tests; execution status is recorded separately. |
| User account is deleted | Categories cascade-delete through the existing users FK. |
| Database trigger fails or function is missing | Migration/CI fails; the feature must not fall back to application-only uniqueness. |
| App-side and DB canonicalization disagree | CI parity test fails; do not ship with divergent behavior. |
| Network is offline | UI shows a retryable network error; no offline queue in MVP. |
| Double-tap save | Submit is disabled while pending; the second request is not sent. |
| Rapid search typing | Debounce and request cancellation prevent stale results. |

---

## 13. Out of Scope

The following are out of scope for this feature and must not be implemented here:

- Task CRUD, assignment, filtering, search, trash, restore, and dashboard.
- Creating `task_categories` or any foreign key that references `tasks`.
- Category task counts, analytics, usage sorting, or “most used” lists.
- Default/seed categories, onboarding templates, import/export, and bulk operations.
- Nested categories, tags, multi-label semantics, icons, images, descriptions, drag-and-drop ordering, pinning, or favorites.
- Sharing, collaboration, public categories, or cross-user visibility.
- Offline mode, optimistic mutation queues, background sync, or conflict resolution.
- Rate limiting, abuse detection, audit tables, admin tools, and retention policies.
- Changes to the Authentication feature, its contracts, its docs, or its implementation.
- Changes to the main specification. If a decision requires a main-spec change, it must be approved and recorded first.
- Any endpoint or behavior not defined in the approved main specification, unless a product decision explicitly adds it.

---

## 14. Open Questions Requiring Product-Owner Approval

The full analysis, options, trade-offs, recommendations, and impacts are in [`product-decisions.md`](product-decisions.md). This table is the specification-side index only.

| OQ | Topic | Priority | Blocks |
|---|---|---|---|
| `OQ-CAT-01` | Confirm Categories as Feature 02 and its order before Tasks | Important | Repository numbering and cross-feature ordering; not the category design itself |
| `OQ-CAT-02` | Name length, trimming, and allowed/rejected characters | **Blocking** | Validation schema, DB constraints, UI copy, tests |
| `OQ-CAT-03` | Color format, normalization, omission, and clearing | **Blocking** | API schema, DB representation, UI color control, tests |
| `OQ-CAT-04` | Category response shape, success statuses, list envelope, and pagination contract | **Blocking** | API contract, client types, pagination, tests |
| `OQ-CAT-05` | Default list sort order | **Blocking** | Query/index choice, pagination cursor, UI order, tests |
| `OQ-CAT-06` | `q` search semantics | **Blocking** | Query implementation, index/performance, client search UX, tests |
| `OQ-CAT-07` | Delete confirmation and warning copy | Important | Delete UX and frontend tests |
| `OQ-CAT-08` | Category task counts in responses | Deferred | Future representation and joins |
| `OQ-CAT-09` | PATCH no-op and DELETE idempotency | **Blocking** | API status behavior, client error handling, tests |
| `OQ-CAT-10` | Default categories / empty-state provisioning | Important | First-run data and UX |
| `OQ-CAT-11` | Color selection UX (preset vs free-form) | Important | Form UI and accessibility |
| `OQ-CAT-12` | Navigation entry point and screen placement | Important | App shell/navigation and tests |
| `OQ-CAT-13` | Offline, caching, and optimistic updates | Deferred | Client state architecture |
| `OQ-CAT-14` | Maximum categories per user | Deferred | Abuse limits and pagination assumptions |

**Blocking summary:** `OQ-CAT-02`, `OQ-CAT-03`, `OQ-CAT-04`, `OQ-CAT-05`, `OQ-CAT-06`, and `OQ-CAT-09` must be decided before the Technical Design can be frozen for implementation. The remaining Important items may be analyzed and planned with documented proposals, but the related UX must not be declared complete until decided; Deferred items may remain unimplemented until their milestone.

---

## 15. Traceability to the Approved Specification

| Main spec section | Requirement in this document |
|---|---|
| §1.5 `categories` table | §8.1 data model, AC-CAT-DATA-01 |
| §1.7 `task_categories` and deletion rules | §8.3, FR-CAT-030, AC-CAT-DELETE-03 |
| §2.1 global conventions | §7.1, FR-CAT-001, FR-CAT-034 |
| §2.5 Category Endpoints | §7.2–§7.8, FR-CAT-004–FR-CAT-033 |
| §2.7 error codes | §7.9, FR-CAT-034, FR-CAT-036 |
| §3.1 canonicalization | §5.2, AC-CAT-CANON-03/04 |
| §3.2 PostgreSQL implementation | §8.2, AC-CAT-CANON-01/02 |
| §3.3 search consistency | FR-CAT-012, AC-CAT-LIST-02 |
| §4.2 Category Specification | §5.3, §8, FR-CAT-002/008/009/030 |
| §0 localization (Persian default) | FR-CAT-043, AC-CAT-UI-06 |
| Authentication `OQ-13` error envelope | FR-CAT-034, §7.9 |
| Authentication implementation | FR-CAT-001, FR-CAT-046, §11 |

---

## 16. Consistency Verification and Change Control

### 16.1 Checks Performed

- Category fields, constraints, indexes, and deletion semantics match main spec §1.5, §1.7, and §4.2.
- Endpoint paths and error codes match main spec §2.5 and §2.7.
- Canonicalization steps match main spec §3.1, including NFKC, Yeh/Kaf mapping, digit mapping, diacritic/ZWNJ removal, whitespace collapse, and `lower()`.
- Authentication is reused, not redesigned: `requireAuth`, `401 UNAUTHORIZED`, the error envelope, and `requestWithAuth` are dependencies, not new contracts.
- The feature does not claim to create or test `task_categories` before the Tasks feature exists.
- Every open question has an ID, priority, and a corresponding entry in `product-decisions.md`.
- No recommendation is marked approved; the decision log in `product-decisions.md` is empty.
- Acceptance criteria are testable at the API, database, component, or manual level.

### 16.2 Unresolved Items

- The main specification does not define the category response shape, list envelope, pagination parameters, default sort, search matching, name length, color format, PATCH/DELETE no-op behavior, or UI entry point. These remain open (`OQ-CAT-02`–`OQ-CAT-06`, `OQ-CAT-09`, `OQ-CAT-12`).
- The main specification does not state whether default categories exist or whether task counts are returned. These remain open (`OQ-CAT-08`, `OQ-CAT-10`).
- The project-wide unknown-field policy is still open in the Authentication decision brief (`OQ-22`); this feature must not invent a conflicting policy.

### 16.3 Change Control

- Any change to approved category behavior requires Product Owner approval and an update to the main specification first.
- Any decision recorded in `product-decisions.md` must be reflected back into this specification, the Technical Design, and the main specification where it changes a contract.
- Implementation must not start on a **Blocking** item until the decision is recorded. If implementation reveals a new product question, stop and return it to the Product Owner.
- This document does not modify the Authentication feature or its approved decisions.
