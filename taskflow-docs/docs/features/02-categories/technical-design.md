# TaskFlow — Categories Technical Design

| Field | Value |
|---|---|
| Feature | `02-categories` |
| Status | **Implemented; OQ-CAT-07/08 superseded by the latest approved delete/count/preview requirements; PostgreSQL integration unverified** |
| Source of truth | [`docs/specification.md`](../../specification.md) |
| Feature requirements | [`specification.md`](specification.md) |
| Product decisions | [`product-decisions.md`](product-decisions.md) |
| Architecture context | [`docs/architecture/system-architecture.md`](../../architecture/system-architecture.md) |
| Authentication design | [`docs/features/01-authentication/technical-design.md`](../01-authentication/technical-design.md) |
| Implementation status | Category CRUD/search/pagination, distinct active+Trash counts, category task preview, transactional task hard-delete cascade, canonicalization, frontend confirmation/review flows, and database constraints exist in source. The latest backend unit suite passes **37 files / 374 tests**; lint, typecheck, and build pass using the Prisma schema-engine stub for static checks. The latest full frontend Jest run passed **55 suites / 305 tests**, with typecheck, lint, and Expo web export passing. Checks ran on Node **22.22.3**, below the declared `>=24` requirement. No dedicated `TEST_DATABASE_URL` was configured, so PostgreSQL integration remains unverified; no database operation was run. |
| Design scope | Category CRUD, canonicalization, ownership, distinct active+Trash counts, authenticated read-only task preview, transactional permanent task/category deletion, and Persian-first list/form/confirmation/review screens. |
| Last reconciled | 2026-12-12 (as-built status and validation reconciliation) |

> **Authority.** The approved main specification and the Categories Feature Specification define product behavior. This document defines implementation only. If this design and an approved specification conflict, the specification wins and this design must be corrected. No product behavior is introduced here.

> **No silent decisions.** The latest approved requirements supersede `OQ-CAT-07` and `OQ-CAT-08`: category delete permanently cascades all assigned tasks transactionally; counts include active and trashed tasks; users can review a read-only preview before confirming. These are approved behavior, not design assumptions. Other unresolved OQs remain provisional and are listed in the decision brief.

> **Repository boundary.** `taskflow-frontend`, `taskflow-backend`, and `taskflow-docs` are directories in one Git repository. Frontend and backend remain separate npm/TypeScript projects with independent manifests and lockfiles, no shared runtime package, and no cross-project source imports. HTTP JSON is the runtime integration boundary.

---

## 0. Design summary

Categories is a small, user-owned CRUD feature with two non-trivial guarantees:

- **Canonical uniqueness is a database guarantee.** A PostgreSQL function `app_canonicalize_text()` and a `BEFORE INSERT OR UPDATE OF name` trigger maintain `categories.name_key`. `UNIQUE (user_id, name_key)` is the final authority. Application checks are advisory and race-safe only because the database constraint exists.
- **Category deletion is an explicit destructive cascade.** In one owner-scoped transaction, delete every task assigned to the category (active or trashed), all associations for each affected task, and then the category. The composite `task_categories` FKs enforce same-owner integrity and clean association rows; the application transaction—not the category FK alone—deletes tasks.

The current API contract is:

- Category resource: `{ id, name, color, taskCount, createdAt, updatedAt }`; `taskCount` includes distinct active and trashed tasks.
- `GET /categories/:categoryId/tasks` returns an authenticated, owner-scoped, paginated read-only preview of active and trashed tasks.
- `DELETE /categories/:categoryId` returns `204`; within an owner-scoped transaction it hard-deletes all assigned tasks and each task's associations before deleting the category. Missing/foreign/repeated deletes are no-op `204`s.
- `POST` → `201`, `GET`/`PATCH` → `200`, category DELETE → `204`.
- List → `{ items, nextCursor }` with `limit` (default 50, max 100) and opaque `cursor`.
- Default order `createdAt DESC, id DESC`.
- `q` → canonical substring search with literal `%`/`_`.
- No-op PATCH → `200`; empty PATCH → `400`.

The frontend adds a Home entry point and authenticated category list, create, edit, and read-only task-preview screens. It uses a virtualized `FlatList`, debounced search, a review/confirmation flow for permanent deletion, Persian-first RTL, and accessible controls. It reuses the existing Authentication request/refresh helper and form primitives.

### 0.1 Status, sources, and conventions

**Status.** This document preserves the original implementation design and records the current as-built state. The as-built summary and validation state are in the header and §1.6. Future-tense implementation steps below are historical planning guidance; they do not imply that the feature is absent. Product behavior attached to open OQs remains provisional.

**Source precedence.**

1. `docs/specification.md` — product contracts, schema, endpoints, error codes, and locked decisions.
2. `docs/features/02-categories/specification.md` — category requirements and acceptance criteria.
3. `docs/features/02-categories/product-decisions.md` — the decision log; the only authority for OQ status.
4. This document — implementation choices that must not change product behavior.

If this design conflicts with an approved source, the approved source wins and this design must be corrected. If implementation would require a new product behavior, stop and return the question to the Product Owner.

**Classification used in this document.**

| Class | Meaning | Change control |
|---|---|---|
| Approved requirement | Normative product behavior from the main specification, feature specification, or decision log. | Product Owner approval; update the source document first. |
| Technical choice | Implementation mechanism (library, schema shape, locking, file layout) that does not change the external contract. | Engineering decision; document changes here. |
| Design assumption | A concrete choice used to make this design reviewable, tied to a recommended but undecided OQ. | Not approved; replace when the OQ is decided. |
| Assumption | A derived technical premise needed to proceed. It is not a product decision. | Correct this document if the premise is rejected or disproved. |
| Open question | An unresolved OQ from the decision log. | Do not implement silently; see §7.6. |

### 0.2 Decision baseline and design assumptions

**Decision baseline (2026-12-12):** `OQ-CAT-07` and `OQ-CAT-08` are superseded by the explicit approved requirements for permanent task cascade, exact counts, preview, review, and warning. Remaining OQs and their status are tracked in `product-decisions.md` §7.

The design below uses proposed assumptions for still-open OQs, alongside the latest explicit approved requirements and superseding resolutions. Provisional choices remain clearly marked:

| OQ | Design assumption used below | If the decision differs |
|---|---|---|
| `OQ-CAT-01` | Categories is Feature 02, before Tasks. | Renumber this folder and update cross-feature links/order. |
| `OQ-CAT-02` | Name: trim, 1–50 code points, reject controls/bidi overrides, allow Unicode/emoji/ZWNJ, reject canonical-empty. | Change the Zod schema, UI counter, and boundary tests. |
| `OQ-CAT-03` | Color: optional `#RRGGBB`, uppercase normalize, `null` clears. | Change the color schema, response normalization, and possibly the DB check. |
| `OQ-CAT-04` | Direct resource including required `taskCount`; provisional `POST 201`/`GET/PATCH 200`; `{ items, nextCursor }`; `limit`/`cursor`. Category DELETE is independently fixed at `204`. | Change create/list/update response types and pagination code if decided differently; do not change the approved count or DELETE contract. |
| `OQ-CAT-05` | `createdAt DESC, id DESC`. | Change `orderBy`, cursor resolution, and list tests. |
| `OQ-CAT-06` | Canonical substring; literal `%`/`_`; empty = no filter. | Change the query predicate, index plan, and search tests. |
| `OQ-CAT-07` | Superseded: exact task count, read-only review, permanent-delete warning, and cancel-without-mutation are required. | Follow the latest approved feature specification; no longer an open assumption. |
| `OQ-CAT-08` | Superseded: `taskCount` includes active and trashed assigned tasks; a category-scoped preview is required. | Follow the latest approved feature specification; no longer an open assumption. |
| `OQ-CAT-09` | No-op PATCH currently returns `200` but remains unapproved; empty PATCH is `400`. Category DELETE is separately fixed at `204` for owned, repeated, missing, and foreign valid IDs; invalid UUID is `400`. | Resolve only PATCH no-op semantics; keep API and docs consistent with the fixed DELETE contract. |
| `OQ-CAT-10` | No default categories. | Add a seed path and empty-state changes. |
| `OQ-CAT-11` | Preset palette + “No color”. | Change the color picker. |
| `OQ-CAT-12` | Home entry + dedicated category stack. | Change routes and the Home screen. |
| `OQ-CAT-13` | Online-only; refetch on focus; no optimistic mutations. | Change the hook/state architecture. |
| `OQ-CAT-14` | No hard cap. | Add a count check and a new error branch. |

### 0.3 Reconciliation note

This design was drafted before Categories and Tasks were implemented. The repository now contains Authentication, Categories, and Tasks source, routes, frontend modules, tests, and six migrations. The system architecture is the canonical cross-project implementation/status summary. This document retains the original category design and provisional assumptions for traceability; §1.6 identifies the current implementation. The product decision brief remains authoritative for open-question status.

### 0.4 Implementation style

- Follow the existing modular-monolith pattern: routes → controller → service → repository → Prisma/PostgreSQL.
- Keep HTTP concerns in the controller, business rules in the service, persistence in the repository, and validation in Zod schemas.
- Reuse the existing `HttpError`, `errorHandler`, `requireAuth`, and error envelope.
- Do not duplicate Authentication logic, token handling, or refresh behavior.
- Do not add a shared package between frontend and backend. Types are intentionally declared twice.
- Do not use raw SQL where Prisma is sufficient. Raw SQL is limited to the canonicalization function/trigger and, only if necessary, the search predicate.
- Do not log request bodies, tokens, or category names at info level.

---

## 1. Scope and Architecture

### 1.1 In scope

**Backend**

| Capability | Contract |
|---|---|
| List | `GET /api/v1/categories` with optional `q`, `limit`, `cursor`; category DTOs include distinct active+Trash `taskCount`. |
| Create | `POST /api/v1/categories` with `{ name, color? }` → `201` category including `taskCount`. |
| Detail | `GET /api/v1/categories/:categoryId` → `200` category with count or `404`. |
| Update | `PATCH /api/v1/categories/:categoryId` with `{ name?, color? }` → `200` category with count. |
| Task preview | `GET /api/v1/categories/:categoryId/tasks` → authenticated, owner-scoped, paginated read-only tasks including Trash. |
| Delete | `DELETE /api/v1/categories/:categoryId` → `204`; transactionally permanently deletes all assigned active/trashed tasks and all their associations before deleting the category. |
| Auth | Every route uses the existing `requireAuth` middleware. |
| Canonicalization | `app_canonicalize_text()`, trigger, golden-fixture parity tests. |
| Data model | `categories` table, constraints, indexes, trigger, migration. |
| Errors | `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`, `409 CATEGORY_NAME_TAKEN`, `500 INTERNAL_SERVER_ERROR`. |

**Frontend**

| Capability | Outcome |
|---|---|
| Entry point | A Categories card/button on the authenticated Home screen. |
| List | Virtualized list with loading, empty, no-results, error, and populated states. |
| Search | Debounced canonical search with clear action and stale-response protection. |
| Pagination | Load-more with `nextCursor` and pull-to-refresh. |
| Create | Name + optional color form; local validation; server error mapping. |
| Edit | Prefilled form; partial update; not-found handling. |
| Delete | Exact-count confirmation with a permanent-delete warning, review navigation, cancel-without-request, success refresh, and retryable errors. |
| Task preview | Read-only category-scoped preview with useful details, active/Trash state, pagination, and loading/empty/error states. |
| Localization | Persian default RTL; English LTR. |
| Accessibility | Labels, roles, states, 48 logical-unit minimum touch targets, contrast-safe color rendering. |

### 1.2 Out of scope

- Task CRUD, task assignment, `task_categories`, filtering tasks by category, and task search.
- Dashboard, trash, global search, profile, settings, and session management.
- Category usage analytics, usage sorting, default/seed categories, and bulk operations beyond the required distinct task counts and task preview.
- Nested categories, tags, icons, images, descriptions, drag-and-drop ordering, pinning, and sharing.
- Offline cache, mutation queue, optimistic updates, and background sync.
- Rate limiting, abuse detection, audit tables, and admin tools.
- Changes to Authentication code, contracts, or docs.
- Changes to the main specification.
- Deployment, TLS, observability platform, and production CORS (already handled by Authentication).

### 1.3 Responsibilities

| Layer | Responsibilities | Must not do |
|---|---|---|
| Frontend screens/components | Render list/form/dialog, collect input, call the API, navigate, localize, expose accessibility. | Decide ownership, canonicalize authoritatively, or trust local state as the source of truth. |
| Frontend hooks/API module | Coordinate list/search/pagination/loading/error, call `requestWithAuth`, cancel stale requests. | Store tokens, implement refresh logic, or bypass the auth helper. |
| Backend HTTP layer | Parse params/query/body, validate shape, map domain errors to HTTP, attach auth context. | Contain business logic or database queries. |
| Backend service layer | Enforce ownership, canonical advisory checks, no-op/delete semantics, map database conflicts. | Trust client identity or return persistence objects. |
| Backend repository layer | Prisma queries, cursor resolution, conflict detection, mapping. | Implement HTTP concerns or leak secrets. |
| PostgreSQL | Enforce per-user canonical uniqueness, ownership/composite FKs, user cascade, and join-row cleanup when a task or category is deleted; application transaction logic performs the category-to-task hard cascade. | Be treated as optional; app-level uniqueness alone is insufficient. |

### 1.4 Runtime architecture

```mermaid
flowchart LR
    U[User] --> FE[Expo app\nReact Native + Expo Router]
    FE -->|HTTPS JSON\nBearer access token| API[Express 5 API\n/api/v1/categories]
    API --> AUTH[requireAuth\nstateless JWT verify]
    API --> CTRL[Categories controller]
    CTRL --> SVC[Categories service]
    SVC --> REPO[Categories repository]
    REPO --> PR[(PostgreSQL 16)]
    PR --> FN[app_canonicalize_text\n+ trigger]
    FE --> MEM[In-memory access token\nvia AuthProvider]
```

### 1.5 Request lifecycle

**Authenticated category request**

1. The screen or hook calls `requestWithAuth("/api/v1/categories...")` from `AuthProvider`.
2. `requestWithAuth` supplies the in-memory access token and refreshes it once on `401 UNAUTHORIZED`, exactly as it does for Authentication.
3. `requireAuth` verifies the HS256 access JWT and attaches `{ userId, sessionId }` to `request.auth`.
4. The category controller parses `params`, `query`, and `body` with Zod.
5. The service performs ownership/canonical/no-op logic.
6. The repository executes Prisma queries.
7. PostgreSQL enforces the unique constraint and trigger.
8. The controller maps the result to the category DTO or throws `HttpError`.
9. `errorHandler` serializes the approved error envelope.
10. The client maps the error code to a field error, a retry state, or the existing auth sign-out flow.

### 1.6 Current implementation and verification status

| Area | Current implementation | Verification status / limitation |
|---|---|---|
| Authentication dependency | Reuses the existing auth middleware, access-token contract, `AuthProvider`, and error envelope. | Auth validation is tracked in the architecture document; no separate category auth flow is introduced. |
| Categories schema | `Category` model, canonicalization function/trigger, uniqueness constraints, and migrations exist. | Prisma Client 7.10.1 generation, package typecheck, and build passed using `PRISMA_SCHEMA_ENGINE_BINARY=/bin/true` and the local test-only URL. This does not verify Prisma's real schema engine, database validation, or migration status. |
| Category API | Authenticated list/search/pagination with counts, create/detail/update, paginated task preview, and transactional category/task hard-delete routes exist. | The latest backend unit suite passes **37 files / 374 tests** and lint/typecheck/build pass; typecheck/build used the Prisma schema-engine stub. Integration assertions reflect the approved contracts (foreign DELETE is a no-op 204; PATCH rejects identity/generated fields; preview category summaries sort by name then ID; category deletion permanently removes active and trashed assigned tasks). PostgreSQL-backed integration behavior was not run because no dedicated `TEST_DATABASE_URL` was configured and verified. |
| Category frontend | Authenticated Categories destination, themed list/count, create/edit, exact-count permanent-delete confirmation, review preview, loading/empty/error states exist. | Category UI coverage passes within the latest frontend Jest suite; frontend typecheck, lint, and Expo web export pass. Native/device runtime verification is not implied. |
| `task_categories` | Created by the Tasks migration with same-owner composite FKs; task deletion cascades all join associations. Category deletion explicitly hard-deletes affected tasks transactionally. | PostgreSQL constraint/cascade behavior was not integration-tested in this mission. |
| Product decisions | Latest explicit requirements supersede `OQ-CAT-07` and `OQ-CAT-08`; remaining implementation details follow the current decision/specification status. | Do not treat historical OQ recommendations as authority over the approved delete/count/preview contract. |
| Dashboard | No Dashboard implementation is included in this Categories feature. | Dashboard is a separate, implemented Feature 04; backend package typecheck/build passed in the latest static checks, while PostgreSQL integration and native/device validation remain unverified. |

### 1.7 Technical assumptions

1. PostgreSQL target is 16 (the project’s Docker Compose version) and supports `normalize(text, NFKC)`.
2. Prisma 7.10.1 with the `prisma-client` generator and `PrismaPg` adapter remains the persistence layer.
3. The backend remains CommonJS with NodeNext module resolution and `strict`/`noUncheckedIndexedAccess`.
4. The frontend remains Expo SDK 58 / React Native 0.88 / React 19 / Expo Router 58.
5. `requestWithAuth` remains the single authenticated HTTP boundary; Categories does not add a second token/refresh implementation.
6. `expo-router` exports `useFocusEffect`, which the list screen can use to refresh on focus.
7. `FlatList` from React Native is the virtualized list. FlashList/LegendList are not installed and are not required for this feature.
8. No new backend or frontend runtime dependency was required. The category screens reuse the local shared `Icon` component and centralized theme tokens.
9. Category names are plain text; React Native escapes them, and no HTML rendering is used.
10. The API is stateless; category reads/writes do not require a session lock or transaction beyond the single statement.

---

## 2. Database Design

### 2.1 Relationship model

```mermaid
erDiagram
    users ||--o{ categories : owns
    categories ||--o{ task_categories : "assigned via (future)"
    tasks ||--o{ task_categories : "assigned via (future)"

    users {
        uuid id PK
        text email
        text password_hash
        text display_name
        text timezone
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    categories {
        uuid id PK
        uuid user_id FK
        text name
        text name_key
        text color
        timestamptz created_at
        timestamptz updated_at
    }

    tasks {
        uuid id PK
        uuid user_id FK
        text title
        timestamptz deleted_at
    }

    task_categories {
        uuid task_id PK
        uuid category_id PK
        uuid user_id
        timestamptz created_at
    }
```

`tasks` and `task_categories` are shown only to explain the future relationship. They are not created by this feature.

### 2.2 Prisma schema

Add the relation to the existing `User` model:

```prisma
model User {
  // ...existing fields...

  categories Category[]
}
```

Add the category model:

```prisma
model Category {
  id        String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  userId    String   @map("user_id") @db.Uuid
  name      String   @db.Text
  nameKey   String   @default("") @map("name_key") @db.Text
  color     String?  @db.Text
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt DateTime @updatedAt @map("updated_at") @db.Timestamptz(6)

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([id, userId], map: "categories_id_user_id_key")
  @@unique([userId, nameKey], map: "categories_user_id_name_key_key")
  @@index([userId, createdAt(sort: Desc)], map: "categories_user_id_created_at_idx")
  @@map("categories")
}
```

**Why `nameKey` has `@default("")`.** The database trigger sets `name_key` before insert/update. Prisma requires a value for a required field on create unless it has a default; `@default("")` lets the application omit it. The trigger always overwrites it. The application must never write `nameKey` explicitly. A database `CHECK (name_key <> '')` is recommended as defense in depth so a missing trigger cannot silently create an unusable row.

**Why `updatedAt` is Prisma-managed.** `@updatedAt` updates the column on Prisma `update` calls. Do not use raw SQL updates for category rows; if a raw SQL update is ever required, set `updated_at = now()` explicitly. This mirrors the Authentication audit finding that raw SQL bypasses Prisma’s `updatedAt`.

**Why `@@unique([id, userId])`.** It is the composite FK target for the future `task_categories(category_id, user_id)` and prevents cross-user assignment. It is redundant with the primary key for uniqueness but required as a composite reference target.

### 2.3 Raw SQL required beyond Prisma schema

Prisma cannot express the canonicalization function, the trigger, or a check constraint. Create them in a dedicated SQL migration.

#### 2.3.1 Canonicalization function

```sql
CREATE OR REPLACE FUNCTION app_canonicalize_text(input text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT lower(
    btrim(
      regexp_replace(
        regexp_replace(
          translate(
            normalize(coalesce(input, ''), NFKC),
            U&'\064A\0649\0643\06F0\06F1\06F2\06F3\06F4\06F5\06F6\06F7\06F8\06F9\0660\0661\0662\0663\0664\0665\0666\0667\0668\0669',
            U&'\06CC\06CC\06CC01234567890123456789'
          ),
          U&'[\064B-\065F\0670\0640\200C\200D]',
          '',
          'g'
        ),
        '\s+',
        ' ',
        'g'
      )
    )
  );
$$;
```

Mapping details:

| Source | Target | Purpose |
|---|---|---|
| `U+064A` Arabic Yeh, `U+0649` Alef Maksura | `U+06CC` Persian Yeh | Treat Persian/Arabic Yeh variants as one. |
| `U+0643` Arabic Kaf | `U+06A9` Persian Kaf | Treat Persian/Arabic Kaf variants as one. |
| `U+06F0–U+06F9` Persian-Indic digits | ASCII `0–9` | Normalize digit forms. |
| `U+0660–U+0669` Arabic-Indic digits | ASCII `0–9` | Normalize digit forms. |
| `U+064B–U+065F`, `U+0670` | removed | Remove tashkeel/diacritics. |
| `U+0640` | removed | Remove tatweel. |
| `U+200C`, `U+200D` | removed | Remove ZWNJ/ZWJ for the key only. |
| Whitespace runs | single ASCII space | Stable comparison. |
| Latin case | `lower()` | Case-insensitive identity. |

**Volatility check.** The migration must verify that `app_canonicalize_text` is actually immutable in the target PostgreSQL image (`provolatile = 'i'`). The function uses `normalize`, `translate`, `regexp_replace`, `btrim`, and `lower`, which are expected to be immutable. If a target version reports otherwise, stop and report the discrepancy rather than silently changing the uniqueness contract.

#### 2.3.2 Trigger

```sql
CREATE OR REPLACE FUNCTION app_categories_set_name_key()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.name_key := app_canonicalize_text(NEW.name);
  RETURN NEW;
END;
$$;

CREATE TRIGGER categories_set_name_key
BEFORE INSERT OR UPDATE OF name ON categories
FOR EACH ROW
EXECUTE FUNCTION app_categories_set_name_key();
```

Rules:

- The trigger fires on insert and whenever `name` is in the update’s `SET` list.
- It does not fire when only `color` changes.
- It overwrites any client/application-supplied `name_key`.
- The application never sends `name_key` in a create/update payload.

#### 2.3.3 Optional check constraints

These are technical safety measures, not new product behavior. Add them only if they match the final decisions:

```sql
ALTER TABLE categories
  ADD CONSTRAINT categories_name_key_not_empty CHECK (name_key <> '');
```

If `OQ-CAT-03` chooses the `#RRGGBB` format, add:

```sql
ALTER TABLE categories
  ADD CONSTRAINT categories_color_hex
  CHECK (color IS NULL OR color ~ '^#[0-9A-F]{6}$');
```

Do not add a DB check that conflicts with a later decision (for example a named-color palette).

### 2.4 Constraints and indexes

| Constraint/index | Purpose |
|---|---|
| `PRIMARY KEY (id)` | Identity. |
| `UNIQUE (id, user_id)` | Composite FK target for `task_categories`; ownership consistency. |
| `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE` | User deletion removes categories. |
| `UNIQUE (user_id, name_key)` | Per-user canonical uniqueness; final authority. |
| `INDEX (user_id, created_at DESC)` | Proposed list order. |
| `CHECK (name_key <> '')` | Prevents an unusable canonical key if the trigger is missing. |

### 2.5 Canonicalization parity

The main specification requires app-side and database-side canonicalization to agree. Implement a TypeScript mirror for advisory validation and tests:

```ts
export function canonicalizeText(input: string): string {
  return input
    .normalize("NFKC")
    .replace(/[\u064A\u0649]/g, "\u06CC")
    .replace(/\u0643/g, "\u06A9")
    .replace(/[\u06F0-\u06F9]/g, (digit) =>
      String(digit.charCodeAt(0) - 0x06f0),
    )
    .replace(/[\u0660-\u0669]/g, (digit) =>
      String(digit.charCodeAt(0) - 0x0660),
    )
    .replace(/[\u064B-\u065F\u0670\u0640\u200C\u200D]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}
```

Parity rules:

- The TS function is used for advisory checks (canonical-empty detection, duplicate pre-check, `q` canonicalization) and client-independent tests.
- The DB function is the authority for `name_key`.
- A CI test runs the same fixture array through both and fails on any mismatch.
- Fixtures cover: Latin case; Persian/Arabic Yeh; Alef Maksura; Persian/Arabic Kaf; Persian-Indic digits; Arabic-Indic digits; ZWNJ; ZWJ; tashkeel; tatweel; multiple spaces; leading/trailing whitespace; mixed strings; empty; removed-only strings.
- Residual risk: JavaScript `toLowerCase()` and PostgreSQL `lower()` may differ for a few locale-sensitive characters outside the approved fixture set. Do not claim full Unicode parity; expand the fixture set before adding new scripts.
- Do not use `unaccent`; the main specification does not require it.

### 2.6 Updated-at, deletion, and cascade semantics

| Operation | Behavior |
|---|---|
| Create | `created_at`/`updated_at` default to `now()`; trigger sets `name_key`. |
| Update | Prisma `update` sets `updated_at` via `@updatedAt`; trigger recomputes `name_key` if `name` is in the update. |
| No-op update | If nothing changes, do not call `update`; return the current row. This avoids an unnecessary `updated_at` change. |
| Normal task delete | Soft-delete the task to Trash and preserve assignments; repeated DELETE of an owned trashed task returns `204`. |
| Category delete | In one transaction, lock the owner-scoped category, select distinct owner-scoped task IDs, permanently delete all those tasks (active and trashed), then delete the category; any failure rolls everything back. Missing/foreign/repeated category delete returns a no-op `204`. |
| Task FK cascade | Deleting each task cascades every `task_categories` row, including links to categories other than the one being deleted. |
| Category FK cascade | `task_categories(category_id, user_id) REFERENCES categories(id, user_id) ON DELETE CASCADE` cleans assignment rows; it does not itself delete tasks. |
| User deletion | `users -> categories` cascade removes the user’s categories. |

### 2.7 Migration order

1. **`categories` table migration** (Prisma-generated): table, columns, PK, unique constraints, user FK, list index.
2. **`categories_canonicalization` migration** (raw SQL): `app_canonicalize_text()`, trigger function, trigger, optional check constraints.
3. Regenerate the Prisma client.
4. Verify `provolatile = 'i'` for the function.
5. Verify the trigger exists and fires on insert/name update.
6. In the Tasks feature: create `tasks` and `task_categories` with the approved composite FKs and indexes.

Use `prisma migrate dev --create-only` to review the generated SQL before applying. Do not hand-edit the generated Prisma client.

### 2.8 Data integrity tests

| Test | Assertion |
|---|---|
| Trigger insert | `name_key` equals `app_canonicalize_text(name)`. |
| Trigger update | Changing `name` recomputes `name_key`; changing only `color` does not. |
| Direct SQL duplicate | Inserting a canonical-equivalent name for the same user fails with a unique violation even when application validation is bypassed. |
| Cross-user duplicate | The same `name_key` for two users succeeds. |
| Empty key check | A direct insert with an empty `name_key` fails if the check constraint is present. |
| User cascade | Deleting a user deletes their categories. |
| Color check | Invalid color fails if the optional check is present. |
| Timestamp | A real update changes `updated_at`; a no-op path does not. |

---

## 3. Backend Design

### 3.1 Module and file structure

```text
taskflow-backend/
├── prisma/
│   ├── schema.prisma                         # modify: Category model + User relation
│   └── migrations/
│       ├── <timestamp>_categories/migration.sql
│       └── <timestamp>_categories_canonicalization/migration.sql
├── src/
│   ├── app.ts                                # modify: register categoriesRouter
│   └── modules/
│       └── categories/
│           ├── categories.routes.ts
│           ├── categories.controller.ts
│           ├── categories.service.ts
│           ├── categories.repository.ts
│           ├── categories.schemas.ts
│           ├── categories.mappers.ts
│           ├── categories.types.ts
│           ├── categories.errors.ts
│           ├── canonicalize.ts
│           └── cursor.ts
└── tests/
    ├── unit/
    │   ├── canonicalize.test.ts
    │   ├── categories-schemas.test.ts
    │   └── categories-cursor.test.ts
    └── categories/
        ├── categories-create.test.ts
        ├── categories-list.test.ts
        ├── categories-detail.test.ts
        ├── categories-update.test.ts
        ├── categories-delete.test.ts
        ├── categories-ownership.test.ts
        ├── categories-canonicalization.test.ts
        └── categories-concurrency.test.ts
```

### 3.2 Configuration

- No new environment variables.
- Reuse `DATABASE_URL`, `TEST_DATABASE_URL`, `JWT_SECRET`, and the existing test setup.
- PostgreSQL must be 13+; the project targets 16.
- No new backend dependency.
- The category router is mounted in `src/app.ts` after the auth router:

```ts
app.use("/api/v1/auth", authRouter);
app.use("/api/v1/categories", categoriesRouter);
```

### 3.3 Error model

Define domain errors in `categories.errors.ts`:

```ts
export class CategoryNameTakenError extends Error {}
export class CategoryNotFoundError extends Error {}
export class InvalidCategoryCursorError extends Error {}
```

The controller maps them to `HttpError`:

| Domain error | HTTP | Code |
|---|---:|---|
| `CategoryNameTakenError` | 409 | `CATEGORY_NAME_TAKEN` |
| `CategoryNotFoundError` | 404 | `NOT_FOUND` |
| `InvalidCategoryCursorError` | 400 | `VALIDATION_ERROR` |
| Zod error | 400 | `VALIDATION_ERROR` (handled globally) |
| Missing/invalid auth | 401 | `UNAUTHORIZED` (handled by `requireAuth`) |
| Unexpected | 500 | `INTERNAL_SERVER_ERROR` |

Rules:

- `CATEGORY_NAME_TAKEN` message: “A category with this name already exists.” Do not include the conflicting id or name.
- `NOT_FOUND` message: “Category not found.” Use the same response for missing and foreign categories.
- Do not expose Prisma error codes, SQL, or constraint names in the response.
- Log 5xx errors through the existing `errorHandler`; do not log request bodies or tokens.

### 3.4 Request validation

Use Zod schemas that mirror the existing Authentication style (`trim`, `Array.from` for code points, explicit messages).

```ts
const NAME_MAX_CODE_POINTS = 50;
const FORBIDDEN_NAME_CONTROLS =
  /[\u0000-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]/u;

const nameSchema = z
  .string()
  .transform((value) => value.trim())
  .superRefine((value, ctx) => {
    const length = Array.from(value).length;

    if (length < 1) {
      ctx.addIssue({ code: "custom", message: "Category name is required" });
    }

    if (length > NAME_MAX_CODE_POINTS) {
      ctx.addIssue({
        code: "custom",
        message: `Category name must be at most ${NAME_MAX_CODE_POINTS} characters`,
      });
    }

    if (FORBIDDEN_NAME_CONTROLS.test(value)) {
      ctx.addIssue({
        code: "custom",
        message: "Category name contains invalid characters",
      });
    }

    if (canonicalizeText(value).length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "Category name must contain a visible character",
      });
    }
  });

const colorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, "Color must be a #RRGGBB value")
  .transform((value) => value.toUpperCase());

export const createCategorySchema = z.object({
  name: nameSchema,
  color: colorSchema.optional(),
});

export const updateCategorySchema = z
  .object({
    name: nameSchema.optional(),
    color: colorSchema.nullable().optional(),
  })
  .refine(
    (value) => value.name !== undefined || value.color !== undefined,
    "At least one of name or color is required",
  );

export const listCategoriesQuerySchema = z.object({
  q: z.string().max(100, "Search query is too long").optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().optional(),
});

export const categoryParamsSchema = z.object({
  categoryId: z.string().uuid("Category id must be a UUID"),
});
```

Notes:

- The schemas accept only documented fields. Zod’s default object behavior strips unknown keys; the project-wide unknown-field policy (`OQ-22`) remains open. Never read `userId` or `nameKey` from the request.
- The name schema trims before length/character checks. The stored `name` is the trimmed string.
- The canonical-empty check prevents a name that would produce an empty `name_key`.
- The color schema is a design assumption for `OQ-CAT-03`; change it if the decision differs.
- The query schema is a design assumption for `OQ-CAT-04`/`OQ-CAT-06`; change it if the decision differs.

### 3.5 Endpoint design

**Router registration**

```ts
categoriesRouter.use(requireAuth);
categoriesRouter.get("/", listCategories);
categoriesRouter.post("/", createCategory);
categoriesRouter.get("/:categoryId", getCategory);
categoriesRouter.patch("/:categoryId", updateCategory);
categoriesRouter.delete("/:categoryId", deleteCategory);
```

**Authenticated user helper**

```ts
function authenticatedUserId(request: Request): string {
  const userId = request.auth?.userId;

  if (!userId) {
    throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
  }

  return userId;
}
```

The helper is defensive; `requireAuth` should already have attached the context. It prevents a controller from ever falling back to a client-supplied owner.

**Public types**

```ts
export interface CategoryDto {
  id: string;
  name: string;
  color: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryListDto {
  items: CategoryDto[];
  nextCursor: string | null;
}

export interface CreateCategoryInput {
  name: string;
  color?: string;
}

export interface UpdateCategoryInput {
  name?: string;
  color?: string | null;
}
```

#### 3.5.1 `GET /api/v1/categories`

**Auth:** Bearer access token.

**Query:** `q?`, `limit?`, `cursor?`.

**Behavior:**

1. Parse the query with `listCategoriesQuerySchema`.
2. Canonicalize `q`; if the result is empty, ignore `q`.
3. Decode and validate the cursor if present.
4. Resolve the cursor row scoped to the user; if it does not exist, return `400 VALIDATION_ERROR` (invalid/stale cursor).
5. Query with `orderBy: [{ createdAt: "desc" }, { id: "desc" }]`, `take: limit + 1`, and Prisma `cursor`/`skip: 1` when a cursor is present.
6. Slice to `limit`; set `nextCursor` to the last item’s encoded id when more rows exist.
7. Return `{ items, nextCursor }`.

**Success:** `200`.

**Errors:** `400 VALIDATION_ERROR`; `401 UNAUTHORIZED`.

#### 3.5.2 `POST /api/v1/categories`

**Auth:** Bearer access token.

**Body:** `{ name, color? }`.

**Behavior:**

1. Parse the body with `createCategorySchema`.
2. Canonicalize `name`; if empty, treat as validation failure (defensive; Zod should catch it).
3. Advisory duplicate check: `findFirst({ userId, nameKey })`. If found, throw `CategoryNameTakenError`.
4. `create({ data: { userId, name, color: color ?? null } })`.
5. Catch Prisma `P2002` on `(user_id, name_key)` and throw `CategoryNameTakenError`.
6. Map to the DTO.

**Success:** `201` with the category resource.

**Errors:** `400`, `401`, `409`.

#### 3.5.3 `GET /api/v1/categories/:categoryId`

**Behavior:** Parse params; `findFirst({ id, userId })`; if null, `CategoryNotFoundError`; map to DTO.

**Success:** `200`.

**Errors:** `400` invalid UUID; `401`; `404`.

#### 3.5.4 `PATCH /api/v1/categories/:categoryId`

**Body:** at least one of `{ name?, color? }`.

**Behavior:**

1. Parse params and body.
2. Fetch the current category scoped to the user; if null, `404`.
3. Compute the next name/color:
   - `nextName = body.name ?? current.name`.
   - `nextColor = body.color === undefined ? current.color : body.color`.
4. If `body.name !== undefined`:
   - Canonicalize; if empty, validation failure.
   - If the canonical key differs from `current.nameKey`, advisory duplicate check excluding the current id; if found, `409`.
5. If `nextName === current.name && nextColor === current.color`, return the current DTO without an update (design assumption for `OQ-CAT-09`).
6. `update({ where: { id: current.id }, data: { name: nextName, color: nextColor } })`.
7. Catch `P2002` → `409`; catch `P2025` (row deleted in a race) → `404`.
8. Map to DTO.

**Success:** `200`.

**Errors:** `400`; `401`; `404`; `409`.

**Rename-to-same-canonical rule:** If the display string changes but the canonical key is the same (for example `Work` → `work`), the update is allowed and `updated_at` changes. It does not conflict with itself.

#### 3.5.5 `DELETE /api/v1/categories/:categoryId`

**Behavior:** Parse params and run an interactive Prisma transaction. Lock the category row using both `id` and authenticated `userId`; if it is absent, return a no-op result. Read assigned task IDs with the same owner predicate, de-duplicate them, hard-delete those tasks with `{ id: { in: taskIds }, userId }` (including trashed tasks), then delete the category with `{ id, userId }`. Task FK cascades remove every association for each deleted task. The service/controller return `204` with no body; absent, foreign, or repeated category DELETE is also a no-op `204`.

**Errors:** `400` invalid UUID; `401`; `500` on unexpected failure. Transaction rollback preserves all tasks, joins, and the category if any step fails.

The category FK alone only cascades category association rows. Application transaction logic performs the required task cascade; no schema migration is needed.

### 3.6 Repository responsibilities

| Function | Responsibility |
|---|---|
| `findCategoryById(userId, id)` | `findFirst` scoped by owner. |
| `findCategoryByCanonicalName(userId, nameKey)` | Advisory duplicate lookup. |
| `createCategory({ userId, name, color })` | Insert; let the trigger set `name_key`; catch `P2002`. |
| `listCategories({ userId, canonicalQuery, limit, cursorId })` | Cursor query with deterministic order and relation counts including active and trashed assignments. |
| `resolveCursorCategory(userId, cursorId)` | Verify the cursor row belongs to the user. |
| `listCategoryTasks({ userId, categoryId, page, pageSize })` | Owner/category-scoped task page and distinct total; include active and trashed tasks with category details. |
| `updateCategory(id, { name, color })` | Prisma update; catch `P2025`. |
| `deleteCategory(userId, id)` | One transaction: lock owned category, collect distinct owner-scoped task IDs, hard-delete tasks, then category; errors roll back. |
| `toCategoryDto(category)` | Map to the public representation including `taskCount`. |

### 3.7 Cursor design

Use the last row’s `id` as the cursor, encoded as base64url JSON:

```ts
interface CategoryCursor {
  v: 1;
  id: string;
}

export function encodeCursor(id: string): string {
  return Buffer.from(JSON.stringify({ v: 1, id })).toString("base64url");
}

export function decodeCursor(raw: string): string {
  // parse, validate v === 1, validate UUID; throw InvalidCategoryCursorError
}
```

Why an id cursor rather than a `(createdAt, id)` payload:

- Prisma resolves the cursor row’s full order values in the database, avoiding JavaScript `Date` millisecond precision loss against PostgreSQL `timestamptz(6)` microseconds.
- The cursor stays small and opaque.
- The service verifies the cursor row belongs to the user before querying, preventing cross-user cursor probing.
- If the cursor row was deleted, the service returns `400 VALIDATION_ERROR`; the client restarts from the first page.

Prisma query shape:

```ts
const rows = await prisma.category.findMany({
  where: {
    userId,
    ...(canonicalQuery
      ? { nameKey: { contains: escapeLike(canonicalQuery) } }
      : {}),
  },
  orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
  take: limit + 1,
});
```

```ts
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}
```

`escapeLike` escapes `\`, `%`, and `_` so user input is literal. If Prisma’s `contains` does not preserve the escape on the target version, replace the predicate with a parameterized `POSITION($1 IN name_key) > 0` raw query; do not concatenate SQL. Add an explicit test for `%` and `_`.

### 3.8 Transaction boundaries and race handling

| Operation | Boundary | Race handling |
|---|---|---|
| Create | Single insert | `P2002` → `409`; the database is the final uniqueness authority. |
| List | Single query + optional cursor lookup | Cursor row deleted → `400`; client restarts. |
| Detail | Single query | Row deleted after read → normal `404` on the next request. |
| Update | Fetch + update | Row deleted between fetch/update → `P2025` → `404`; unique conflict → `409`. |
| Delete | Owner-locked interactive transaction | Concurrent/repeated deletes return `204`; only the transaction that locks the owned category performs the cascade. |
| Category task cascade | Owner-locked interactive transaction | Task and category deletion commit or roll back together; task FKs clean up every affected association. |

Create/list/detail/update use statement-level operations. Category deletion requires the explicit transaction and owner-row lock above so its task, join-row, and category effects remain atomic. `READ COMMITTED` plus the row lock is sufficient; do not add `SERIALIZABLE` isolation.

### 3.9 Security boundaries

- **Authentication:** Every route uses `requireAuth`; no public category route.
- **Inactive users:** Access-token validation remains stateless. An inactive user with an unexpired token can call category endpoints until `exp`; refresh fails with `401 INVALID_REFRESH_TOKEN` and the existing client flow signs out. Do not add a category-specific active-user check.
- **Authorization:** Every query includes `userId` from `request.auth`; never trust a body/query owner.
- **Existence disclosure:** Foreign categories return `404`, not `403`.
- **Mass assignment:** Explicit field mapping; never spread the request body into Prisma.
- **SQL injection:** Prisma parameterizes; raw SQL (if used) must be parameterized.
- **LIKE injection:** Escape `%`, `_`, and `\`.
- **Canonicalization DoS:** Cap name and query length.
- **Logging:** No tokens, passwords, full bodies, or category names at info level.
- **Error messages:** Generic; no constraint names or conflicting data.
- **Rate limiting:** Out of scope; `OQ-CAT-14` may add a cap later.
- **CORS:** Unchanged from Authentication; no category-specific CORS change.
- **Response headers:** Reuse the existing app middleware; do not add caching headers that could leak user data.

### 3.10 Logging

- Log only unexpected 5xx errors through the existing `errorHandler`.
- Do not log request bodies.
- Do not log `name_key` or SQL parameters that contain user text.
- If a category-specific audit event is desired, defer it to a project-wide audit decision (`OQ-11` in Authentication); do not create a category audit table here.

---

## 4. Frontend Design

### 4.1 Module and file structure

```text
taskflow-frontend/
├── src/
│   ├── app/
│   │   └── (app)/
│   │       ├── home.tsx                      # modify: add Categories entry
│   │       └── categories/
│   │           ├── index.tsx                 # list route
│   │           ├── new.tsx                   # create route
│   │           └── [categoryId].tsx          # edit route
│   ├── components/
│   │   └── ConfirmDialog.tsx                 # shared destructive confirmation
│   ├── features/
│   │   └── categories/
│   │       ├── api/categories-api.ts
│   │       ├── components/CategoryRow.tsx
│   │       ├── components/CategoryForm.tsx
│   │       ├── components/ColorPicker.tsx
│   │       ├── components/CategoriesEmptyState.tsx
│   │       ├── components/CategoriesErrorState.tsx
│   │       ├── components/CategoriesSearchField.tsx
│   │       ├── hooks/useCategories.ts
│   │       ├── hooks/useCategory.ts
│   │       ├── screens/CategoriesScreen.tsx
│   │       ├── screens/CategoryFormScreen.tsx
│   │       ├── error-message.ts
│   │       ├── types.ts
│   │       └── validation.ts
│   ├── i18n/messages/en.ts                   # modify: category keys
│   ├── i18n/messages/fa.ts                   # modify: category keys
│   └── theme/tokens.ts                       # modify: category palette
├── __tests__/
│   └── categories/
│       ├── categories-list.test.tsx
│       ├── category-form.test.tsx
│       ├── category-delete.test.tsx
│       ├── categories-api.test.ts
│       └── categories-rtl.test.tsx
└── package.json                              # possible icon dependency
```

The existing `FormField`, `SubmitButton`, and `FormError` components live under `features/auth/components/`. They are generic enough to reuse. Import them directly for this slice; do not duplicate them. A later refactor may move shared form primitives to `src/components/`, but that is out of scope.

### 4.2 Screens and navigation

| Route | Purpose | Guard |
|---|---|---|
| `/(app)/home` | Authenticated shell; add a Categories entry card/button. | Existing auth guard. |
| `/(app)/categories` | Category list, search, pagination, empty/error states. | Existing auth guard. |
| `/(app)/categories/new` | Create form. | Existing auth guard. |
| `/(app)/categories/[categoryId]` | Edit form and delete action. | Existing auth guard. |

Navigation:

```ts
router.push("/(app)/categories");
router.push("/(app)/categories/new");
router.push({
  pathname: "/(app)/categories/[categoryId]",
  params: { categoryId },
});
router.back();
```

- The category routes are inside the existing `(app)` group, so the existing `AppLayout` guard applies.
- The app stack hides headers; each category screen renders its own accessible header with a back button.
- The Home entry is a card/button, not a bottom tab, per the design assumption for `OQ-CAT-12`.

### 4.3 Data and state architecture

No global category store is added. The list screen owns its list state; the create/edit screens own their form state. The list refreshes on focus after a mutation.

**`useCategories` hook**

State:

```ts
type CategoriesStatus = "idle" | "loading" | "refreshing" | "success" | "error";

interface CategoriesState {
  items: Category[];
  status: CategoriesStatus;
  error: ApiError | TypeError | null;
  nextCursor: string | null;
  query: string;
}
```

Operations:

- `refresh()` — reset to the first page and fetch.
- `loadMore()` — fetch the next page when `nextCursor` exists and no load is in flight.
- `setQuery(value)` — update the search text; the screen debounces it before calling refresh.
- `removeLocal(id)` — remove a row after a successful delete before the refresh completes.

Behavior:

- Use `useFocusEffect` from `expo-router` to refresh when the list gains focus. This covers returning from create/edit/delete.
- Use an `AbortController` per request; abort the previous request when a new search starts or the screen unmounts. Ignore `AbortError` rejections; they are not user-facing failures.
- Use a monotonically increasing request id to ignore stale responses.
- Do not use optimistic mutations. Show a pending state on the form and wait for the server.
- On `401 UNAUTHORIZED`, `requestWithAuth` handles refresh/sign-out; the category hook only sees the final error if refresh fails.
- On `404` during category detail/update/task-preview, show the existing not-found/retry state. Category DELETE is idempotent `204` and a missing/foreign category does not modify data; return to the list and refresh after success.

**`useCategory(id)` hook**

- Fetch the detail on mount/id change.
- Expose `status`, `category`, `error`, `reload`.
- Do not cache across screens.

### 4.4 API module

```ts
export type AuthenticatedRequest = <T>(
  path: string,
  init?: RequestInit,
) => Promise<T>;

export function createCategoriesApi(request: AuthenticatedRequest) {
  return {
    list(params: ListParams, signal?: AbortSignal): Promise<CategoryListResponse> {
      const search = new URLSearchParams();
      if (params.q) search.set("q", params.q);
      if (params.limit) search.set("limit", String(params.limit));
      if (params.cursor) search.set("cursor", params.cursor);
      const suffix = search.toString();
      return request(`/api/v1/categories${suffix ? `?${suffix}` : ""}`, {
        signal,
      });
    },
    get(id: string, signal?: AbortSignal): Promise<Category> {
      return request(`/api/v1/categories/${id}`, { signal });
    },
    create(input: CreateCategoryInput): Promise<Category> {
      return request("/api/v1/categories", {
        method: "POST",
        body: JSON.stringify(input),
      });
    },
    update(id: string, input: UpdateCategoryInput): Promise<Category> {
      return request(`/api/v1/categories/${id}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      });
    },
    remove(id: string): Promise<void> {
      return request(`/api/v1/categories/${id}`, { method: "DELETE" });
    },
  };
}
```

- The module never stores tokens; `requestWithAuth` supplies them.
- `apiRequest` already handles `204` by returning `undefined`.
- The module does not log request bodies.

### 4.5 List, search, and pagination

**List screen layout**

1. Safe-area-aware root.
2. Header: back button, title “Categories”, add action.
3. Search field.
4. `FlatList` with:
   - `data={items}`
   - `keyExtractor={(item) => item.id}`
   - `renderItem` returning a memoized `CategoryRow`
   - `ListEmptyComponent` choosing first-run empty vs no-results
   - `ListFooterComponent` for load-more spinner
   - `refreshControl` for pull-to-refresh
   - `onEndReached` for pagination (guarded)
   - `keyboardShouldPersistTaps="handled"`
5. No `ScrollView` mapping.

**Search**

- Local input state; debounce 300 ms before calling `setQuery`.
- Trim before sending; an empty query clears the filter.
- A clear button resets the query and reloads.
- Cancel the previous request when the query changes.
- Do not show the first-run empty state when a query is active; show no-results.

**Pagination**

- `nextCursor` is `null` on the last page.
- `onEndReached` ignores calls while loading or when `nextCursor` is null.
- Append new items and deduplicate by `id` defensively.
- Pull-to-refresh resets the cursor and replaces the list.

**Rows**

- Pressable row with a color swatch/dot, name, and a mirrored chevron.
- Tapping opens the edit screen.
- The row has an accessible label and hint; the color swatch is decorative because the name is the primary identifier.
- Minimum height/touch target 44 points.
- Long names wrap or truncate with `numberOfLines={2}`; do not clip the touch target.

### 4.6 Create and edit form

**Create**

- Route `/(app)/categories/new`.
- Fields: name (required), color (optional preset palette + “No color”).
- Name input follows the UI direction (RTL in Persian, LTR in English). Do not force LTR.
- Show a code-point counter (`x/50`) if the name rule is approved.
- Client validation: trim, required, max length, forbidden controls, canonical-empty advisory.
- Submit disabled while pending.
- On success: navigate back; the list refreshes on focus.
- On `409`: show a name-field error and keep the form open.
- On `400`: map `details.issues` paths to fields when possible; otherwise show a form error.
- On network error: show a retryable form error.

**Edit**

- Route `/(app)/categories/[categoryId]`.
- Load the category; show a loading state.
- Prefill name and color.
- Save uses PATCH with only changed fields; if nothing changed, the design assumption returns `200` and the screen can navigate back.
- Delete action is available on this screen, separated visually and marked destructive.
- On `404` (load or save): show “Category no longer exists” and return to the list; refresh.
- On `409`: show a name-field error.

**Color picker**

- Preset palette from `theme/tokens.ts`:
  - Teal, blue, violet, pink, orange, amber, green, slate.
- “No color” option.
- Each swatch uses the shared 48×48 logical-unit touch-target minimum with:
  - `accessibilityRole="radio"`
  - `accessibilityState={{ selected }}`
  - an accessible color name
  - a visible selected ring and check icon, not color alone.
- The row wraps and mirrors in RTL.
- Do not put arbitrary text directly on an arbitrary color background; use the color as a dot/swatch or compute contrast if a filled chip is used.

### 4.7 Delete confirmation and task review

- Use the shared `ConfirmDialog` built on React Native `Modal` so copy, layout, RTL, and accessibility are consistent on iOS, Android, and web preview.
- Show the exact category `taskCount` before confirmation, including an explicit zero. Explain that confirming permanently deletes every assigned task, including Trash items and tasks linked to other categories.
- Offer a **Review tasks first** action that opens the authenticated category-scoped read-only preview. The preview repeats the matching total, shows all affected tasks via pagination, displays useful details and Trash state, and provides loading/empty/error-with-retry states without edit/delete actions. Returning from review must not mutate data and returns to the confirmation flow.
- Cancel closes the dialog and sends no request. Confirm disables the button, calls authenticated `DELETE`, and shows a pending state.
- `204`: close, navigate back, and let category-list focus refresh the counts. Unexpected errors keep the dialog/screen open and show a retryable error.
- Accessibility: set `accessibilityViewIsModal`, focus the dialog title/first action, announce results via a live region, and make the destructive action visually/semantically distinct.

### 4.8 Loading, error, empty, and success states

| State | UI |
|---|---|
| Initial loading | Centered spinner/skeleton; no empty-state flash. |
| Refreshing | Pull-to-refresh indicator; keep existing rows visible. |
| Empty (no query) | Illustration-free explanation, “Create your first category” CTA. |
| Empty (query) | “No categories match your search” + clear-search action. |
| Error | Short message + “Try again”; keep the screen usable. |
| Form submitting | Disabled save button + spinner/label; prevent double submit. |
| Form field error | Inline message under the field; `accessibilityRole="alert"`. |
| Form server error | Form-level banner for generic/network errors. |
| Success | Navigate back; the list refreshes and shows the new/updated row. |
| Delete success | Return to list; row gone; optional polite announcement. |

Do not use a toast library; use inline states and accessibility announcements.

### 4.9 Persian RTL and English support

- Persian (`fa`) remains the default; English (`en`) is switchable via the existing language switch.
- Use the existing helpers:
  - `textDirectionStyle(isRtl)` for text.
  - `rowDirectionStyle(isRtl)` for rows, headers, search icon placement, and color swatches.
  - `inputDirectionStyle(isRtl)` for the name input; do not force LTR for names.
- Do not use the React Native `direction` style; it is rejected on web. Use `writingDirection`/`textAlign` via the helpers.
- Mirror:
  - Back arrow and chevron.
  - Search icon placement.
  - Add action placement.
  - Color swatch row.
- Text truncation/wrapping must work with Persian and English.
- Numbers in the counter may use Latin digits in both locales for consistency with the existing app; if Persian digits are desired, use the existing localization conventions.
- The category name itself is user content and must not be transformed for display.

### 4.10 Accessibility

- Every interactive element has an accessible name, role, and state.
- Icon-only buttons use `accessibilityLabel`; decorative icons are hidden from the accessibility tree.
- Interactive touch targets are at least 48×48 logical units (`layout.minTouchTarget`).
- Text contrast is at least 4.5:1 for normal text and 3:1 for large text.
- Color is not the only identifier:
  - Rows show the category name.
  - Selected swatches show a check/ring and an accessible selected state.
  - “No color” has a text label.
- Errors use `accessibilityRole="alert"` and `accessibilityLiveRegion="polite"`.
- The confirmation modal is modal to assistive technology and restores focus on close.
- The list announces loading/empty/error changes politely; avoid noisy announcements on every keystroke.
- Support dynamic type: do not hard-code text heights; allow rows to grow.

### 4.11 Design system and visual rules

Reuse `theme/tokens.ts` and the shared [`docs/design-system.md`](../../design-system.md):

- Components consume semantic colors through the active theme (`useTheme()` / `useThemedStyles()`); the provisional brand direction is purple/indigo with theme-aware light and dark surfaces. Category swatches remain user-selected metadata colors and are not the brand accent.
- Reuse `spacing`, `radii`, `typography`, and `layout.minTouchTarget` (48 logical units).
- Keep the `categoryPalette` array and its localized color names; do not hard-code palette hex values in components.
- Cards use the shared semantic surface/border/radius/elevation language; do not introduce a feature-only visual style.
- Use the existing local `Icon` component for structural icons; no new icon dependency is required.
- No decorative animation that ignores reduced motion. The feature needs no complex animation.
- Keep the category screens visually consistent with the shared app-wide design system; exact colors remain provisional pending comparison with the unavailable reference mockup.

### 4.12 Skills inspected and applied

The following installed Skills were inspected before this frontend design. `ui-ux-pro-max` was prioritized for UI/UX decisions.

| Skill | Files/rules inspected | Applied to this design |
|---|---|---|
| `ui-ux-pro-max` | `SKILL.md`; `references/pro-rules.md`; `references/quick-reference.md`; design-system search for “task management productivity mobile categories”; UX searches for “category management empty state list”, “destructive delete confirmation undo”, “productivity task app RTL Persian”. | Accessibility (contrast, labels, focus/pressed states, 48 logical-unit targets), empty states with actions, form labels/errors, destructive confirmation, no emoji structural icons, RTL mirroring, reduced-motion-safe UI, theme-aware purple/indigo direction. |
| `vercel-react-native-skills` | `SKILL.md`; `rules/list-performance-virtualize.md`; `rules/list-performance-item-memo.md`; `rules/list-performance-callbacks.md`; `rules/ui-pressable.md`; `rules/ui-safe-area-scroll.md`; `rules/react-state-minimize.md`; `rules/rendering-text-in-text-component.md`; `rules/ui-styling.md`. | `FlatList` virtualization instead of `ScrollView` mapping; memoized `CategoryRow`; stable `renderItem`/`keyExtractor` callbacks; `Pressable` with hit slop; safe-area insets; minimal list state; all strings in `Text`; token-based styling. FlashList/LegendList are not installed and are not required. |
| `tdd` | `SKILL.md`; `tests.md`; `mocking.md`. | Tests at public seams (HTTP endpoints, screen behavior); red-green-refactor slices; no implementation-detail tests; real PostgreSQL integration tests for the trigger/unique constraint. |
| `security-best-practices` | `SKILL.md`; `references/javascript-express-web-server-security.md`; `references/javascript-general-web-frontend-security.md`. | Authz scoping, Zod validation, parameterized queries, no mass assignment, generic errors, no secret/PII logging, CORS unchanged, rate limiting deferred. |

### 4.13 Web behavior

- The category list/form works in the Expo web preview.
- The confirmation modal is cross-platform; do not rely on `Alert.alert` for web.
- The existing Authentication web caveat remains: web is a development preview, not a supported production target.
- No new browser storage is used for category data.
- The API base URL and CORS behavior are unchanged.

---

## 5. TDD Implementation Plan

The plan follows the `tdd` Skill: write a failing test at a public seam, implement the smallest behavior, refactor, repeat. Each slice is independently reviewable.

### 5.0 Test harness prerequisites (inside Slice 1)

- Reuse the existing Vitest setup, `TEST_DATABASE_URL`, `tests/setup/test-env.ts`, `tests/helpers/test-db.ts`, and auth fixtures.
- Add category fixtures that create a user and an access token, or reuse the auth helper.
- Ensure the test database is migrated with both category migrations before integration tests.
- Add a helper to query `app_canonicalize_text($1)` directly.
- Do not mock the database for trigger/unique tests.

### Slice 1 — Canonicalization and schema foundation

**Red**

- Unit tests for `canonicalizeText` covering the golden fixtures.
- A DB integration test asserting `app_canonicalize_text` matches the TS output for the same fixtures.
- A DB test asserting the trigger sets `name_key` on insert and name update.
- A DB test asserting the unique constraint rejects a canonical duplicate for the same user and allows it across users.
- A schema test for the proposed name/color/query rules (these tests are provisional until the OQs are decided).

**Green**

- Add the `Category` Prisma model and relation.
- Create the table migration and the canonicalization migration.
- Implement `canonicalize.ts` and the Zod schemas.
- Regenerate the Prisma client.

**Refactor**

- Extract fixture data into a shared test fixture.
- Verify `provolatile = 'i'`.
- Document any target-Postgres discrepancy.

### Slice 2 — Create endpoint

**Red**

- API tests: `401` without auth; `201` with valid input; trimmed name; `null` color; valid color normalization; `400` for invalid name/color; `409` for canonical duplicate; cross-user duplicate allowed; no `nameKey`/`userId` in the response; concurrent duplicate creates yield one `201` and one `409`.

**Green**

- Add `categories.routes.ts`, controller, service, repository, mapper, and errors.
- Mount the router in `app.ts`.
- Implement create with advisory duplicate check and `P2002` mapping.

**Refactor**

- Centralize domain-to-HTTP error mapping.
- Ensure no request body is logged.

### Slice 3 — List, search, and pagination

**Red**

- API tests: only the owner’s categories; proposed order; empty list; `q` canonical substring; Persian/Arabic variants; literal `%`/`_`; whitespace-only `q`; `limit` boundaries; cursor pagination without duplicates/omissions; invalid cursor; cross-user cursor rejected.

**Green**

- Implement list query, cursor encode/decode, cursor ownership check, and `escapeLike`.
- Add `nextCursor` handling.

**Refactor**

- Extract cursor logic into `cursor.ts`.
- Add a comment explaining why an id cursor is used instead of a timestamp cursor.
- If `contains` wildcard escaping fails, switch to parameterized `POSITION` and document it.

### Slice 4 — Detail, update, and delete

**Red**

- API/repository tests: detail `200`/`404`/`400`; patch name/color/no-op behavior; duplicate rename; owner-scoped counts and task preview; category delete with zero/one/many tasks, trashed and multi-category tasks, dependent cleanup, foreign-owner no-op, and rollback when any transactional step fails. Task DELETE tests assert Trash soft-delete, category-link preservation, and idempotent `204` for an already-trashed owned task.

**Green**

- Implement detail, update, and delete.
- Map `P2002` and `P2025`.
- Implement the no-op return path.

**Refactor**

- Ensure the update path never writes `nameKey`.
- Verify `updatedAt` behavior.

### Slice 5 — Frontend list and read

**Red**

- RNTL tests: loading, empty-with-CTA, error-with-retry, populated rows, search debounce, no-results state, RTL row/header styles, accessible row labels.

**Green**

- Add category types, API module, `useCategories`, `CategoriesScreen`, `CategoryRow`, empty/error components, routes, and i18n keys.
- Add the Home entry.

**Refactor**

- Memoize the row and callbacks.
- Ensure no `ScrollView` mapping.
- Ensure safe-area handling.

### Slice 6 — Frontend create and edit

**Red**

- RNTL tests: create form validation, submit pending state, success navigation, `409` name error, `400` mapping, network error; edit prefill, save, `404` handling; color selection and “No color”; accessible radio states.

**Green**

- Add `CategoryForm`, `ColorPicker`, `CategoryFormScreen`, `useCategory`, and create/edit routes.
- Reuse `FormField`, `SubmitButton`, and `FormError`.

**Refactor**

- Extract shared form error mapping.
- Ensure the name input follows UI direction.
- Ensure the color picker is keyboard/assistive-technology usable.

### Slice 7 — Delete, hardening, and full validation

**Red**

- RNTL tests: exact count and permanent-delete warning; review navigation and read-only task details; cancel sends no request; confirm sends authenticated `DELETE`; `204` returns/refreshes; errors stay visible/retryable; preview loading/empty/error states and pagination.
- Manual checks: Persian RTL, English LTR, long names, dynamic type, contrast, web preview.

**Green**

- Add `ConfirmDialog`, delete wiring, pagination, refresh, and accessibility announcements.
- Add any missing i18n keys.

**Refactor**

- Run lint/typecheck/tests/build.
- Review logs for sensitive data.
- Update the feature docs with any decisions or implementation notes.

### 5.8 Slice order summary

| Slice | Outcome | Primary seam |
|---:|---|---|
| 1 | Canonicalization + schema + DB guarantees | DB function/trigger/unique + unit schema |
| 2 | Create | HTTP API |
| 3 | List/search/pagination | HTTP API |
| 4 | Detail/update/delete | HTTP API |
| 5 | Frontend list/read | Screen behavior |
| 6 | Frontend create/edit | Screen behavior |
| 7 | Delete + hardening | Screen behavior + manual |

---

## 6. Security and Testing

### 6.1 Test layers

| Layer | Tooling | Scope |
|---|---|---|
| Backend unit | Vitest | Canonicalization, schemas, cursor encode/decode, mappers. |
| Database integration | Vitest + real PostgreSQL | Trigger, unique constraint, cascade, timestamps, search, pagination. |
| API | Vitest + Supertest | Auth, ownership, CRUD, errors, concurrency. |
| Frontend component/integration | Jest + RNTL | List states, forms, delete dialog, search, RTL, accessibility. |
| Manual | Expo app + web preview | RTL/LTR, dynamic type, contrast, keyboard, long names. |

### 6.2 Backend unit tests

- `canonicalizeText` golden fixtures.
- Zod name/color/query/params schemas.
- Cursor encode/decode and invalid cursor.
- DTO mapping excludes internal fields.

### 6.3 Database integration tests

- Function/trigger behavior.
- Unique constraint with application validation bypassed.
- Cross-user duplicate allowed.
- User cascade.
- Optional check constraints.
- `updated_at` behavior.
- Search with canonical variants and literal wildcards.
- Cursor pagination stability.

### 6.4 API tests

- All six endpoints with valid/invalid auth.
- Ownership matrix (owner vs other user).
- Create/update/delete happy paths and errors.
- `409` canonical conflicts.
- `400` validation details, including invalid UUIDs.
- `404` for missing/foreign detail, update, or task-preview targets; category DELETE with repeated, missing, or foreign valid IDs returns `204` without changing foreign data.
- Concurrent duplicate create and concurrent delete (both delete requests return `204`).
- Response does not leak `nameKey`/`userId`.

### 6.5 Frontend component/integration tests

- List loading/empty/no-results/error/populated.
- Search debounce and stale-response protection.
- Pagination/load-more and pull-to-refresh.
- Create form validation, pending state, success, `409`, `400`, network error.
- Edit prefill, save, `404`.
- Delete confirmation and review, cancel without request, confirm, `204` success, retryable error; detail/update/preview `404` states.
- RTL style assertions (`textAlign`, `writingDirection`, mirrored rows).
- Accessibility labels/roles/states and 48 logical-unit targets.
- Color picker selection and “No color”.

### 6.6 Security-specific acceptance criteria

| ID | Criterion | Verification |
|---|---|---|
| SEC-CAT-01 | Every category route requires a valid access token. | API tests. |
| SEC-CAT-02 | Every query is scoped to the authenticated user; foreign resources return `404`. | Two-user API tests. |
| SEC-CAT-03 | Client-supplied owner fields cannot change ownership. | API test with `userId` in body/query. |
| SEC-CAT-04 | `name_key` is never accepted from the client and never returned. | Schema test + response assertion. |
| SEC-CAT-05 | SQL/LIKE metacharacters in `q` are literal and cannot alter the query. | API test + code review. |
| SEC-CAT-06 | Duplicate-name errors do not reveal the conflicting category. | Response assertion. |
| SEC-CAT-07 | Logs do not contain tokens, passwords, full bodies, or canonical keys. | Log capture/review. |
| SEC-CAT-08 | Invalid input is rejected before persistence; DB constraints remain the final defense. | Schema + direct SQL tests. |

### 6.7 Test data and isolation

- Use the existing per-test database cleanup/transaction pattern from Authentication.
- Create two users and tokens for ownership tests.
- Create categories through the API for list/pagination tests, and through direct SQL only for constraint-bypass tests.
- Do not depend on test execution order.
- Keep fixture names in Persian and English to cover canonicalization.
- Use fixed timestamps only where the test controls inserts; otherwise assert relative order.

---

## 7. Original Implementation Plan and Readiness

### 7.1 Planned implementation order (historical baseline)

The sequence below is retained as the original implementation plan; the API, frontend, and database source now exist. Open-OQ choices were implemented provisionally and are not approved. PostgreSQL integration remains unverified; package typecheck/build have since passed as static checks, with limitations recorded in §1.6.

1. Before finalizing or changing contracts for the six remaining Blocking OQs (`OQ-CAT-02`–`OQ-CAT-06`, `OQ-CAT-09`), record their decisions; existing code for those contracts remains provisional.
2. Add the Prisma `Category` model and User relation.
3. Create the table migration and the canonicalization migration.
4. Implement `canonicalize.ts`, schemas, cursor, repository, service, controller, routes, and mapper.
5. Mount the router.
6. Add backend unit/integration/API tests.
7. Add frontend types, API module, hooks, screens, components, routes, i18n, tokens, and Home entry.
8. Add frontend tests.
9. Run all validation gates.
10. Only then consider the feature complete.

### 7.2 Files expected to be created or modified

**Backend**

| Action | File |
|---|---|
| Modify | `taskflow-backend/prisma/schema.prisma` (add `Category`, add `User.categories`) |
| Create | `taskflow-backend/prisma/migrations/<timestamp>_categories/migration.sql` |
| Create | `taskflow-backend/prisma/migrations/<timestamp>_categories_canonicalization/migration.sql` |
| Modify | `taskflow-backend/src/app.ts` (register `categoriesRouter`) |
| Create | `taskflow-backend/src/modules/categories/categories.routes.ts` |
| Create | `taskflow-backend/src/modules/categories/categories.controller.ts` |
| Create | `taskflow-backend/src/modules/categories/categories.service.ts` |
| Create | `taskflow-backend/src/modules/categories/categories.repository.ts` |
| Create | `taskflow-backend/src/modules/categories/categories.schemas.ts` |
| Create | `taskflow-backend/src/modules/categories/categories.mappers.ts` |
| Create | `taskflow-backend/src/modules/categories/categories.types.ts` |
| Create | `taskflow-backend/src/modules/categories/categories.errors.ts` |
| Create | `taskflow-backend/src/modules/categories/canonicalize.ts` |
| Create | `taskflow-backend/src/modules/categories/cursor.ts` |
| Create | `taskflow-backend/tests/unit/canonicalize.test.ts` |
| Create | `taskflow-backend/tests/unit/categories-schemas.test.ts` |
| Create | `taskflow-backend/tests/unit/categories-cursor.test.ts` |
| Create | `taskflow-backend/tests/categories/categories-create.test.ts` |
| Create | `taskflow-backend/tests/categories/categories-list.test.ts` |
| Create | `taskflow-backend/tests/categories/categories-detail.test.ts` |
| Create | `taskflow-backend/tests/categories/categories-update.test.ts` |
| Create | `taskflow-backend/tests/categories/categories-delete.test.ts` |
| Create | `taskflow-backend/tests/categories/categories-ownership.test.ts` |
| Create | `taskflow-backend/tests/categories/categories-canonicalization.test.ts` |
| Create | `taskflow-backend/tests/categories/categories-concurrency.test.ts` |
| Modify | `taskflow-backend/tests/helpers/test-db.ts` and/or `tests/helpers/auth-fixtures.ts` if shared category fixtures are needed |

**Frontend**

| Action | File |
|---|---|
| No dependency change | `taskflow-frontend/package.json` (uses the existing local `Icon` component; see §7.3) |
| Modify | `taskflow-frontend/src/theme/tokens.ts` (add `categoryPalette`) |
| Modify | `taskflow-frontend/src/i18n/messages/en.ts` (category keys) |
| Modify | `taskflow-frontend/src/i18n/messages/fa.ts` (category keys) |
| Modify | `taskflow-frontend/src/features/auth/screens/HomeScreen.tsx` (Categories entry) |
| Create | `taskflow-frontend/src/app/(app)/categories/index.tsx` |
| Create | `taskflow-frontend/src/app/(app)/categories/new.tsx` |
| Create | `taskflow-frontend/src/app/(app)/categories/[categoryId].tsx` |
| Create | `taskflow-frontend/src/components/ConfirmDialog.tsx` |
| Create | `taskflow-frontend/src/features/categories/types.ts` |
| Create | `taskflow-frontend/src/features/categories/api/categories-api.ts` |
| Create | `taskflow-frontend/src/features/categories/hooks/useCategories.ts` |
| Create | `taskflow-frontend/src/features/categories/hooks/useCategory.ts` |
| Create | `taskflow-frontend/src/features/categories/screens/CategoriesScreen.tsx` |
| Create | `taskflow-frontend/src/features/categories/screens/CategoryFormScreen.tsx` |
| Create | `taskflow-frontend/src/features/categories/components/CategoryRow.tsx` |
| Create | `taskflow-frontend/src/features/categories/components/CategoryForm.tsx` |
| Create | `taskflow-frontend/src/features/categories/components/ColorPicker.tsx` |
| Create | `taskflow-frontend/src/features/categories/components/CategoriesEmptyState.tsx` |
| Create | `taskflow-frontend/src/features/categories/components/CategoriesErrorState.tsx` |
| Create | `taskflow-frontend/src/features/categories/components/CategoriesSearchField.tsx` |
| Create | `taskflow-frontend/src/features/categories/error-message.ts` |
| Create | `taskflow-frontend/src/features/categories/validation.ts` |
| Create | `taskflow-frontend/__tests__/categories/categories-list.test.tsx` |
| Create | `taskflow-frontend/__tests__/categories/category-form.test.tsx` |
| Create | `taskflow-frontend/__tests__/categories/category-delete.test.tsx` |
| Create | `taskflow-frontend/__tests__/categories/categories-api.test.ts` |
| Create | `taskflow-frontend/__tests__/categories/categories-rtl.test.tsx` |

**Generated artifacts.** `taskflow-backend/src/generated/prisma/` is generated output; do not hand-edit it. Regenerate after schema changes. `taskflow-frontend/dist/` is build output; do not edit it.

### 7.3 Dependencies and environment variables

**Backend:** no new runtime dependency. PostgreSQL 13+ (target 16). No new environment variable.

**Frontend (as built):** no new icon dependency was added. Category screens use the existing local `Icon` component and the theme tokens; `expo-symbols` is also present in the project but is not needed for this feature.

Do not use emoji as structural icons. No color-picker, toast, data-fetching, FlashList or LegendList dependency was added for this feature.

**Environment:** `EXPO_PUBLIC_API_BASE_URL` and the existing backend auth/database variables remain unchanged.

### 7.4 Commands for validation

**Backend**

```bash
cd taskflow-backend
npm run prisma:validate
npm run prisma:generate
npm run typecheck
npm run lint
npm run test:unit
npm run test:integration
npm test
npm run build
```

Migration workflow (implementation phase only):

```bash
cd taskflow-backend
npx prisma migrate dev --name categories --create-only
# review the generated SQL, then add the canonicalization migration
npx prisma migrate dev
npx prisma migrate deploy   # test/production environments
```

**Frontend**

```bash
cd taskflow-frontend
npm run typecheck
npm run lint
npm test
npm run build
```

**Manual checks**

- Persian RTL list, create, edit, delete.
- English LTR list, create, edit, delete.
- Long names, emoji, ZWNJ, Arabic/Persian variants.
- Duplicate canonical name.
- Search with `%`, `_`, Persian/Arabic variants.
- Pagination with more than one page.
- Expired access token mid-flow.
- Delete confirmation cancel/confirm.
- Accessibility labels, touch targets, contrast, dynamic type.
- Web preview.

### 7.5 Out-of-scope items (do not implement in this feature)

- Task CRUD, assignment, `task_categories`, task filtering, task search, trash, dashboard.
- Category analytics, usage sorting, default categories, bulk operations, import/export beyond the required task counts and read-only preview.
- Nested categories, tags, icons, images, descriptions, drag-and-drop, pinning, sharing.
- Offline cache, mutation queue, optimistic updates, background sync.
- Rate limiting, abuse detection, audit tables, admin tools.
- Authentication changes, main-specification changes, or changes to the approved error envelope.
- Any endpoint not in the approved main specification.

### 7.6 Unresolved technical questions and implementation blockers

| Item | Type | Status | Resolution |
|---|---|---|---|
| `OQ-CAT-02` name rules | Product decision | **Blocking** | Decide before freezing schemas/UI/tests. |
| `OQ-CAT-03` color format | Product decision | **Blocking** | Decide before freezing schemas/response/UI. |
| `OQ-CAT-04` response/pagination | Product decision | **Blocking** | Decide before freezing types/controllers/cursor/frontend API. |
| `OQ-CAT-05` sort | Product decision | **Blocking** | Decide before freezing order/cursor/tests. |
| `OQ-CAT-06` search | Product decision | **Blocking** | Decide before freezing predicate/tests. |
| `OQ-CAT-09` no-op PATCH | Product decision | **Blocking** | Category DELETE idempotency is already fixed at `204`; decide only PATCH no-op behavior. |
| `OQ-CAT-01` feature order | Planning | Important | Confirm before renumbering/cross-feature links. |
| `OQ-CAT-10` defaults | Product decision | Important | Decide before first-run empty state finalization. |
| `OQ-CAT-11` color UX | Product decision | Important | Decide before color picker finalization. |
| `OQ-CAT-12` navigation | Product decision | Important | Decide before app-shell entry finalization. |
| `OQ-CAT-13` offline | Product decision | Deferred | Do not add. |
| `OQ-CAT-14` cap | Product decision | Deferred | Do not add. |
| `lower()` vs `toLowerCase()` parity | Technical risk | Assumption | Use the approved fixture set; expand before adding scripts. |
| Prisma `contains` wildcard escaping | Technical risk | Assumption | Test `%`/`_`; fall back to parameterized `POSITION` if needed. |
| Prisma cursor row deleted | Technical behavior | Assumption | Return `400` invalid cursor; client restarts. |
| `@default("")` + trigger | Technical choice | Assumption | Verify trigger on insert; keep the non-empty check. |
| Icon dependency | Technical choice | Resolved | Reuse the local shared `Icon` component; no package dependency added. |
| DB check constraints | Technical choice | Optional | Add only if they match the final OQs. |

---

## 8. Traceability to Approved Specifications

| Source | Design coverage |
|---|---|
| Main spec §1.5 `categories` | §2.2–§2.4 schema, constraints, indexes. |
| Main spec §1.7 `task_categories` | §2.1, §2.6 future cascade; not created here. |
| Main spec §2.1 global conventions | §3.5, §4.4 auth and JSON conventions. |
| Main spec §2.5 category endpoints | §3.5 endpoint design. |
| Main spec §2.7 error codes | §3.3 error model. |
| Main spec §3.1 canonicalization | §2.3, §2.5. |
| Main spec §3.2 PostgreSQL implementation | §2.3 function/trigger, §2.8 tests. |
| Main spec §3.3 search consistency | §2.5, §3.7 list search. |
| Main spec §4.2 category specification | §3.5, §3.8 ownership/uniqueness/deletion. |
| Main spec §0 localization | §4.9 RTL/LTR. |
| Authentication `OQ-13` error envelope | §3.3. |
| Authentication implementation | §1.5, §4.3, §4.4 reuse. |
| Categories feature specification | §1–§7 requirements, AC mapping, OQs. |
| Categories product decisions | §0.2 assumptions, §7.6 blockers. |
| `ui-ux-pro-max` | §4.10–§4.12. |
| `vercel-react-native-skills` | §4.5, §4.12. |
| `tdd` | §5, §6. |
| `security-best-practices` | §3.9, §6.6. |

---

## 9. Change Control

- This document is a design artifact. It does not authorize implementation while a **Blocking** OQ is open.
- Any approved decision must be recorded in `product-decisions.md` §7 first, then reflected here and in `specification.md`.
- Any change to the main specification must be approved by the Product Owner and reflected there before this design changes.
- Do not modify Authentication contracts, docs, or code as part of Categories.
- If implementation reveals a new product question (for example a new error code or a change to the deletion guarantee), stop and return it to the Product Owner.
- If a technical assumption is disproved (for example PostgreSQL function volatility, Prisma cursor behavior, or `contains` escaping), update this document and the tests before proceeding.
