import { PersonalStoreError } from "../../lib/personal-store-error";
import { todayGregorianDateOnly, isValidGregorianDateOnly } from "../tasks/jalali";
import { validateTaskDescription, validateTaskDueDate, validateTaskTitle } from "../tasks/validation";
import { validateCategoryColor, validateCategoryName } from "../categories/validation";
import type {
  Category,
  CategoryListResponse,
  CreateCategoryInput,
  ListCategoriesParams,
  UpdateCategoryInput,
} from "../categories/types";
import type { DashboardSummary } from "../dashboard/types";
import type {
  NotificationInboxItem,
  NotificationInboxResponse,
  NotificationPreferences,
} from "../notifications/types";
import type {
  PersonalDataDocument,
  PersonalDataExportType,
  TaskCategoryLinkExportRecord,
  TaskExportRecord,
  CategoryExportRecord,
  NotificationInboxExportRecord,
} from "../data-migration/backup-format";
import { buildPersonalDataDocument } from "../data-migration/build-personal-document";
import { parsePersonalDataJson } from "../data-migration/backup-format";
import type {
  CreateTaskInput,
  ListTasksParams,
  Task,
  TaskListResponse,
  TaskPriority,
  TaskStatus,
  UpdateTaskInput,
} from "../tasks/types";
import { canonicalizeText } from "./canonicalize";
import type { AppPreferences, PersonalStore } from "./personal-store";
import type { SQLiteConnection, SQLiteExecutor } from "./sqlite-database";

type TaskRow = {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  completedAt: string | null;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

type CategoryRow = {
  id: string;
  name: string;
  color: string | null;
  createdAt: string;
  updatedAt: string;
  taskCount?: number;
};

type TaskCategoryRow = { taskId: string; categoryId: string; createdAt: string };
type CategorySummaryRow = { id: string; name: string; color: string | null };
type AppPreferenceRow = AppPreferences & { hasUserChanges: number };
type NotificationPreferenceRow = {
  taskRemindersEnabled: number;
  reminderTime: string;
  createdAt: string;
  updatedAt: string;
};
type NotificationInboxRow = {
  id: string;
  type: "TASK_REMINDER";
  taskId: string;
  taskTitle: string;
  dueDate: string;
  createdAt: string;
  readAt: string | null;
};

const DEFAULT_TIMEZONE = "Asia/Tehran";
const CATEGORY_LIMIT = 50;
const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  taskRemindersEnabled: true,
  reminderTime: "09:00",
};

function nowIso(): string {
  return new Date().toISOString();
}

function createUuid(): string {
  const bytes = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.map((byte) => byte.toString(16).padStart(2, "0"));
  return [
    hex.slice(0, 4).join(""),
    hex.slice(4, 6).join(""),
    hex.slice(6, 8).join(""),
    hex.slice(8, 10).join(""),
    hex.slice(10, 16).join(""),
  ].join("-");
}

function missingTask(): PersonalStoreError {
  return new PersonalStoreError(404, "NOT_FOUND", "Task not found");
}

function missingCategory(): PersonalStoreError {
  return new PersonalStoreError(404, "NOT_FOUND", "Category not found");
}

function validationError(field: string): PersonalStoreError {
  return new PersonalStoreError(400, "VALIDATION_ERROR", "Invalid local data", {
    issues: [{ path: [field] }],
  });
}

function placeholders(values: readonly unknown[]): string {
  return values.map(() => "?").join(", ");
}

function sortString(left: string, right: string, descending = false): number {
  const comparison = left.localeCompare(right);
  return descending ? -comparison : comparison;
}

function sortTaskRows(tasks: Task[], sort: ListTasksParams["sort"] = "default"): Task[] {
  const compareDueDate = (left: string | null, right: string | null, descending = false) => {
    if (left === null) return right === null ? 0 : 1;
    if (right === null) return -1;
    return sortString(left, right, descending);
  };

  return [...tasks].sort((left, right) => {
    switch (sort) {
      case "dueDate": return compareDueDate(left.dueDate, right.dueDate) || sortString(right.id, left.id);
      case "-dueDate": return compareDueDate(left.dueDate, right.dueDate, true) || sortString(right.id, left.id);
      case "createdAt": return sortString(left.createdAt, right.createdAt) || sortString(right.id, left.id);
      case "-createdAt": return sortString(left.createdAt, right.createdAt, true) || sortString(right.id, left.id);
      case "updatedAt": return sortString(left.updatedAt, right.updatedAt) || sortString(right.id, left.id);
      case "-updatedAt": return sortString(left.updatedAt, right.updatedAt, true) || sortString(right.id, left.id);
      case "title": return sortString(left.title, right.title) || sortString(right.id, left.id);
      case "-title": return sortString(left.title, right.title, true) || sortString(right.id, left.id);
      default: {
        const priorityRank: Record<TaskPriority, number> = { LOW: 0, MEDIUM: 1, HIGH: 2, URGENT: 3 };
        return (
          priorityRank[right.priority] - priorityRank[left.priority] ||
          compareDueDate(left.dueDate, right.dueDate) ||
          sortString(right.createdAt, left.createdAt) ||
          sortString(right.id, left.id)
        );
      }
    }
  });
}

function equalIdSets(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  const rightSet = new Set(right);
  return left.every((id) => rightSet.has(id));
}

function sqlTaskProjection(prefix = ""): string {
  return `${prefix}id, ${prefix}title, ${prefix}description, ${prefix}status, ${prefix}priority,
    ${prefix}completed_at AS completedAt, ${prefix}due_date AS dueDate,
    ${prefix}created_at AS createdAt, ${prefix}updated_at AS updatedAt,
    ${prefix}deleted_at AS deletedAt`;
}

async function hydrateTasks(executor: SQLiteExecutor, rows: TaskRow[]): Promise<Task[]> {
  if (rows.length === 0) return [];
  const ids = rows.map(({ id }) => id);
  const links = await executor.getAllAsync<TaskCategoryRow>(
    `SELECT task_id AS taskId, category_id AS categoryId, created_at AS createdAt
     FROM task_categories WHERE task_id IN (${placeholders(ids)})`,
    ...ids,
  );
  const categoryIds = Array.from(new Set(links.map(({ categoryId }) => categoryId)));
  const categories = categoryIds.length === 0
    ? []
    : await executor.getAllAsync<CategorySummaryRow>(
        `SELECT id, name, color FROM categories WHERE id IN (${placeholders(categoryIds)})`,
        ...categoryIds,
      );
  const categoryMap = new Map(categories.map((category) => [category.id, category]));
  const assignments = new Map<string, string[]>();
  for (const link of links) {
    const idsForTask = assignments.get(link.taskId) ?? [];
    idsForTask.push(link.categoryId);
    assignments.set(link.taskId, idsForTask);
  }

  return rows.map((row) => {
    const taskCategories = (assignments.get(row.id) ?? [])
      .map((id) => categoryMap.get(id))
      .filter((category): category is CategorySummaryRow => category !== undefined)
      .sort((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id));
    return {
      ...row,
      categoryIds: taskCategories.map(({ id }) => id),
      categories: taskCategories,
    };
  });
}

async function getTaskFrom(
  executor: SQLiteExecutor,
  id: string,
  includeTrashed = false,
): Promise<Task | null> {
  const row = await executor.getFirstAsync<TaskRow>(
    `SELECT ${sqlTaskProjection()} FROM tasks WHERE id = ?${includeTrashed ? "" : " AND deleted_at IS NULL"}`,
    id,
  );
  if (!row) return null;
  const [task] = await hydrateTasks(executor, [row]);
  return task ?? null;
}

async function getCategoryFrom(executor: SQLiteExecutor, id: string): Promise<CategoryRow | null> {
  return executor.getFirstAsync<CategoryRow>(
    `SELECT c.id, c.name, c.color, c.created_at AS createdAt, c.updated_at AS updatedAt,
       COUNT(tc.task_id) AS taskCount
     FROM categories c LEFT JOIN task_categories tc ON tc.category_id = c.id
     WHERE c.id = ? GROUP BY c.id`,
    id,
  );
}

async function readAppPreferences(executor: SQLiteExecutor): Promise<AppPreferenceRow> {
  const row = await executor.getFirstAsync<AppPreferenceRow>(
    `SELECT timezone, locale, theme_mode AS themeMode, has_user_changes AS hasUserChanges
     FROM app_preferences WHERE singleton_id = 1`,
  );
  if (row) return row;
  return { timezone: DEFAULT_TIMEZONE, locale: null, themeMode: null, hasUserChanges: 0 };
}

function sortNotification(row: NotificationInboxRow): NotificationInboxItem {
  return {
    id: row.id,
    type: row.type,
    taskId: row.taskId,
    taskTitle: row.taskTitle,
    dueDate: row.dueDate,
    createdAt: row.createdAt,
    readAt: row.readAt,
  };
}

async function hasLocalDataFrom(executor: SQLiteExecutor): Promise<boolean> {
  const counts = await executor.getFirstAsync<{
    categories: number;
    tasks: number;
    links: number;
    notifications: number;
    notificationPreferences: number;
  }>(`
    SELECT
      (SELECT COUNT(*) FROM categories) AS categories,
      (SELECT COUNT(*) FROM tasks) AS tasks,
      (SELECT COUNT(*) FROM task_categories) AS links,
      (SELECT COUNT(*) FROM notification_inbox_items) AS notifications,
      (SELECT COUNT(*) FROM notification_preferences) AS notificationPreferences
  `);
  if (
    counts &&
    (counts.categories > 0 || counts.tasks > 0 || counts.links > 0 ||
      counts.notifications > 0 || counts.notificationPreferences > 0)
  ) return true;
  const prefs = await executor.getFirstAsync<{ hasUserChanges: number }>(
    "SELECT has_user_changes AS hasUserChanges FROM app_preferences WHERE singleton_id = 1",
  );
  return prefs?.hasUserChanges === 1;
}

function canonicalCategoryName(name: string): string {
  return canonicalizeText(name);
}

export function createSqlitePersonalStore(connection: SQLiteConnection): PersonalStore {
  let writeTail: Promise<void> = Promise.resolve();

  function write<T>(operation: (transaction: SQLiteExecutor) => Promise<T>): Promise<T> {
    const result = writeTail.then(async () => {
      let value!: T;
      await connection.transaction(async (transaction) => {
        value = await operation(transaction);
      });
      return value;
    });
    writeTail = result.then(() => undefined, () => undefined);
    return result;
  }

  async function listTasks(params: ListTasksParams): Promise<TaskListResponse> {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));
    const rows = await connection.getAllAsync<TaskRow>(
      `SELECT ${sqlTaskProjection()} FROM tasks WHERE deleted_at IS NULL`,
    );
    let tasks = await hydrateTasks(connection, rows);
    const prefs = (params.today || params.overdue)
      ? await readAppPreferences(connection)
      : null;
    const today = prefs ? todayGregorianDateOnly(new Date(), prefs.timezone) : null;
    const rawQuery = params.q?.trim() ?? "";
    const query = rawQuery ? canonicalizeText(rawQuery) : "";
    let forceEmpty = (params.today === true && params.overdue === true) || (rawQuery.length > 0 && query.length === 0);

    if (params.status) {
      if ((params.today || params.overdue) && params.status === "DONE") forceEmpty = true;
      else tasks = tasks.filter((task) => task.status === params.status);
    } else if (params.today || params.overdue) {
      tasks = tasks.filter((task) => task.status === "TODO" || task.status === "IN_PROGRESS");
    }
    if (params.priority) tasks = tasks.filter((task) => task.priority === params.priority);
    if (params.categoryId) tasks = tasks.filter((task) => task.categoryIds.includes(params.categoryId!));
    if (params.dueDate) tasks = tasks.filter((task) => task.dueDate === params.dueDate);
    if (params.dueFrom) tasks = tasks.filter((task) => task.dueDate !== null && task.dueDate >= params.dueFrom!);
    if (params.dueTo) tasks = tasks.filter((task) => task.dueDate !== null && task.dueDate <= params.dueTo!);
    if (params.today && today) {
      if (params.dueDate && params.dueDate !== today) forceEmpty = true;
      tasks = tasks.filter((task) => task.dueDate === today);
    }
    if (params.overdue && today) {
      if (params.dueDate && params.dueDate >= today) forceEmpty = true;
      tasks = tasks.filter((task) => task.dueDate !== null && task.dueDate < today);
    }
    if (query) {
      tasks = tasks.filter((task) => canonicalizeText(`${task.title} ${task.description ?? ""}`).includes(query));
    }
    if (forceEmpty) tasks = [];
    const sorted = sortTaskRows(tasks, params.sort ?? "default");
    const offset = (page - 1) * pageSize;
    return { items: sorted.slice(offset, offset + pageSize), page, pageSize, total: sorted.length };
  }

  async function listCategoryTasks(categoryId: string, page = 1, pageSize = 50): Promise<TaskListResponse> {
    if (!(await getCategoryFrom(connection, categoryId))) throw missingCategory();
    const rows = await connection.getAllAsync<TaskRow>(
      `SELECT ${sqlTaskProjection("t.")} FROM tasks t
       INNER JOIN task_categories tc ON tc.task_id = t.id
       WHERE tc.category_id = ? ORDER BY t.created_at DESC, t.id DESC`,
      categoryId,
    );
    const tasks = await hydrateTasks(connection, rows);
    const currentPage = Math.max(1, page);
    const currentPageSize = Math.min(100, Math.max(1, pageSize));
    const offset = (currentPage - 1) * currentPageSize;
    return {
      items: tasks.slice(offset, offset + currentPageSize),
      page: currentPage,
      pageSize: currentPageSize,
      total: tasks.length,
    };
  }

  async function getTask(id: string): Promise<Task> {
    const task = await getTaskFrom(connection, id);
    if (!task) throw missingTask();
    return task;
  }

  async function createTask(input: CreateTaskInput): Promise<Task> {
    const titleError = validateTaskTitle(input.title);
    const descriptionError = validateTaskDescription(input.description ?? "");
    const dueDateError = validateTaskDueDate(input.dueDate ?? "");
    if (titleError) throw validationError("title");
    if (descriptionError) throw validationError("description");
    if (dueDateError) throw validationError("dueDate");
    const taskId = createUuid();
    const timestamp = nowIso();
    const categoryIds = Array.from(new Set(input.categoryIds ?? []));

    return write(async (transaction) => {
      if (categoryIds.length > 0) {
        const found = await transaction.getAllAsync<{ id: string }>(
          `SELECT id FROM categories WHERE id IN (${placeholders(categoryIds)})`,
          ...categoryIds,
        );
        if (found.length !== categoryIds.length) throw missingCategory();
      }
      const status = input.status ?? "TODO";
      await transaction.runAsync(
        `INSERT INTO tasks (id, title, description, status, priority, completed_at, due_date, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
        taskId,
        input.title.trim(),
        input.description?.trim() || null,
        status,
        input.priority ?? "MEDIUM",
        status === "DONE" ? timestamp : null,
        input.dueDate?.trim() || null,
        timestamp,
        timestamp,
      );
      for (const categoryId of categoryIds) {
        await transaction.runAsync(
          "INSERT INTO task_categories (task_id, category_id, created_at) VALUES (?, ?, ?)",
          taskId,
          categoryId,
          timestamp,
        );
      }
      const created = await getTaskFrom(transaction, taskId);
      if (!created) throw missingTask();
      return created;
    });
  }

  async function updateTask(id: string, input: UpdateTaskInput): Promise<Task> {
    if (input.title !== undefined && validateTaskTitle(input.title)) throw validationError("title");
    if (input.description !== undefined && validateTaskDescription(input.description ?? "")) throw validationError("description");
    if (input.dueDate !== undefined && validateTaskDueDate(input.dueDate ?? "")) throw validationError("dueDate");

    return write(async (transaction) => {
      const current = await getTaskFrom(transaction, id);
      if (!current) throw missingTask();
      const categoryIds = input.categoryIds === undefined
        ? current.categoryIds
        : Array.from(new Set(input.categoryIds));
      if (input.categoryIds !== undefined && categoryIds.length > 0) {
        const found = await transaction.getAllAsync<{ id: string }>(
          `SELECT id FROM categories WHERE id IN (${placeholders(categoryIds)})`,
          ...categoryIds,
        );
        if (found.length !== categoryIds.length) throw missingCategory();
      }
      const categoryChanged = input.categoryIds !== undefined && !equalIdSets(categoryIds, current.categoryIds);
      const nextStatus = input.status ?? current.status;
      const taskChanged =
        (input.title !== undefined && input.title.trim() !== current.title) ||
        (input.description !== undefined && (input.description?.trim() || null) !== current.description) ||
        (input.status !== undefined && input.status !== current.status) ||
        (input.priority !== undefined && input.priority !== current.priority) ||
        (input.dueDate !== undefined && (input.dueDate?.trim() || null) !== current.dueDate);
      if (!taskChanged && !categoryChanged) return current;

      const completedAt = input.status !== undefined && input.status !== current.status
        ? (nextStatus === "DONE" ? nowIso() : null)
        : current.completedAt;
      await transaction.runAsync(
        `UPDATE tasks SET title = ?, description = ?, status = ?, priority = ?, completed_at = ?,
          due_date = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL`,
        input.title === undefined ? current.title : input.title.trim(),
        input.description === undefined ? current.description : (input.description?.trim() || null),
        nextStatus,
        input.priority ?? current.priority,
        completedAt,
        input.dueDate === undefined ? current.dueDate : (input.dueDate?.trim() || null),
        nowIso(),
        id,
      );
      if (categoryChanged) {
        await transaction.runAsync("DELETE FROM task_categories WHERE task_id = ?", id);
        for (const categoryId of categoryIds) {
          await transaction.runAsync(
            "INSERT INTO task_categories (task_id, category_id, created_at) VALUES (?, ?, ?)",
            id,
            categoryId,
            nowIso(),
          );
        }
      }
      const updated = await getTaskFrom(transaction, id);
      if (!updated) throw missingTask();
      return updated;
    });
  }

  async function moveTaskToTrash(id: string): Promise<void> {
    await write(async (transaction) => {
      const current = await transaction.getFirstAsync<{ id: string; deletedAt: string | null }>(
        "SELECT id, deleted_at AS deletedAt FROM tasks WHERE id = ?",
        id,
      );
      if (!current) throw missingTask();
      if (current.deletedAt !== null) return;
      const now = nowIso();
      await transaction.runAsync(
        "UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE id = ?",
        now,
        now,
        id,
      );
    });
  }

  async function listTrash(page: number, pageSize: number): Promise<TaskListResponse> {
    const currentPage = Math.max(1, page);
    const currentPageSize = Math.min(100, Math.max(1, pageSize));
    const rows = await connection.getAllAsync<TaskRow>(
      `SELECT ${sqlTaskProjection()} FROM tasks WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC, id DESC`,
    );
    const tasks = await hydrateTasks(connection, rows);
    const offset = (currentPage - 1) * currentPageSize;
    return {
      items: tasks.slice(offset, offset + currentPageSize),
      page: currentPage,
      pageSize: currentPageSize,
      total: tasks.length,
    };
  }

  async function restoreTask(id: string): Promise<Task> {
    return write(async (transaction) => {
      const current = await transaction.getFirstAsync<{ id: string }>("SELECT id FROM tasks WHERE id = ?", id);
      if (!current) throw missingTask();
      await transaction.runAsync(
        "UPDATE tasks SET deleted_at = NULL, updated_at = ? WHERE id = ? AND deleted_at IS NOT NULL",
        nowIso(),
        id,
      );
      const task = await getTaskFrom(transaction, id);
      if (!task) throw missingTask();
      return task;
    });
  }

  async function permanentlyDeleteTask(id: string): Promise<void> {
    await write(async (transaction) => {
      const result = await transaction.runAsync("DELETE FROM tasks WHERE id = ?", id);
      if (result.changes === 0) throw missingTask();
    });
  }

  async function emptyTrash(): Promise<void> {
    await write(async (transaction) => {
      await transaction.runAsync("DELETE FROM tasks WHERE deleted_at IS NOT NULL");
    });
  }

  async function listCategories(params: ListCategoriesParams): Promise<CategoryListResponse> {
    const rows = await connection.getAllAsync<CategoryRow>(
      `SELECT c.id, c.name, c.color, c.created_at AS createdAt, c.updated_at AS updatedAt,
         COUNT(tc.task_id) AS taskCount
       FROM categories c LEFT JOIN task_categories tc ON tc.category_id = c.id
       GROUP BY c.id ORDER BY c.name COLLATE NOCASE ASC, c.id ASC`,
    );
    const query = params.q?.trim() ? canonicalizeText(params.q) : "";
    const filtered = query
      ? rows.filter(({ name }) => canonicalizeText(name).includes(query))
      : rows;
    const limit = Math.min(100, Math.max(1, params.limit ?? 50));
    const cursorIndex = params.cursor
      ? filtered.findIndex(({ id }) => id === params.cursor)
      : -1;
    if (params.cursor && cursorIndex < 0) throw new PersonalStoreError(400, "VALIDATION_ERROR", "Invalid category cursor");
    const start = cursorIndex + 1;
    const page = filtered.slice(start, start + limit);
    const nextCursor = start + page.length < filtered.length ? page.at(-1)?.id ?? null : null;
    return { items: page as Category[], nextCursor };
  }

  async function getCategory(id: string): Promise<Category> {
    const category = await getCategoryFrom(connection, id);
    if (!category) throw missingCategory();
    return category as Category;
  }

  async function createCategory(input: CreateCategoryInput): Promise<Category> {
    const name = input.name.trim();
    if (validateCategoryName(name)) throw validationError("name");
    if (validateCategoryColor(input.color ?? null)) throw validationError("color");
    const nameKey = canonicalCategoryName(name);

    return write(async (transaction) => {
      const existingCount = await transaction.getFirstAsync<{ count: number }>("SELECT COUNT(*) AS count FROM categories");
      if ((existingCount?.count ?? 0) >= CATEGORY_LIMIT) {
        throw new PersonalStoreError(409, "CATEGORY_LIMIT_REACHED", "Category limit reached");
      }
      const duplicate = await transaction.getFirstAsync<{ id: string }>("SELECT id FROM categories WHERE name_key = ?", nameKey);
      if (duplicate) throw new PersonalStoreError(409, "CATEGORY_NAME_TAKEN", "A category with this name already exists.");
      const timestamp = nowIso();
      const id = createUuid();
      await transaction.runAsync(
        `INSERT INTO categories (id, name, name_key, color, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        id,
        name,
        nameKey,
        input.color ?? null,
        timestamp,
        timestamp,
      );
      const category = await getCategoryFrom(transaction, id);
      if (!category) throw missingCategory();
      return category as Category;
    });
  }

  async function updateCategory(id: string, input: UpdateCategoryInput): Promise<Category> {
    if (input.name !== undefined && validateCategoryName(input.name)) throw validationError("name");
    if (input.color !== undefined && validateCategoryColor(input.color)) throw validationError("color");
    return write(async (transaction) => {
      const current = await getCategoryFrom(transaction, id);
      if (!current) throw missingCategory();
      const name = input.name === undefined ? current.name : input.name.trim();
      const color = input.color === undefined ? current.color : input.color;
      if (name === current.name && color === current.color) return current as Category;
      const nameKey = canonicalCategoryName(name);
      const duplicate = await transaction.getFirstAsync<{ id: string }>(
        "SELECT id FROM categories WHERE name_key = ? AND id <> ?",
        nameKey,
        id,
      );
      if (duplicate) throw new PersonalStoreError(409, "CATEGORY_NAME_TAKEN", "A category with this name already exists.");
      await transaction.runAsync(
        "UPDATE categories SET name = ?, name_key = ?, color = ?, updated_at = ? WHERE id = ?",
        name,
        nameKey,
        color,
        nowIso(),
        id,
      );
      const updated = await getCategoryFrom(transaction, id);
      if (!updated) throw missingCategory();
      return updated as Category;
    });
  }

  async function deleteCategory(id: string): Promise<void> {
    await write(async (transaction) => {
      if (!(await getCategoryFrom(transaction, id))) throw missingCategory();
      const tasks = await transaction.getAllAsync<{ taskId: string }>(
        "SELECT task_id AS taskId FROM task_categories WHERE category_id = ?",
        id,
      );
      for (const { taskId } of tasks) {
        await transaction.runAsync("DELETE FROM tasks WHERE id = ?", taskId);
      }
      await transaction.runAsync("DELETE FROM categories WHERE id = ?", id);
    });
  }

  async function getDashboardSummary(): Promise<DashboardSummary> {
    const rows = await connection.getAllAsync<TaskRow>(
      `SELECT ${sqlTaskProjection()} FROM tasks WHERE deleted_at IS NULL`,
    );
    const tasks = await hydrateTasks(connection, rows);
    const preferences = await readAppPreferences(connection);
    const today = todayGregorianDateOnly(new Date(), preferences.timezone);
    const pendingTasks = tasks.filter((task) => task.status === "TODO" || task.status === "IN_PROGRESS");
    const todayTasks = pendingTasks
      .filter((task) => task.dueDate === today)
      .sort((left, right) => {
        const priorityRank: Record<TaskPriority, number> = { LOW: 0, MEDIUM: 1, HIGH: 2, URGENT: 3 };
        return priorityRank[right.priority] - priorityRank[left.priority] ||
          sortString(left.createdAt, right.createdAt) || sortString(right.id, left.id);
      })
      .slice(0, 20);
    return {
      total: tasks.length,
      completed: tasks.filter((task) => task.status === "DONE").length,
      pending: pendingTasks.length,
      today: pendingTasks.filter((task) => task.dueDate === today).length,
      overdue: pendingTasks.filter((task) => task.dueDate !== null && task.dueDate < today).length,
      todayTasks,
    };
  }

  async function getAppPreferences(): Promise<AppPreferences> {
    const { hasUserChanges: _hasUserChanges, ...preferences } = await readAppPreferences(connection);
    return preferences;
  }

  async function updateAppPreferences(patch: Partial<AppPreferences>): Promise<AppPreferences> {
    return write(async (transaction) => {
      const current = await readAppPreferences(transaction);
      const next = { ...current, ...patch };
      if (patch.timezone !== undefined) {
        try {
          new Intl.DateTimeFormat("en", { timeZone: patch.timezone }).format(new Date(0));
        } catch {
          throw validationError("timezone");
        }
      }
      await transaction.runAsync(
        `UPDATE app_preferences SET timezone = ?, locale = ?, theme_mode = ?,
          updated_at = ?, has_user_changes = 1 WHERE singleton_id = 1`,
        next.timezone,
        next.locale,
        next.themeMode,
        nowIso(),
      );
      return {
        timezone: next.timezone,
        locale: next.locale,
        themeMode: next.themeMode,
      };
    });
  }

  async function readNotificationPreferenceRow(executor: SQLiteExecutor): Promise<NotificationPreferenceRow | null> {
    return executor.getFirstAsync<NotificationPreferenceRow>(
      `SELECT task_reminders_enabled AS taskRemindersEnabled, reminder_time AS reminderTime,
         created_at AS createdAt, updated_at AS updatedAt
       FROM notification_preferences WHERE singleton_id = 1`,
    );
  }

  async function getNotificationPreferences(): Promise<NotificationPreferences> {
    const row = await readNotificationPreferenceRow(connection);
    return row
      ? { taskRemindersEnabled: row.taskRemindersEnabled === 1, reminderTime: row.reminderTime }
      : { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }

  async function updateNotificationPreferences(patch: Partial<NotificationPreferences>): Promise<NotificationPreferences> {
    return write(async (transaction) => {
      const currentRow = await readNotificationPreferenceRow(transaction);
      const current = currentRow
        ? { taskRemindersEnabled: currentRow.taskRemindersEnabled === 1, reminderTime: currentRow.reminderTime }
        : { ...DEFAULT_NOTIFICATION_PREFERENCES };
      const next = { ...current, ...patch };
      if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(next.reminderTime)) throw validationError("reminderTime");
      const now = nowIso();
      await transaction.runAsync(
        `INSERT INTO notification_preferences (singleton_id, task_reminders_enabled, reminder_time, created_at, updated_at)
         VALUES (1, ?, ?, ?, ?)
         ON CONFLICT(singleton_id) DO UPDATE SET task_reminders_enabled = excluded.task_reminders_enabled,
           reminder_time = excluded.reminder_time, updated_at = excluded.updated_at`,
        next.taskRemindersEnabled ? 1 : 0,
        next.reminderTime,
        currentRow?.createdAt ?? now,
        now,
      );
      return next;
    });
  }

  async function listNotificationInbox(options: { unreadOnly?: boolean; limit?: number } = {}): Promise<NotificationInboxResponse> {
    const limit = Math.min(100, Math.max(1, options.limit ?? 20));
    const unreadCountRow = await connection.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) AS count FROM notification_inbox_items WHERE read_at IS NULL",
    );
    const rows = await connection.getAllAsync<NotificationInboxRow>(
      `SELECT id, type, task_id AS taskId, task_title AS taskTitle, due_date AS dueDate,
         created_at AS createdAt, read_at AS readAt
       FROM notification_inbox_items ${options.unreadOnly ? "WHERE read_at IS NULL" : ""}
       ORDER BY created_at DESC, id DESC LIMIT ?`,
      limit,
    );
    return { items: rows.map(sortNotification), unreadCount: unreadCountRow?.count ?? 0 };
  }

  async function recordTaskReminder(input: { taskId: string; dueDate: string }): Promise<NotificationInboxItem | null> {
    if (!isValidGregorianDateOnly(input.dueDate)) return null;
    return write(async (transaction) => {
      const task = await transaction.getFirstAsync<{ title: string; dueDate: string | null }>(
        `SELECT title, due_date AS dueDate FROM tasks
         WHERE id = ? AND deleted_at IS NULL AND status IN ('TODO', 'IN_PROGRESS')`,
        input.taskId,
      );
      if (!task || task.dueDate !== input.dueDate) return null;
      const existing = await transaction.getFirstAsync<NotificationInboxRow>(
        `SELECT id, type, task_id AS taskId, task_title AS taskTitle, due_date AS dueDate,
           created_at AS createdAt, read_at AS readAt
         FROM notification_inbox_items WHERE task_id = ? AND due_date = ?`,
        input.taskId,
        input.dueDate,
      );
      if (existing) return sortNotification(existing);
      const item = {
        id: createUuid(),
        type: "TASK_REMINDER" as const,
        taskId: input.taskId,
        taskTitle: task.title,
        dueDate: input.dueDate,
        createdAt: nowIso(),
        readAt: null,
      };
      await transaction.runAsync(
        `INSERT INTO notification_inbox_items (id, type, task_id, task_title, due_date, created_at, read_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL)`,
        item.id,
        item.type,
        item.taskId,
        item.taskTitle,
        item.dueDate,
        item.createdAt,
      );
      return item;
    });
  }

  async function markNotificationRead(id: string): Promise<NotificationInboxItem> {
    return write(async (transaction) => {
      await transaction.runAsync(
        "UPDATE notification_inbox_items SET read_at = COALESCE(read_at, ?) WHERE id = ?",
        nowIso(),
        id,
      );
      const row = await transaction.getFirstAsync<NotificationInboxRow>(
        `SELECT id, type, task_id AS taskId, task_title AS taskTitle, due_date AS dueDate,
           created_at AS createdAt, read_at AS readAt
         FROM notification_inbox_items WHERE id = ?`,
        id,
      );
      if (!row) throw new PersonalStoreError(404, "NOT_FOUND", "Notification not found");
      return sortNotification(row);
    });
  }

  async function exportPersonalData(exportType: PersonalDataExportType = "backup"): Promise<PersonalDataDocument> {
    const [preferences, categories, tasks, links, inbox, notificationPreferences] = await Promise.all([
      readAppPreferences(connection),
      connection.getAllAsync<CategoryExportRecord>(
        "SELECT id, name, color, created_at AS createdAt, updated_at AS updatedAt FROM categories ORDER BY id",
      ),
      connection.getAllAsync<TaskExportRecord>(
        `SELECT id, title, description, status, priority, completed_at AS completedAt, due_date AS dueDate,
           created_at AS createdAt, updated_at AS updatedAt, deleted_at AS deletedAt
         FROM tasks ORDER BY id`,
      ),
      connection.getAllAsync<TaskCategoryLinkExportRecord>(
        "SELECT task_id AS taskId, category_id AS categoryId, created_at AS createdAt FROM task_categories ORDER BY task_id, category_id",
      ),
      connection.getAllAsync<NotificationInboxExportRecord>(
        `SELECT id, type, task_id AS taskId, task_title AS taskTitle, due_date AS dueDate,
           created_at AS createdAt, read_at AS readAt FROM notification_inbox_items ORDER BY id`,
      ),
      readNotificationPreferenceRow(connection),
    ]);
    return buildPersonalDataDocument({
      user: { timezone: preferences.timezone },
      locale: preferences.locale,
      themeMode: preferences.themeMode,
      categories,
      tasks,
      taskCategoryLinks: links,
      notificationInboxItems: inbox,
      notificationPreferences: notificationPreferences
        ? {
            taskRemindersEnabled: notificationPreferences.taskRemindersEnabled === 1,
            reminderTime: notificationPreferences.reminderTime,
            createdAt: notificationPreferences.createdAt,
            updatedAt: notificationPreferences.updatedAt,
          }
        : null,
    }, exportType);
  }

  async function importPersonalData(document: PersonalDataDocument, options: { replaceExisting: boolean }): Promise<void> {
    const validated = parsePersonalDataJson(JSON.stringify(document));
    await write(async (transaction) => {
      if (!options.replaceExisting && await hasLocalDataFrom(transaction)) {
        throw new PersonalStoreError(409, "LOCAL_DATA_EXISTS", "Local data already exists; explicit replacement confirmation is required.");
      }
      if (options.replaceExisting) {
        await transaction.runAsync("DELETE FROM notification_inbox_items");
        await transaction.runAsync("DELETE FROM notification_preferences");
        await transaction.runAsync("DELETE FROM task_categories");
        await transaction.runAsync("DELETE FROM tasks");
        await transaction.runAsync("DELETE FROM categories");
      }

      for (const category of validated.categories) {
        await transaction.runAsync(
          `INSERT INTO categories (id, name, name_key, color, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          category.id,
          category.name,
          canonicalCategoryName(category.name),
          category.color,
          category.createdAt,
          category.updatedAt,
        );
      }
      for (const task of validated.tasks) {
        await transaction.runAsync(
          `INSERT INTO tasks (id, title, description, status, priority, completed_at, due_date, created_at, updated_at, deleted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          task.id,
          task.title,
          task.description,
          task.status,
          task.priority,
          task.completedAt,
          task.dueDate,
          task.createdAt,
          task.updatedAt,
          task.deletedAt,
        );
      }
      for (const link of validated.taskCategoryLinks) {
        await transaction.runAsync(
          "INSERT INTO task_categories (task_id, category_id, created_at) VALUES (?, ?, ?)",
          link.taskId,
          link.categoryId,
          link.createdAt,
        );
      }
      if (validated.preferences.notifications) {
        const preference = validated.preferences.notifications;
        await transaction.runAsync(
          `INSERT INTO notification_preferences (singleton_id, task_reminders_enabled, reminder_time, created_at, updated_at)
           VALUES (1, ?, ?, ?, ?)`,
          preference.taskRemindersEnabled ? 1 : 0,
          preference.reminderTime,
          preference.createdAt,
          preference.updatedAt,
        );
      }
      for (const item of validated.notificationInboxItems) {
        await transaction.runAsync(
          `INSERT INTO notification_inbox_items (id, type, task_id, task_title, due_date, created_at, read_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          item.id,
          item.type,
          item.taskId,
          item.taskTitle,
          item.dueDate,
          item.createdAt,
          item.readAt,
        );
      }
      await transaction.runAsync(
        `INSERT INTO app_preferences (singleton_id, timezone, locale, theme_mode, created_at, updated_at, has_user_changes)
         VALUES (1, ?, ?, ?, ?, ?, 1)
         ON CONFLICT(singleton_id) DO UPDATE SET timezone = excluded.timezone, locale = excluded.locale,
           theme_mode = excluded.theme_mode, updated_at = excluded.updated_at, has_user_changes = 1`,
        validated.preferences.timezone,
        validated.preferences.locale,
        validated.preferences.themeMode,
        validated.exportedAt,
        validated.exportedAt,
      );
    });
  }

  async function getIntegrityReport(): Promise<{ counts: Record<string, number>; foreignKeyViolations: number }> {
    const rows = await connection.getAllAsync<{ name: string; count: number }>(`
      SELECT 'categories' AS name, COUNT(*) AS count FROM categories
      UNION ALL SELECT 'tasks', COUNT(*) FROM tasks
      UNION ALL SELECT 'task_categories', COUNT(*) FROM task_categories
      UNION ALL SELECT 'notification_preferences', COUNT(*) FROM notification_preferences
      UNION ALL SELECT 'notification_inbox_items', COUNT(*) FROM notification_inbox_items
    `);
    const violations = await connection.getAllAsync<Record<string, unknown>>("PRAGMA foreign_key_check");
    return { counts: Object.fromEntries(rows.map(({ name, count }) => [name, count])), foreignKeyViolations: violations.length };
  }

  return {
    listTasks,
    listCategoryTasks,
    getTask,
    createTask,
    updateTask,
    moveTaskToTrash,
    async listTrash(page, pageSize) { return listTrash(page, pageSize); },
    restoreTask,
    permanentlyDeleteTask,
    emptyTrash,
    listCategories,
    getCategory,
    createCategory,
    updateCategory,
    deleteCategory,
    getDashboardSummary,
    getAppPreferences,
    updateAppPreferences,
    getNotificationPreferences,
    updateNotificationPreferences,
    listNotificationInbox,
    recordTaskReminder,
    markNotificationRead,
    hasLocalData() { return hasLocalDataFrom(connection); },
    exportPersonalData,
    importPersonalData,
    getIntegrityReport,
  };
}
