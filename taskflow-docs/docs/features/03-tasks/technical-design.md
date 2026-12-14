# TaskFlow — Tasks Technical Design

| Field | Value |
|---|---|
| Feature | `03-tasks` |
| Status | **Implemented; OQ-TASK-02–07 and -15/-16 reconciled to Product Owner decisions; remaining choices are provisional or out of scope** |
| Source of truth | [`docs/specification.md`](../../specification.md) |
| Feature requirements | [`specification.md`](specification.md) |
| Product decisions | [`product-decisions.md`](product-decisions.md) |
| Architecture context | [`docs/architecture/system-architecture.md`](../../architecture/system-architecture.md) |
| Dependencies | [`01-authentication`](../01-authentication/technical-design.md), [`02-categories`](../02-categories/technical-design.md); app-level Notifications module for native task-reminder synchronization (main specification §4.1) |
| Implementation status | Backend and frontend source plus tests exist. Product Owner decisions `OQ-TASK-02`, `-03`, `-05`, `-06`, `-07`, and `-16` were received on 2026-12-13; category response ordering (`OQ-TASK-15`) is covered by `-07`; `OQ-TASK-04` date semantics were approved on 2026-12-12. The current task UI uses the localized Jalali/Gregorian calendar picker; `OQ-TASK-11` remains open pending an explicit product decision. Advanced filters/sort use a scrollable Apply/Reset sheet with an applied-count indicator. Cold-start account identity/timezone hydration reuses the authenticated `GET /auth/me` endpoint. Task writes synchronize native local reminders through the Notifications module and soft delete cancels them; preference/inbox contracts are in main specification §4.1. Current validation evidence and environment limits are recorded in §7; test-file existence is not a pass result. |
| Last reconciled | 2026-12-13 |

> **Authority.** The main specification and the Tasks Feature Specification define product behavior. This document defines implementation only. If this design and an approved specification conflict, the specification wins and this design must be corrected. No product behavior is invented here.

> **Decision status.** `OQ-TASK-04` date semantics were approved on 2026-12-12. `OQ-TASK-02`, `-03`, `-05`, `-06`, `-07`, and `-16` were approved on 2026-12-13; `OQ-TASK-15` response ordering is covered by the `OQ-TASK-07` approval. These decisions are recorded in `product-decisions.md` §7 and reconciled below. Other implementation choices remain **PROVISIONAL — NOT PRODUCT OWNER APPROVED** unless noted otherwise. `OQ-TASK-14` is out of scope: task creation/restoration have no active-task quota and task mutation routes have no task-specific rate limiter.

> **Repository boundary.** `taskflow-frontend`, `taskflow-backend`, and `taskflow-docs` are directories in one Git repository. Backend and frontend remain separate npm/TypeScript projects with independent manifests and lockfiles, no shared runtime package, and no cross-project source imports. HTTP JSON is the only runtime integration boundary.

---

## 0. Design summary

Tasks adds the core user-owned work item and the first use of `task_categories`.

**Database guarantees**

- `tasks` has the approved status/`completed_at` CHECK constraint.
- `tasks.search_key` is trigger-maintained from canonicalized title + description.
- `task_categories` uses two composite foreign keys, `(task_id, user_id) → tasks(id, user_id)` and `(category_id, user_id) → categories(id, user_id)`, both `ON DELETE CASCADE`. Cross-user assignment is impossible at the database level.
- Normal task DELETE soft-deletes to Trash; category DELETE is a separate transactionally permanent cascade that removes every task assigned to that category and all of each task's associations.

**Backend**

- Module: `src/modules/tasks/` following routes → controller → service → repository.
- Reuses `requireAuth`, `HttpError`, the global error handler, and existing Prisma setup.
- All task reads/writes include `userId` in the database predicate.
- `categoryIds` replacement runs in a transaction with same-user validation before assignment writes.
- Status transitions compute `completedAt` on the server; the field is absent from request schemas.
- Today/overdue use the user’s stored IANA timezone through `Intl.DateTimeFormat`.
- List/Trash use page-based pagination per the main specification.

**Frontend**

- Feature module: `src/features/tasks/` with API, hooks, validation, Jalali formatting, components, and screens.
- Routes: `/(app)/tasks`, `/(app)/tasks/new`, `/(app)/tasks/[taskId]`, `/(app)/tasks/trash`.
- Virtualized `FlatList`, stable `useCallback` renderers, memoized rows.
- Full loading/empty/no-results/error/retry/refreshing/success states.
- Abort controllers and request-id guards drop stale responses; submit guards prevent duplicates.
- Persian-first RTL with Jalali dates, English LTR with Gregorian dates, and accessible labels/roles/states; both use Gregorian API/storage values.
- Search stays visible above an accessible, scrollable bottom-sheet filter panel. Status, priority, category, exact Gregorian due date/range, today/overdue, and all existing sort modes use draft state with Apply/Reset; an active count indicates applied search/filter/sort state.
- The row overdue label uses the account timezone restored from the authenticated `UserDto`; it is suppressed when timezone data is unavailable. Cold-start profile hydration uses the minimal `GET /api/v1/auth/me` endpoint from Feature 01, with no new task or database contract.
- Reuses `requestWithAuth`, `ApiError`, `FormField`, `SubmitButton`, `FormError`, `ConfirmDialog`, i18n, and theme tokens.

---

## 1. Scope and Architecture

### 1.1 In scope

| Area | Implementation |
|---|---|
| List | `GET /api/v1/tasks` with filters, search, sort, page/pageSize. |
| Create | `POST /api/v1/tasks` with atomic category assignment. |
| Detail | `GET /api/v1/tasks/:taskId` active-only. |
| Update | `PATCH /api/v1/tasks/:taskId` partial fields + atomic category replacement. |
| Soft delete | `DELETE /api/v1/tasks/:taskId` sets `deleted_at`. |
| Trash | `GET /api/v1/trash/tasks`, `POST /api/v1/trash/tasks/:taskId/restore`. |
| Database | `task_status`, `task_priority`, `tasks`, `task_categories`, trigger, indexes, CHECK. |
| Frontend | Task list, filters, create/edit, delete confirm, Trash/restore, Home entry. |
| Tests | Backend unit/integration; frontend API/hook/component tests. |

### 1.2 Out of scope

Dashboard endpoints, permanent delete, recurring tasks, notification preferences/inbox/delivery policy, remote push, attachments, subtasks, sharing, bulk actions, offline queues, active-task quotas, and task-specific mutation rate limiting; also category/auth redesign, Task-specific new dependencies, shared packages, and physical-device verification claims. Task-bound local reminder synchronization is implemented as an app-level integration through the Notifications module (main specification §4.1); its failures do not change Task API mutation outcomes. Native device compatibility remains unverified.

### 1.3 Responsibilities

| Layer | Responsibility |
|---|---|
| Routes | Authentication middleware and path registration only. |
| Controller | Parse request with Zod, read `request.auth.userId`, call service, send status. |
| Service | Business rules: ownership, completion invariant, category validation orchestration, date filters, pagination, DTO mapping. |
| Repository | Prisma queries and transactions; every task query includes `userId`; category validation query includes `userId`. |
| Database | Constraints, composite FKs, CHECK invariant, canonical search key, indexes. |
| Frontend API | Typed HTTP calls through `requestWithAuth`; no business rules. |
| Frontend hooks | Request lifecycle, cancellation, stale-response guards, pagination, mutation states. |
| Screens/components | Presentation, form state, accessibility, i18n, RTL, Jalali display. |

### 1.4 Request lifecycle

```text
HTTP request
  → requireAuth (401 on missing/invalid token)
  → controller: Zod parse (400 on invalid input)
  → service: ownership + business rules
  → repository: Prisma transaction/query scoped by userId
  → database constraints/triggers
  → mapper: TaskDto
  → JSON response
```

### 1.5 Implementation style

- Functional, focused modules; no unnecessary abstractions.
- HTTP concerns stay in controllers; business logic stays in services.
- Raw SQL is limited to schema/trigger/index migration; runtime queries use Prisma.
- No request bodies, tokens, task titles, or descriptions are logged at info level.
- All writes use validation schemas and explicit field maps; unknown fields cannot become writable.

---

## 2. Database Design

### 2.1 Relationship model

```mermaid
erDiagram
    users ||--o{ tasks : owns
    users ||--o{ categories : owns
    tasks ||--o{ task_categories : has
    categories ||--o{ task_categories : has

    tasks {
        uuid id PK
        uuid user_id FK
        text title
        text description
        task_status status
        task_priority priority
        timestamptz completed_at
        date due_date
        text search_key
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    task_categories {
        uuid task_id PK
        uuid category_id PK
        uuid user_id
        timestamptz created_at
    }
```

### 2.2 Prisma schema additions

```prisma
enum TaskStatus {
  TODO
  IN_PROGRESS
  DONE

  @@map("task_status")
}

enum TaskPriority {
  LOW
  MEDIUM
  HIGH
  URGENT

  @@map("task_priority")
}

model Task {
  id           String        @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  userId       String        @map("user_id") @db.Uuid
  title        String        @db.Text
  description  String?       @db.Text
  status       TaskStatus    @default(TODO)
  priority     TaskPriority  @default(MEDIUM)
  completedAt  DateTime?     @map("completed_at") @db.Timestamptz(6)
  dueDate      DateTime?     @map("due_date") @db.Date
  searchKey    String        @default("") @map("search_key") @db.Text
  createdAt    DateTime      @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt    DateTime      @default(now()) @updatedAt @map("updated_at") @db.Timestamptz(6)
  deletedAt    DateTime?     @map("deleted_at") @db.Timestamptz(6)

  user           User           @relation(fields: [userId], references: [id], onDelete: Cascade)
  taskCategories TaskCategory[]

  @@unique([id, userId], map: "tasks_id_user_id_key")
  @@index([userId, deletedAt, createdAt(sort: Desc)], map: "tasks_user_id_deleted_at_created_at_idx")
  @@index([userId, deletedAt, dueDate], map: "tasks_user_id_deleted_at_due_date_idx")
  @@index([userId, deletedAt, status], map: "tasks_user_id_deleted_at_status_idx")
  @@index([userId, deletedAt, priority], map: "tasks_user_id_deleted_at_priority_idx")
  @@index([searchKey(ops: raw("gin_trgm_ops"))], type: Gin, map: "tasks_search_key_trgm_idx")
  @@map("tasks")
}

model TaskCategory {
  taskId     String   @map("task_id") @db.Uuid
  categoryId String   @map("category_id") @db.Uuid
  userId     String   @map("user_id") @db.Uuid
  createdAt  DateTime @default(now()) @map("created_at") @db.Timestamptz(6)

  task     Task     @relation(fields: [taskId, userId], references: [id, userId], onDelete: Cascade)
  category Category @relation(fields: [categoryId, userId], references: [id, userId], onDelete: Cascade)

  @@id([taskId, categoryId])
  @@index([categoryId, taskId], map: "task_categories_category_id_task_id_idx")
  @@index([userId, taskId], map: "task_categories_user_id_task_id_idx")
  @@map("task_categories")
}
```

`User` gains `tasks Task[]`; `Category` gains `taskCategories TaskCategory[]`.

**Why `searchKey` defaults to `""`.** The trigger overwrites it before insert/update. Prisma needs a value when the application omits the field. The application never writes `searchKey` explicitly.

**Why enum order matters.** PostgreSQL and Prisma sort enums by declaration order. `LOW → MEDIUM → HIGH → URGENT` gives the required descending priority rank.

### 2.3 Migration SQL (additive)

```sql
CREATE TYPE "task_status" AS ENUM ('TODO', 'IN_PROGRESS', 'DONE');
CREATE TYPE "task_priority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

CREATE TABLE "tasks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" "task_status" NOT NULL DEFAULT 'TODO',
    "priority" "task_priority" NOT NULL DEFAULT 'MEDIUM',
    "completed_at" TIMESTAMPTZ(6),
    "due_date" DATE,
    "search_key" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),
    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "tasks_status_completed_at_check" CHECK (
      ("status" = 'DONE' AND "completed_at" IS NOT NULL) OR
      ("status" <> 'DONE' AND "completed_at" IS NULL)
    ),
    CONSTRAINT "tasks_title_not_blank" CHECK (btrim("title") <> '')
);

CREATE UNIQUE INDEX "tasks_id_user_id_key" ON "tasks"("id", "user_id");
CREATE INDEX "tasks_user_id_deleted_at_created_at_idx"
  ON "tasks"("user_id", "deleted_at", "created_at" DESC);
CREATE INDEX "tasks_user_id_deleted_at_due_date_idx"
  ON "tasks"("user_id", "deleted_at", "due_date");
CREATE INDEX "tasks_user_id_deleted_at_status_idx"
  ON "tasks"("user_id", "deleted_at", "status");
CREATE INDEX "tasks_user_id_deleted_at_priority_idx"
  ON "tasks"("user_id", "deleted_at", "priority");

ALTER TABLE "tasks" ADD CONSTRAINT "tasks_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE OR REPLACE FUNCTION app_tasks_set_search_key()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.search_key := app_canonicalize_text(
    coalesce(NEW.title, '') || ' ' || coalesce(NEW.description, '')
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER tasks_set_search_key
BEFORE INSERT OR UPDATE OF title, description ON tasks
FOR EACH ROW
EXECUTE FUNCTION app_tasks_set_search_key();

CREATE INDEX tasks_search_key_trgm_idx
  ON tasks USING GIN (search_key gin_trgm_ops);

CREATE TABLE "task_categories" (
    "task_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "task_categories_pkey" PRIMARY KEY ("task_id", "category_id")
);

CREATE INDEX "task_categories_category_id_task_id_idx"
  ON "task_categories"("category_id", "task_id");
CREATE INDEX "task_categories_user_id_task_id_idx"
  ON "task_categories"("user_id", "task_id");

ALTER TABLE "task_categories" ADD CONSTRAINT "task_categories_task_id_user_id_fkey"
  FOREIGN KEY ("task_id", "user_id") REFERENCES "tasks"("id", "user_id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "task_categories" ADD CONSTRAINT "task_categories_category_id_user_id_fkey"
  FOREIGN KEY ("category_id", "user_id") REFERENCES "categories"("id", "user_id")
  ON DELETE CASCADE ON UPDATE CASCADE;
```

`app_canonicalize_text` already exists from Feature 02. The `pg_trgm` extension is an explicit dependency of the approved trigram option (main spec §3.3), not a new npm dependency. The migration is additive; it does not alter or drop Authentication or Category data.

### 2.4 Constraint invariants

| Invariant | Authority |
|---|---|
| `DONE` ⇔ `completed_at` non-null | DB CHECK + service transition logic |
| Title not blank | DB CHECK + Zod |
| Same-user category assignment | Two composite FKs |
| Task deletion does not delete categories | FK direction: `task_categories → tasks` only |
| Category deletion permanently removes assigned tasks and all their links | Owner-scoped service transaction deletes tasks first; task FK cascades links; category FK alone does not delete tasks |
| `deleted_at` is Trash marker | Queries filter explicitly |
| Search key is canonical | Trigger using shared function |

### 2.5 Data integrity tests

- Golden canonicalization parity remains in Feature 02 tests; Tasks reuses the same function.
- DB rejects `status='DONE'` with null `completed_at`.
- DB rejects `status='TODO'` with non-null `completed_at`.
- Composite FK rejects a `task_categories` row whose `user_id` does not match the task or category owner.
- Category deletion transactionally removes the category, every assigned active/trashed task, and all association rows for the affected tasks; rollback preserves all rows on failure.
- Restore preserves assignments.

---

## 3. Backend Design

### 3.1 Module and file structure

```text
taskflow-backend/
├── prisma/
│   ├── schema.prisma                         # modify: enums, Task, TaskCategory, relations
│   └── migrations/
│       └── 20261210090000_tasks/migration.sql
├── src/
│   ├── app.ts                                # modify: mount tasks router
│   └── modules/tasks/
│       ├── tasks.routes.ts
│       ├── tasks.controller.ts
│       ├── tasks.service.ts
│       ├── tasks.repository.ts
│       ├── tasks.schemas.ts
│       ├── tasks.mappers.ts
│       ├── tasks.types.ts
│       └── task-dates.ts
└── tests/
    ├── unit/
    │   ├── tasks-schemas.test.ts
    │   └── task-dates.test.ts
    └── tasks/
        ├── tasks-create.test.ts
        ├── tasks-list.test.ts
        ├── tasks-detail-update.test.ts
        ├── tasks-delete-trash.test.ts
        └── tasks-ownership.test.ts
```

### 3.2 Configuration

- No new environment variables.
- Reuse `DATABASE_URL`, `TEST_DATABASE_URL`, `AUTH_ACCESS_TOKEN_SECRET`, and test setup.
- PostgreSQL 13+ for `normalize()`; the trigram index requires `pg_trgm` available in the image.
- Mount after Categories:

```ts
app.use("/api/v1", tasksRouter);
```

`tasksRouter` defines both `/tasks...` and `/trash/tasks...` paths.

### 3.3 Error model

| Condition | HTTP | Code |
|---|---:|---|
| Missing/invalid access token | 401 | `UNAUTHORIZED` |
| Zod validation failure | 400 | `VALIDATION_ERROR` |
| Task/category missing, foreign, trashed, or not restorable | 404 | `NOT_FOUND` |
| Unexpected | 500 | `INTERNAL_SERVER_ERROR` |

Business functions throw `HttpError` directly (existing pattern) with generic messages. Ownership failures never distinguish “missing” from “foreign”.

### 3.4 Request validation

`tasks.schemas.ts`:

- `taskIdParamsSchema`: UUID.
- `titleSchema`: raw forbidden-control check → trim → 1–120 code points → canonical visible character (approved length limit, `OQ-TASK-06`).
- `descriptionSchema`: optional/nullable; trim; ≤2,000 code points; line breaks allowed; controls/bidi overrides rejected; empty → null (approved length limit, `OQ-TASK-06`).
- `dueDateSchema`: strict `YYYY-MM-DD` regex + real calendar round-trip; returns the original string.
- `categoryIdsSchema`: array of UUIDs, max 100; duplicates removed by `Set`.
- `statusSchema`, `prioritySchema`: enums.
- `createTaskSchema`: title required; optional description/status/priority/dueDate/categoryIds; `.strict()` rejects unknown keys.
- `updateTaskSchema`: all writable fields optional; refine at least one present; `.strict()` rejects unknown keys; `completedAt`, `userId`, `deletedAt`, and timestamps are absent.
- `listTasksQuerySchema`: status/priority/categoryId/dueDate/dueFrom/dueTo/today/overdue/q/sort/page/pageSize with cross-field refinements; `.strict()` rejects unknown query keys.
- `trashTasksQuerySchema` and task-id params are strict as well. Unknown task input fields produce `400 VALIDATION_ERROR` per approved `OQ-TASK-16`.
- `trashTasksQuerySchema`: page/pageSize.

Boolean query parsing uses literal `"true"`/`"false"` (not `z.coerce.boolean`, which would treat `"false"` as true).

### 3.5 Endpoint design

#### 3.5.1 `GET /api/v1/tasks`

Controller parses query and calls `listTasks(userId, query)`. Service:

1. If `today`/`overdue`, load the user’s `timezone` (owned query).
2. Compute user-local `YYYY-MM-DD` with `Intl.DateTimeFormat("en-CA", { timeZone })` and `formatToParts`.
3. Build a Prisma `where` object with `userId`, `deletedAt: null`, and all filters.
4. Map `sort` to `orderBy` plus `{ id: "desc" }`.
5. Run `findMany` with `skip = (page - 1) * pageSize`, `take = pageSize` and a matching `count`.
6. Map rows to `TaskDto` with embedded categories.

Search: the query schema trims `q`; whitespace-only input becomes an empty query and adds no filter. Non-empty input that canonicalizes to empty is rejected by schema validation with `400 VALIDATION_ERROR` (approved `OQ-TASK-05`). The service retains a defensive empty-predicate guard if called without route validation. Other input is canonicalized and matched as a literal substring in `searchKey`; `%`, `_`, and `\\` are escaped.

Date filters use `new Date(`${value}T00:00:00.000Z`)` for Prisma `@db.Date` comparisons. No timezone conversion occurs for stored values.

#### 3.5.2 `POST /api/v1/tasks`

Service resolves `completedAt`:

- `status === "DONE"` → `now`
- otherwise → `null`

Repository transaction:

1. If `categoryIds.length > 0`, `tx.category.findMany({ where: { userId, id: { in } } })`.
2. If the count is lower than the distinct requested count → return a sentinel that the service maps to `404 NOT_FOUND`.
3. `tx.task.create` with `taskCategories: { create: ids.map(...) }`.
4. Commit and return with category summaries.

#### 3.5.3 `GET /api/v1/tasks/:taskId`

Repository `findFirst({ where: { id, userId, deletedAt: null }, include: categories })`. Missing → `404`.

#### 3.5.4 `PATCH /api/v1/tasks/:taskId`

1. Load active owned task with assignments.
2. If no supplied field differs → return current DTO (no `updatedAt` bump).
3. Compute next status and `completedAt`:
   - current not DONE + next DONE → `now`
   - current DONE + next DONE → preserve
   - next not DONE → `null`
4. Transaction:
   - Re-validate categories if provided.
   - Update task fields with `updateMany({ where: { id, userId, deletedAt: null } })` to preserve ownership and active state.
   - If `categoryIds` provided, `deleteMany` existing assignments then `createMany` new ones.
   - Re-read task with categories.
5. If the row disappeared (concurrent delete), map to `404`.

Atomicity: category validation, task update, assignment delete, and assignment insert share one transaction. Any failure rolls back all of them.

#### 3.5.5 `DELETE /api/v1/tasks/:taskId`

`updateMany({ where: { id, userId, deletedAt: null }, data: { deletedAt: now } })`; count 0 → `404`; success `204`. Assignments remain.

#### 3.5.6 `GET /api/v1/trash/tasks`

`where: { userId, deletedAt: { not: null } }`, `orderBy: [{ deletedAt: "desc" }, { id: "desc" }]`, page/pageSize, count. No search/filters.

#### 3.5.7 `POST /api/v1/trash/tasks/:taskId/restore`

`updateMany({ where: { id, userId, deletedAt: { not: null } }, data: { deletedAt: null } })`; count 0 → `404`; re-read and return `200`. `updatedAt` is Prisma-managed. Assignments are untouched.

### 3.6 Repository responsibilities

| Function | Scope |
|---|---|
| `findActiveTaskById(userId, id)` | Includes categories; active only. |
| `findTrashedTaskById(userId, id)` | Trashed only. |
| `listActiveTasks(userId, where, orderBy, skip, take)` | Page rows. |
| `countActiveTasks(userId, where)` | Total. |
| `listTrashedTasks(...)`, `countTrashedTasks(...)` | Trash. |
| `findOwnedCategories(userId, ids)` | Same-user validation. |
| `createTaskWithCategories(...)` | Transaction. |
| `updateTaskWithCategories(...)` | Transaction. |
| `softDeleteTask(userId, id)` | Active-only updateMany. |
| `restoreTask(userId, id)` | Trashed-only updateMany. |
| `findUserTimezone(userId)` | Today/overdue. |

Every function takes `userId`; no repository function exposes an unscoped task query.

### 3.7 Pagination

- `page` starts at 1; `skip = (page - 1) * pageSize`.
- `pageSize` default 20, max 100.
- `total` from a matching count query.
- Tie-breaker `id DESC` appended to every sort.
- Page beyond the last returns `items: []` with the requested page and correct total.

### 3.8 Date handling

`task-dates.ts` exposes:

- `isValidDateOnly(value)`: regex + `Date.UTC` round-trip; rejects `2026-02-30`.
- `dateOnlyToUtcDate(value)`: `new Date(`${value}T00:00:00.000Z`)`.
- `dateToDateOnly(date)`: reads UTC year/month/day and formats `YYYY-MM-DD`; never uses local getters.
- `todayInTimeZone(timeZone)`: `Intl.DateTimeFormat("en-CA", { timeZone, year, month, day })` with `formatToParts` for a stable `YYYY-MM-DD`.
- Invalid stored timezone falls back to `Asia/Tehran`; registration no longer accepts a user-supplied timezone and assigns this server default. The fallback protects legacy or externally corrupted rows.

### 3.9 Security boundaries

- `requireAuth` is the only source of `userId`.
- Zod schemas omit `userId`, `completedAt`, `deletedAt`, `createdAt`, `updatedAt`, and `searchKey`; `.strict()` rejects unknown body/query keys with `400 VALIDATION_ERROR`.
- Every Prisma `where` includes `userId`.
- Category IDs are validated by an owned query before assignment.
- Composite FKs backstop application validation.
- LIKE metacharacters are escaped; search uses Prisma parameters.
- Error responses never include SQL, stack traces, token material, raw search keys, or another user’s identifiers.
- Category-filter values are UUID-validated.
- No optimistic mutation path that could show unconfirmed data as authoritative.

### 3.10 Logging

- No info-level logging of titles, descriptions, search queries, token values, or request bodies.
- Unexpected errors flow through the existing handler, which logs only at 5xx and returns a generic envelope.

---

## 4. Frontend Design

### 4.1 Module and file structure

```text
taskflow-frontend/src/
├── app/(app)/
│   ├── tasks/index.tsx
│   ├── tasks/new.tsx
│   ├── tasks/[taskId].tsx
│   └── tasks/trash.tsx
├── features/tasks/
│   ├── api/tasks-api.ts
│   ├── components/
│   │   ├── TaskRow.tsx
│   │   ├── TaskForm.tsx
│   │   ├── TaskFilters.tsx
│   │   ├── TaskStatusBadge.tsx
│   │   ├── CategoryMultiSelect.tsx
│   │   ├── DueDateField.tsx
│   │   ├── TasksEmptyState.tsx
│   │   └── TasksErrorState.tsx
│   ├── hooks/
│   │   ├── useTasks.ts
│   │   ├── useTask.ts
│   │   ├── useTrashTasks.ts
│   │   └── useCategoryOptions.ts
│   ├── screens/
│   │   ├── TasksScreen.tsx
│   │   ├── TaskFormScreen.tsx
│   │   └── TrashScreen.tsx
│   ├── error-message.ts
│   ├── jalali.ts
│   ├── types.ts
│   └── validation.ts
├── features/auth/screens/HomeScreen.tsx       # modify: Tasks entry
├── i18n/messages/en.ts                        # modify: task keys
└── i18n/messages/fa.ts                        # modify: task keys
```

### 4.2 Screens and navigation

| Route | Screen | Behavior |
|---|---|---|
| `/(app)/tasks` | List | Search, status/priority filters, today/overdue toggles, sort cycle, pagination, add, Trash link. |
| `/(app)/tasks/new` | Create form | Title, description, status, priority, due date, categories. |
| `/(app)/tasks/[taskId]` | Edit form | Loads active task, saves changed fields, delete confirmation. |
| `/(app)/tasks/trash` | Trash | Trashed rows, deleted date, restore action, pagination. |

Home adds a Tasks card above the Categories card. Both use the existing card pattern.

### 4.3 Data and state architecture

- Hooks own network state; screens own only form/search UI state.
- `useTasks`: items, status (`idle|loading|refreshing|success|error`), error, page, total, query/filters, `refresh`, `loadMore`, `setFilters`, `removeLocal`.
- Request IDs and `AbortController` guard against stale responses; `loadMore` is blocked while a refresh is in flight.
- `useTask`: active detail with loading/error/reload and abort on unmount.
- `useTrashTasks`: same pattern with restore mutation.
- `useCategoryOptions`: loads up to 100 owned categories for the form; exposes retry without blocking title entry.
- No optimistic mutations; success triggers refetch or local removal after confirmed `204`.

### 4.4 API module

`createTasksApi(requestWithAuth)`:

- `list(params, signal)` → `GET /api/v1/tasks?…`
- `get(id, signal)` → `GET /api/v1/tasks/:id`
- `create(input)` → `POST /api/v1/tasks`
- `update(id, input)` → `PATCH /api/v1/tasks/:id`
- `remove(id)` → `DELETE /api/v1/tasks/:id`
- `listTrash(params, signal)` → `GET /api/v1/trash/tasks?…`
- `restore(id)` → `POST /api/v1/trash/tasks/:id/restore`

Query construction uses `URLSearchParams`; undefined values are omitted. Types mirror the documented DTO exactly.

### 4.5 List, search, filters, sort, and pagination

- Search is debounced 300 ms; clearing search refreshes immediately.
- Status chips: All, To do, In progress, Done.
- Priority chips: Any, Low, Medium, High, Urgent.
- Toggles: Today, Overdue (mutually exclusive in the UI).
- Sort cycles through default → due date ascending/descending → created ascending/descending → updated ascending/descending → title ascending/descending; displayed as an accessible button. The UI's default state omits the `sort` query parameter; API tokens are only `dueDate`, `createdAt`, `updatedAt`, or `title` with optional `-`.
- `FlatList` with `onEndReached`, footer spinner, and a next-page retry.
- `RefreshControl` for pull-to-refresh.
- Row shows title, status badge, priority label, Jalali due date (with overdue emphasis), and up to two category chips. Status uses text, not color alone.

### 4.6 Create/edit form

- Title uses `FormField` with a 120-code-point counter and field error.
- Description uses a multiline input with a 2,000-code-point limit and helper.
- Status and priority use accessible segmented `Pressable` groups (`radiogroup`/`radio`).
- Due date uses `CalendarDatePicker`: Persian locale presents the Jalali calendar in RTL; English presents the Gregorian calendar in LTR. The selected date is normalized to Gregorian `YYYY-MM-DD` for API/storage and filter queries, without timestamp parsing. Clear is available and invalid date values show a field error. The UI choice remains tracked as provisional/open under `OQ-TASK-11`.
- Categories use an accessible multi-select of owned categories with checkmark state, loading/error/retry from `useCategoryOptions`.
- Submit is disabled while pending; a `submitting` guard prevents duplicate requests.
- Edit mode sends only changed fields; `categoryIds` is always the full selected set when changed.
- Delete uses `ConfirmDialog` with Trash/restore copy and pending state.
- **Cross-feature reminders:** after a successful create/update, the screen best-effort loads notification preferences and syncs the saved task; restore performs the same sync; successful soft delete best-effort cancels the task's local reminder. Reminder failures never undo or report failure for the Task API mutation. Native scheduling requires reminders enabled and OS permission already granted; the task flow does not prompt for permission. The settings screen handles opt-in and permission requests, while the notification listener records delivered reminders in the owner-scoped inbox through main specification §4.1.

### 4.7 Delete and Trash

- Delete confirmation copy: the task moves to Trash and can be restored; category assignments are preserved.
- After `204`, the edit screen returns to the list and the list refetches.
- Trash rows show title, deleted date (Jalali), and a Restore button with pending state.
- Restore success removes the row locally and surfaces success copy.
- Trash supports pull-to-refresh, pagination, empty, error+retry, and loading states.

### 4.8 Loading, error, empty, and success states

| State | Presentation |
|---|---|
| Initial loading | Centered spinner + localized label. |
| Empty | Explanation + create action (or restore hint in Trash). |
| No filter results | Explanation + clear-filters action. |
| Initial error | Error state + retry. |
| Refresh error with rows | Rows remain; non-blocking footer/notice. |
| Load-more pending | Footer spinner. |
| Load-more error | Footer copy + retry. |
| Submit pending | Button spinner/pending label; inputs disabled. |
| Field error | Localized inline error with alert/live region. |
| Success | Navigation back/refresh; optional localized confirmation. |

### 4.9 Persian RTL and English support

- Default locale remains `fa`; `isRtl` drives `rowDirectionStyle`, `textDirectionStyle`, and `inputDirectionStyle`.
- Chevrons mirror; date/status text uses bidirectional text styles.
- Date presentation follows the active locale: Persian (`fa`) uses Jalali with RTL layout; English (`en`) uses Gregorian with LTR layout. Form/filter values remain Gregorian `YYYY-MM-DD`.
- All new strings are added to both `en.ts` and `fa.ts`; `MessageKey` stays exhaustive.

### 4.10 Accessibility

- Interactive rows use `accessibilityRole="button"` with clear labels/hints.
- Status/priority groups use radio semantics and `accessibilityState`.
- Errors use `accessibilityRole="alert"` and `accessibilityLiveRegion="polite"`.
- Interactive targets use the shared 48×48 logical-unit minimum through `layout.minTouchTarget`.
- Status is conveyed by text labels; category color is never the only identifier.
- Decorative glyphs are hidden from assistive technology.
- Loading spinners have labels.

### 4.11 Design system and visual rules

- Reuses the shared purple/indigo light/dark token system, semantic surfaces, 10–28 px radii, spacing scale, and shared icon/button components; see [`docs/design-system.md`](../../design-system.md). Token values are provisional because the visual reference image was unavailable in the implementation workspace.
- Priority uses text + optional restrained accent, not color alone.
- Overdue uses error copy plus icon/text; no flashing or motion.
- Rows are memoized with stable callbacks to keep list scrolling smooth.
- Safe-area insets are applied to screens; forms use `KeyboardAvoidingView` + `ScrollView`.

### 4.12 Skills inspected and applied

| Skill | Applied guidance |
|---|---|
| `tdd` | Behavior-first test slices; RED/GREEN/REFACTOR; tests added to real npm scripts; ownership/error/edge cases tested. |
| `security-best-practices` | Server-side authorization, ownership in every query, same-user validation, no mass assignment, input validation, no secrets in logs/errors, composite DB FKs, LIKE escaping. |
| `vercel-react-native-skills` | Virtualized `FlatList` (no new list dependency), memoized rows, stable callbacks, `Pressable`, safe-area-aware screens, minimal state, text inside `Text`, style tokens. |
| `ui-ux-pro-max` | Purple/indigo productivity palette, clear hierarchy, 48 logical-unit targets, visible focus/pressed states, explicit empty/error/loading states, accessible labels and non-color status cues, RTL mirroring. |

**Conflict resolution:** The RN skill prefers `LegendList`/`FlashList`; the project forbids new dependencies, so `FlatList` is the virtualized compromise. The skill also recommends React Compiler-aware memoization; the project has not enabled React Compiler, so explicit `memo`/`useCallback` are used.

### 4.13 Web behavior

- The same screens run on web via Expo export.
- `KeyboardAvoidingView` uses platform-appropriate behavior; web export is part of validation.
- Date selection uses the shared `CalendarDatePicker` cross-platform; it presents the active locale calendar and converts selections to Gregorian date-only strings. It does not depend on a browser-native input or platform picker dependency.
- No browser-only API is used.

---

## 5. TDD Implementation Plan

Each slice followed RED → GREEN → REFACTOR. Tests were written against intended behavior before or alongside implementation and then run through the real npm scripts. No existing test was weakened.

### Slice 1 — Date and schema units (RED → GREEN)

- `tests/unit/task-dates.test.ts`: valid/invalid date-only values, leap years, UTC round-trip, timezone today.
- `tests/unit/tasks-schemas.test.ts`: approved title/description limits, control characters, due-date rejection, categoryIds dedupe/max, list cross-field rules, strict unknown-field rejection, and no `completedAt` write.
- Implement `task-dates.ts` and `tasks.schemas.ts` until green.

### Slice 2 — Create and category assignment

- `tests/tasks/tasks-create.test.ts`: auth, defaults, DONE completion, invalid title, strict unknown-field rejection, category round-trip, foreign category 404, atomic rollback, cross-user isolation, and no active-task quota on create/restore.
- Implement repository/service/controller/routes and migration.
- Refactor mapping and error helpers.

### Slice 3 — List, search, filter, sort, pagination

- `tests/tasks/tasks-list.test.ts`: active-only, default order, page/total, status/priority/category filters, due-date/range, today/overdue timezone, canonical search, literal wildcards, sort tokens, validation errors.
- Implement service query builder, timezone helper, search predicate, pagination.
- Refactor query construction into small pure helpers where useful.

### Slice 4 — Detail, update, completion, assignments

- `tests/tasks/tasks-detail-update.test.ts`: active-only detail, partial update, completion transitions, clear description/due date, category replacement/clear/dedupe, empty PATCH, no-op, foreign/trashed 404.
- Implement update transaction and completion logic.

### Slice 5 — Delete, Trash, restore, ownership

- `tests/tasks/tasks-delete-trash.test.ts`: soft delete, hidden from active, assignments preserved, Trash order/pagination, restore, repeated DELETE for an owned trashed task returns `204`, repeated restore returns `404`.
- Task ownership tests assert cross-user isolation; category deletion tests assert no foreign-owner changes, full task/association deletion for affected owner tasks, and transactional rollback.
- Implement delete/trash/restore and helpers.

### Slice 6 — Frontend API, hooks, Jalali

- `__tests__/tasks/tasks-api.test.ts`: URL/verbs/body/errors.
- `__tests__/tasks/jalali.test.ts`: known Gregorian↔Jalali pairs, leap behavior, invalid input.
- `__tests__/tasks/tasks-list.test.tsx`: loading, populated, empty, no-results, error/retry, search/filter/sort, pagination, stale cancellation, RTL.
- `__tests__/tasks/task-form.test.tsx`: create/edit, validation, submit guard, category selection, due date, server error, delete confirm.
- `__tests__/tasks/task-trash.test.tsx`: Trash loading/list/restore/empty/error.
- Implement hooks/screens/components and i18n.

### Slice 7 — Integration hardening and full validation

- Cross-check Home navigation.
- Run backend lint/typecheck/build/full tests, frontend lint/typecheck/tests/web export, Prisma validate/migrate status/drift.
- Re-run Feature 01/02 regression tests.
- Self-review for security, ownership, RTL, accessibility, and stale state.

### Slice order summary

| Slice | Deliverable | Depends on |
|---|---|---|
| 1 | Date/schema units | Feature 02 canonicalizer |
| 2 | Create + assignments | Schema/migration |
| 3 | List/filter/sort/search | Create/query plumbing |
| 4 | Detail/update/completion | Create |
| 5 | Delete/Trash/restore/ownership | Update |
| 6 | Frontend API/hooks/UI | Backend contract |
| 7 | Full validation/regression | All |

---

## 6. Security and Testing

### 6.1 Test layers

| Layer | Purpose |
|---|---|
| Unit | Date parsing, schemas, sort/filter helpers, Jalali conversion. |
| DB integration | Constraints, composite FKs, trigger, cascade behavior. |
| API integration | Auth, validation, ownership, CRUD, Trash, pagination, search, completion. |
| Frontend component/integration | States, forms, navigation calls, API wiring, RTL/accessibility. |

### 6.2 Backend unit tests

- `task-dates`: invalid calendar dates, leap year, DATE-only round-trip, timezone today.
- `tasks-schemas`: approved title/description limits, due date, categoryIds dedupe/max, list query refinements including canonical-empty search rejection, update emptiness, strict unknown-field rejection, and `completedAt` exclusion.

### 6.3 Database/API tests

- Unauthorized endpoints.
- Cross-user read/update/delete/restore/category assignment.
- CHECK invariant (via API and direct DB where practical).
- Composite FK rejection.
- Category deletion permanently cascades to all linked tasks and their associations in the Categories service transaction.
- Search canonical variants and literal `%`/`_`.
- today/overdue with non-default user timezone.
- Pagination boundaries.

### 6.4 Frontend tests

- API path/query/verb/body/error parsing.
- List loading → success, empty, no-results, error+retry, pagination, search debounce, filter/sort calls, stale request handling.
- Form validation, submit guard, edit diffing, category selection, due date preview, delete confirm, server errors.
- Trash list/restore/empty/error.
- RTL row direction and accessible labels.
- Jalali formatting.

### 6.5 Test data and isolation

- `tests/helpers/test-db.ts` truncates `task_categories, tasks, categories, refresh_tokens, user_sessions, users` in FK-safe order.
- New `tasks-fixtures.ts` creates owned tasks/categories and auth headers.
- Frontend tests mock the API module and `useAuth` per existing Category patterns; no real network calls.

### 6.6 Security-specific acceptance criteria

- No endpoint accepts `userId` or `completedAt`; strict task body/query schemas reject all unknown fields with `400 VALIDATION_ERROR`.
- All ownership failures are `404`.
- Category IDs are validated against the owner before use.
- Composite FKs are exercised by a direct DB test.
- Search input cannot inject SQL/wildcards.
- Errors do not leak internals.
- Refresh/session behavior is inherited unchanged from Authentication.

---

## 7. Validation and Readiness

### 7.1 Files created or modified

**Backend**

- `prisma/schema.prisma` (modified)
- `prisma/migrations/20261210090000_tasks/migration.sql` (new)
- `src/app.ts` (modified)
- `src/modules/tasks/*` (new)
- `tests/helpers/test-db.ts` (modified truncate)
- `tests/helpers/tasks-fixtures.ts` (new)
- `tests/unit/task-dates.test.ts`, `tests/unit/tasks-schemas.test.ts` (new)
- `tests/tasks/*.test.ts` (new)

**Frontend**

- `src/features/tasks/*` (new)
- `src/app/(app)/tasks/*` (new)
- `src/features/auth/screens/HomeScreen.tsx` (modified)
- `src/i18n/messages/en.ts`, `fa.ts` (modified)
- `__tests__/tasks/*` (new)

**Docs**

- `docs/features/03-tasks/specification.md`, `product-decisions.md`, `technical-design.md`.

### 7.2 Commands

```bash
# Backend
cd taskflow-backend
npm run prisma:validate
npx prisma migrate status
npm run lint
npm run typecheck
npm run build
npm test

# Frontend
cd taskflow-frontend
npm run lint
npm run typecheck
npm test
npm run build
```

Schema drift check (after applying migrations). Prisma 7 requires the shadow
database to be declared in the Prisma config, so use a temporary config that
points `shadowDatabaseUrl` at a disposable database:

```bash
cd taskflow-backend
cat > prisma.drift.config.ts <<'EOF'
import "dotenv/config";
import { defineConfig, env } from "prisma/config";
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    url: env("DATABASE_URL"),
    shadowDatabaseUrl: env("DRIFT_SHADOW_DATABASE_URL"),
  },
});
EOF
docker exec taskflow-postgres psql -U taskflow -d postgres -c 'CREATE DATABASE taskflow_shadow;'
DRIFT_SHADOW_DATABASE_URL="postgresql://taskflow:taskflow_dev_password@localhost:5433/taskflow_shadow?schema=public" \
  npx prisma migrate diff \
  --config prisma.drift.config.ts \
  --from-migrations=prisma/migrations \
  --to-schema=prisma/schema.prisma \
  --exit-code
rm prisma.drift.config.ts
docker exec taskflow-postgres psql -U taskflow -d postgres -c 'DROP DATABASE taskflow_shadow;'
```

Result: `No difference detected.` The trigram index is declared in the Prisma
schema as `@@index([searchKey(ops: raw("gin_trgm_ops"))], type: Gin, map:
"tasks_search_key_trgm_idx")`, so the raw SQL index and the Prisma schema agree.

The schema-drift result above is a historical record; it was not rerun in this
mission. No database operation was performed during the 2026-12-12 reconciliation.

> Validation entries §7.2.1–§7.2.5 are dated historical snapshots. The later §7.2.6 backend follow-up supersedes their older backend unit/typecheck/build claims; PostgreSQL integration remains unverified.

### 7.2.1 Reconciliation validation (2026-12-12)

- Frontend `npm run test`: **24 suites / 146 tests passed**. Frontend `npm run typecheck`, `npm run lint`, and the Expo web export `npm run build` also passed. No native/device build was run.
- Backend `npm run lint`: **passed**. Focused non-database checks passed **6 files / 24 tests**, including task date-filter intersections and mocked database-safety probes.
- Backend `npm run test:unit`: **partial / nonzero exit** — 16 files / 199 tests passed; `tests/health.test.ts` could not import the missing generated Prisma client and ran 0 tests. This command did not run migrations or connect to PostgreSQL.
- Prisma generation failed on an engine-download TLS disconnect. A direct backend `tsc --noEmit` attempt fails because the generated Prisma client/types are absent (with dependent implicit-`any` diagnostics); backend typecheck/build and Prisma validation/migration status are therefore not verified. No DB integration test ran because no safe test database was available.

### 7.2.2 Design-system harmonization validation (2026-12-12)

- Frontend Jest: **29 suites / 172 tests passed**. Frontend typecheck and lint passed with no warnings; Expo web export passed. Coverage adds accessible password reveal independence/focus, theme recoloring, More preferences, bottom-navigation/FAB routes and RTL mirroring.
- Backend lint passed; the focused PostgreSQL-safety unit checks passed **3 files / 10 tests**. Isolated strict TypeScript checks passed for the DB probe adapter and migration-order test.
- Full backend `npm run typecheck` remains blocked before `tsc`: Prisma generation could not fetch the schema-engine checksum over TLS from `binaries.prisma.sh`. Direct full `tsc --noEmit` also reports absent ignored generated Prisma-client types and dependent implicit-`any` diagnostics in application and Prisma-backed test files. Do not claim full backend typecheck/build passed.
- No database connection, migration, schema/API/business-logic change, native/device build or mockup comparison occurred. The referenced mockup image was unavailable; palette values remain provisional until it can be reviewed.

### 7.2.3 Profile, filter-panel, and navigation improvements (2026-12-12)

- Frontend Jest: **34 suites / 221 tests passed**. Frontend typecheck and lint passed; Expo web export passed.
- Bottom-navigation focused suite: **12 tests passed**, including WCAG AA inactive-label contrast, light/dark selected styling, RTL/LTR, cross-tab routing, and repeated selected-tab no-op. This does not replace the required native-device check of scroll/form retention or flicker.
- Backend lint passed. `npm run test:unit -- tests/unit`: **24 files / 212 tests passed**, including the current-user route seam, filter-schema semantics, and task service date-filter tests. Full `npm run test:unit`: **25 files / 239 tests passed, one suite failed** because `tests/health.test.ts` cannot import the missing generated Prisma client.
- A database-backed `GET /api/v1/auth/me` integration case and public task-list filter integration assertions were added but not run; Docker/PostgreSQL is unavailable in this environment.
- Backend typecheck could not start because Prisma client generation failed while fetching the schema-engine checksum from `binaries.prisma.sh` over TLS. The environment also runs Node 22.22.3 while both packages require Node >=24. No backend build, migration, or database integration result is claimed.

### 7.2.4 Expanded navigation, profile, filter, and contract audit (2026-12-12)

- All runnable frontend checks used Node **24.24.0** via the npm-provided Node executable. Jest passed **35 suites / 223 tests**; frontend lint, typecheck, and Expo web export passed. The focused navigation/profile/filter set passed **7 suites / 59 tests**.
- The navigation suite now includes Expo Router's real testing-library navigator (not the centralized `expo-router` mock). It switches between actual tab-navigator routes and checks the prior route instance, task draft, modeled scroll position, and selected-tab no-op. This is route-level automated evidence only; it does not prove physical-device scroll restoration or visual flicker.
- Filter-sheet drafts now survive backdrop/X/Back dismissal and reopening; keyboard dismissal is shared across close paths. Reset explicitly clears draft and applied values. The focused disclosure/list interaction tests pass.
- The app shell now uses Expo Router `Tabs` with nested task/category stacks; tab actions focus the existing tab rather than pushing duplicate root screens. No route paths changed.
- Backend lint passed and full `npm run test:unit` passed **26 files / 243 tests** under Node **24.24.0**. `tests/health.test.ts` now isolates unrelated feature routers while retaining all four health/not-found assertions, so that health suite no longer depends on generated Prisma client files.
- New public task-list integration assertions cover AND-combinations of search/status/priority/category/date and a literal backslash search. The existing task-create integration assertion was updated to enforce the main-spec out-of-scope rule against a per-user active-task cap; task mutation routes no longer mount a per-user rate limiter. These PostgreSQL-backed assertions were **not run**.
- Prisma generation, validation, and backend typecheck remain blocked before `tsc` because the Prisma 7.10.1 schema-engine checksum/binary request to `binaries.prisma.sh` fails TLS (`Client network socket disconnected before secure TLS connection was established`). Node 24 did not resolve the host restriction. The generated client is still absent; no backend build is claimed.
- No PostgreSQL connection, Docker, safe `TEST_DATABASE_URL`, or `DATABASE_URL` was available for integration/migration/schema-drift checks. A syntactically valid local-only `DATABASE_URL` was supplied only to Prisma validation/typecheck to reach Prisma's engine-download step; no connection or database operation was made. No migration ran.
- No Android/iOS native build or physical-device check was available. No migration or dependency was added, and no Feature 04 source was changed during this Tasks validation. This historical entry predates Feature 05; it is not a statement about the current repository scope.

### 7.2.5 Product Owner decision reconciliation and validation (2026-12-13)

- Backend checks under Node **24.24.0**: `npm run lint` passed; `npm run test:unit` passed **26 files / 245 tests**. The updated schema unit test confirms a non-empty search query that canonicalizes to empty is rejected.
- Frontend checks under Node **24.24.0**: Jest passed **35 suites / 224 tests**; `npm run lint`, `npm run typecheck`, and the Expo web export passed. The task-list test exercises the retryable UI state for the approved `400 VALIDATION_ERROR` search response.
- This is unit/component evidence only. PostgreSQL-backed create/restore quota and combined-filter/search integration tests remain unrun; no database connection or migration was performed. Do not treat test-file presence as integration verification.
- At that earlier validation point, Prisma schema validation and backend typecheck/build were unverified because the generated client was absent and engine-download requests to `binaries.prisma.sh` failed with a TLS disconnect. The later static typecheck/build result is recorded in §7.2.7 and does not validate a real Prisma engine or database.
- No native Android/iOS build or physical-device verification was performed. Automated route tests do not establish native scroll-offset, form-retention, safe-area, or flicker behavior.
- The OQ-TASK decisions in §7.5 were reconciled into the feature specification and decision log. No dependency or migration was added.

### 7.2.6 Backend regression and contract reconciliation (2026-12-12)

- Backend `npm run test:unit`: **passed, 32 files / 317 tests**. Backend `npm run lint`, `npm run typecheck`, and `npm run build` also passed under Node **24.24.0**. Typecheck/build generated Prisma Client 7.10.1 with a local `taskflow_test` URL and `PRISMA_SCHEMA_ENGINE_BINARY=/bin/true`; this is static generation/compilation evidence only, not verification of Prisma's real engine or PostgreSQL schema/runtime.
- The repository SQL-shape unit test was run RED because the query selected `pg_advisory_xact_lock(...)`'s PostgreSQL `void` result directly, then GREEN after the query projected `pg_advisory_xact_lock(...) IS NULL`. The reported Prisma deserialization error was not reproduced against PostgreSQL in this workspace. The transaction-scoped lock function, UUID-derived key, and service lock order are unchanged.
- The integration assertions reported as failing were reconciled against the existing approved category/task contracts, rather than changing production behavior: foreign category GET/PATCH remain `404`, foreign DELETE is a no-op `204`; strict category PATCH rejects client-supplied identity/generated fields with `400` and no mutation; preview task category summaries use the approved name-then-ID order; category deletion permanently deletes assigned active and trashed tasks, so restoring a deleted task returns `404`.
- Full backend `npm test`: **blocked before any test files ran** because the safety guard could not verify `localhost:5433/taskflow_test`. It attempted no migration or reset. The integration expectations above therefore remain unverified against live PostgreSQL; no main database or Docker volume was accessed.

### 7.2.7 Localized date entry, Notifications integration, and latest validation (2026-12-12)

- The task form and date filters now share `CalendarDatePicker`: Persian uses Jalali/RTL and English uses Gregorian/LTR; selected values and requests remain Gregorian date-only `YYYY-MM-DD`. Frontend tests cover exact-date and inclusive-range selection. This implementation does not resolve `OQ-TASK-11`, which remains open pending explicit Product Owner input.
- Task create/update/restore best-effort synchronizes eligible native reminders using the per-user Notifications preferences; soft delete cancels the local reminder. Reminder failures do not roll back or misreport Task API mutations. Permission prompting is handled by the notification settings flow, not task entry. Preference/inbox APIs and migration `20261212133000_notifications` are documented in the main specification §4.1; remote push is not implemented.
- Latest frontend validation: Jest **55 suites / 305 tests passed**; typecheck and lint passed; Expo web export passed. Latest backend database-independent unit run: **37 files / 374 tests passed**; lint, typecheck, and build passed. Backend Prisma Client generation/typecheck/build used `PRISMA_SCHEMA_ENGINE_BINARY=/bin/true` with a test-only URL; this is static/unit evidence, not real Prisma-engine or database validation.
- Checks ran on Node.js **22.22.3**, below both projects' declared `>=24` requirement. No dedicated `TEST_DATABASE_URL` was configured, so the guarded PostgreSQL target was not verified; no integration tests, migrations, resets, or other database operations were run. No native-device compatibility check was performed.

### 7.3 Known limits / follow-ups

- `OQ-TASK-04` date semantics were approved on 2026-12-12. `OQ-TASK-02`, `-03`, `-05`, `-06`, `-07`, and `-16` were approved on 2026-12-13; category response ordering (`OQ-TASK-15`) is covered by `-07`. Other choices remain provisional as documented, while `OQ-TASK-14` is out of scope.
- Physical Android/iOS device verification was not performed. The Expo Router testing-library test verifies the existing tab route retains its form draft and modeled scroll state and that selecting the active tab does not remount it, but actual native scroll offsets, form retention, safe-area behavior, and flicker still require device testing.
- `pg_trgm` must be available in deployment images.
- Page-based pagination may need revisiting at scale.
- Due-date entry uses `CalendarDatePicker`: Jalali/RTL in Persian and Gregorian/LTR in English. Selected dates and filter requests use Gregorian `YYYY-MM-DD`; frontend picker tests cover exact-date and inclusive-range filter selection. Native visual behavior remains unverified, and `OQ-TASK-11` remains open for an explicit product choice.
- Backend completion timestamps are server-managed on task status transitions and constrained by the database. The frontend has no quick completion toggle; this is tied to still-open `OQ-TASK-10` and is not treated as a missing approved requirement. No separate `completedAt` display is defined while `OQ-TASK-12` remains open.
- The filter UI keeps search visible and places status, priority, category, date, today/overdue, and sorting controls in a scrollable bottom sheet. Drafts apply only via Apply; dismissing preserves an unapplied draft for reopening; Reset clears the draft, applied filters, and search; the active count reflects applied search/filter/sort state. Frontend interaction tests and backend schema/date-filter unit tests pass, but database-backed filter semantics remain unverified.
- Cold token restoration now refreshes tokens and fetches the authenticated `UserDto` from `GET /api/v1/auth/me`. The endpoint adds no database fields or token changes. A transient profile network error keeps the session but leaves identity unavailable until the next cold-start retry; UI uses no fake name and hides name-derived initials for empty names.
- The frontend now consumes active light/dark semantic theme tokens across auth, home, category, task, Trash, dialog, and app-shell surfaces. Source-mockup review remains outstanding.

### 7.4 Out-of-scope items (do not implement here)

Dashboard, permanent delete, recurring tasks, notification preferences/inbox/delivery policy, remote push, attachments, subtasks, sharing, bulk actions, offline queues, task quotas, task-specific mutation rate limiting, category/auth redesign, Task-specific new dependencies, commits. Cross-feature task-bound local reminder synchronization is implemented through the Notifications module and described in main specification §4.1; no native device compatibility claim is made.

### 7.5 Search/filter and Product Owner contract reconciliation

The following Product Owner decisions are recorded in `product-decisions.md` §7 and now define the Feature 03 contract:

- **`OQ-TASK-02` (2026-12-13):** List and Trash responses use `{ items, page, pageSize, total }`; defaults are page 1/pageSize 20, maximum pageSize 100. Current statuses are retained: create `201`; task/Trash GET, PATCH, and restore `200`; DELETE `204`. Empty PATCH returns `400 VALIDATION_ERROR`; no-op PATCH returns the current resource without changing `updatedAt`.
- **`OQ-TASK-03` (2026-12-13):** Supported sort tokens are `dueDate`, `createdAt`, `updatedAt`, and `title`, with optional `-`. Omitted `sort` uses the approved default order; explicit `default` and priority tokens are rejected. Descending due-date keeps nulls last, and `id DESC` remains the deterministic tie-breaker. The filter UI's default state omits the API sort parameter.
- **`OQ-TASK-04` (2026-12-12):** Compatible filters combine with AND; exact `dueDate` cannot combine with `dueFrom`/`dueTo`; range bounds are inclusive and ordered; `today` and `overdue` are mutually exclusive, use the stored IANA timezone, and exclude `DONE`. Invalid combinations return `400 VALIDATION_ERROR`.
- **`OQ-TASK-05` (2026-12-13):** Whitespace-only search means no filter. Non-empty input that canonicalizes to empty returns `400 VALIDATION_ERROR`. Other search input is a literal canonical substring over title and description; `%`/`_` are literal and the existing `pg_trgm` GIN index is retained.
- **`OQ-TASK-06` (2026-12-13):** Keep the existing title maximum of 120 code points and description maximum of 2,000 code points. The existing trim, empty-description, Unicode, and control validation remains unchanged.
- **`OQ-TASK-07` (2026-12-13):** Deduplicate category UUIDs before enforcing the maximum of 100 unique IDs; validate same-owner IDs; replace assignments atomically; missing/foreign IDs return `404`; response category order is name ASC then ID ASC. This also covers `OQ-TASK-15`.
- **`OQ-TASK-16` (2026-12-13):** Task create/update bodies and list/Trash query schemas are strict; unknown fields return `400 VALIDATION_ERROR` rather than being stripped or ignored.
- **`OQ-TASK-14` scope:** Task creation/restoration have no active-task quota, and task mutation routes have no task-specific rate limiter. The standalone limiter helper is not mounted; broader abuse controls remain project-wide and outside Feature 03.

**Implementation and verification facts:**

- Migration `20261210090000_tasks` maintains `search_key` from canonicalized title + description and creates the trigram GIN index. The service uses the application canonicalizer and escapes `\\`, `%`, and `_` for literal substring matching.
- Schema unit tests cover the approved canonical-empty search error, whitespace query normalization, strict unknown-field rejection, category-ID deduplication/max, sort tokens, and date-query refinements. Backend lint/unit and full frontend validation evidence is recorded in §7.2.5.
- Database/API integration tests cover combined AND filters, Persian/wildcard/backslash search literals, whitespace-only and canonical-empty queries, and create/restore beyond 10,000 active tasks. These tests have not run because PostgreSQL/test-database access is unavailable; their presence is not verification.
- No physical Android/iOS device verification is claimed. Automated frontend route/navigation tests do not establish native scroll or form-state retention.

Product decisions for `OQ-TASK-01`, `-08` through `-13` remain open or deferred as listed in `product-decisions.md`. `OQ-TASK-14` is out of scope.

---

## 8. Traceability and Change Control

| Approved source | Implementation |
|---|---|
| §1.6 `tasks` schema | Prisma `Task`, migration table/CHECK/indexes |
| §1.7 `task_categories` | Prisma `TaskCategory`, composite FKs, cascade tests |
| §2.4 endpoints/response | `tasks.routes.ts`, controller, DTO |
| §2.7 errors | `HttpError` + global handler |
| §3 canonicalization | `search_key` trigger + canonical query |
| §4.1 status/priority/date/Trash | Service transitions, sort map, date helper, soft delete/restore |
| §4.2 category deletion rule | Composite FKs + category-deletion regression test |
| §5 Dashboard consumed semantics | today/overdue pending-only filter |

Changes to endpoint paths, statuses, fields, error codes, date semantics, or Trash behavior require Product Owner approval and a main-specification update first. Engineering-only changes that preserve the contract may update this document.
