import { PersonalStoreError } from "../../src/lib/personal-store-error";
import {
  createSqlitePersonalStore,
} from "../../src/features/local-data/sqlite-personal-store";
import {
  initializePersonalDatabase,
} from "../../src/features/local-data/sqlite-database";
import type { SQLiteConnection } from "../../src/features/local-data/sqlite-database";
import type { PersonalStore } from "../../src/features/local-data/personal-store";
import { createInMemorySQLite } from "./in-memory-sqlite";
import {
  categoryId,
  completedTaskId,
  notificationId,
  pendingTaskId,
  personalDataFixture,
  secondCategoryId,
  trashedTaskId,
} from "./fixtures";

let connection: SQLiteConnection;
let closeDatabase: () => void;
let store: PersonalStore;

beforeEach(async () => {
  const database = createInMemorySQLite();
  connection = database.connection;
  closeDatabase = database.close;
  await initializePersonalDatabase(connection);
  store = createSqlitePersonalStore(connection);
});

afterEach(() => {
  closeDatabase();
});

describe("SQLite PersonalStore and transactional data restore", () => {
  it("imports and re-exports the versioned backup with IDs, relationships, state, dates, preferences, and counts intact", async () => {
    await store.importPersonalData(personalDataFixture, { replaceExisting: false });

    const pending = await store.getTask(pendingTaskId);
    const completed = await store.getTask(completedTaskId);
    expect(pending).toMatchObject({
      id: pendingTaskId,
      status: "TODO",
      priority: "HIGH",
      dueDate: "2027-01-10",
      categoryIds: [categoryId],
    });
    expect(completed).toMatchObject({
      id: completedTaskId,
      status: "DONE",
      completedAt: "2026-12-06T11:12:13.456789Z",
      categoryIds: [secondCategoryId],
    });

    const trash = await store.listTrash(1, 20);
    expect(trash.total).toBe(1);
    expect(trash.items[0]).toMatchObject({ id: trashedTaskId, deletedAt: "2026-11-23T09:00:00.000000Z" });
    expect(await store.getCategory(categoryId)).toMatchObject({ name: "Personal", color: "#2563EB" });
    expect(await store.getAppPreferences()).toMatchObject({
      timezone: "Europe/Amsterdam",
      locale: "en",
      themeMode: "dark",
    });
    expect(await store.getNotificationPreferences()).toEqual({ taskRemindersEnabled: true, reminderTime: "08:30" });
    expect((await store.listNotificationInbox()).items[0]).toMatchObject({
      id: notificationId,
      taskId: personalDataFixture.notificationInboxItems[0]?.taskId,
      readAt: "2026-11-30T08:00:00.000000Z",
    });

    const exported = await store.exportPersonalData("backup");
    expect(exported).toMatchObject({
      exportType: "backup",
      format: "taskflow-personal-data",
      formatVersion: 1,
      preferences: personalDataFixture.preferences,
      categories: personalDataFixture.categories,
      tasks: personalDataFixture.tasks,
      taskCategoryLinks: personalDataFixture.taskCategoryLinks,
      notificationInboxItems: personalDataFixture.notificationInboxItems,
    });
    expect(exported.metadata.recordCounts).toEqual(personalDataFixture.metadata.recordCounts);
    expect(await store.hasLocalData()).toBe(true);

    const integrity = await store.getIntegrityReport();
    expect(integrity).toEqual({
      counts: {
        categories: 2,
        tasks: 3,
        task_categories: 3,
        notification_preferences: 1,
        notification_inbox_items: 1,
      },
      foreignKeyViolations: 0,
    });
  });

  it("supports core local task/category CRUD, completion, Trash, restore, and integrity operations", async () => {
    const category = await store.createCategory({ name: "Shopping", color: "#123456" });
    const created = await store.createTask({
      title: "Buy apples",
      description: "Green ones",
      status: "TODO",
      priority: "MEDIUM",
      dueDate: "2027-01-15",
      categoryIds: [category.id],
    });
    expect(created.categoryIds).toEqual([category.id]);

    const done = await store.updateTask(created.id, { status: "DONE" });
    expect(done.completedAt).toEqual(expect.any(String));
    expect(done.status).toBe("DONE");

    await store.moveTaskToTrash(created.id);
    expect(await store.listTasks({ page: 1, pageSize: 20 })).toMatchObject({ total: 0 });
    expect((await store.listTrash(1, 20)).items[0]?.id).toBe(created.id);
    expect((await store.restoreTask(created.id)).deletedAt).toBeNull();

    await store.deleteCategory(category.id);
    expect(await store.getIntegrityReport()).toMatchObject({
      counts: { categories: 0, tasks: 0, task_categories: 0 },
      foreignKeyViolations: 0,
    });
  });

  it("persists language, appearance, timezone, and reminder choices in SQLite across store instances", async () => {
    await store.updateAppPreferences({
      timezone: "Europe/Amsterdam",
      locale: "en",
      themeMode: "dark",
    });
    await store.updateNotificationPreferences({
      taskRemindersEnabled: false,
      reminderTime: "18:45",
    });

    const reopenedStore = createSqlitePersonalStore(connection);
    expect(await reopenedStore.getAppPreferences()).toEqual({
      timezone: "Europe/Amsterdam",
      locale: "en",
      themeMode: "dark",
    });
    expect(await reopenedStore.getNotificationPreferences()).toEqual({
      taskRemindersEnabled: false,
      reminderTime: "18:45",
    });
    const backup = await reopenedStore.exportPersonalData("backup");
    expect(backup.preferences).toMatchObject({
      timezone: "Europe/Amsterdam",
      locale: "en",
      themeMode: "dark",
      notifications: { taskRemindersEnabled: false, reminderTime: "18:45" },
    });
    expect(await reopenedStore.hasLocalData()).toBe(true);
  });

  it("rejects implicit replacement and preserves existing data unless the caller confirms", async () => {
    const existing = await store.createCategory({ name: "Keep me" });
    await expect(
      store.importPersonalData(personalDataFixture, { replaceExisting: false }),
    ).rejects.toMatchObject({ code: "LOCAL_DATA_EXISTS" });
    expect(await store.getCategory(existing.id)).toMatchObject({ id: existing.id, name: "Keep me" });
    expect(await store.getCategory(categoryId).catch(() => null)).toBeNull();

    await store.importPersonalData(personalDataFixture, { replaceExisting: true });
    expect(await store.getCategory(existing.id).catch(() => null)).toBeNull();
    expect(await store.getTask(pendingTaskId)).toMatchObject({ id: pendingTaskId });
  });

  it("fully rolls back a failed replacement and can retry the same import successfully", async () => {
    const existingCategory = await store.createCategory({ name: "Existing local data" });
    const existingTask = await store.createTask({ title: "Existing task", categoryIds: [existingCategory.id] });
    const existingPreferences = await store.getAppPreferences();

    await connection.execAsync(`
      CREATE TRIGGER fail_personal_data_import
      BEFORE INSERT ON notification_inbox_items
      BEGIN
        SELECT RAISE(ABORT, 'injected import failure');
      END;
    `);

    await expect(
      store.importPersonalData(personalDataFixture, { replaceExisting: true }),
    ).rejects.toThrow(/injected import failure/i);

    expect(await store.getCategory(existingCategory.id)).toMatchObject({ id: existingCategory.id, name: "Existing local data" });
    expect(await store.getTask(existingTask.id)).toMatchObject({ id: existingTask.id, title: "Existing task" });
    expect(await store.getAppPreferences()).toEqual(existingPreferences);
    expect(await store.getIntegrityReport()).toMatchObject({
      counts: { categories: 1, tasks: 1, task_categories: 1, notification_preferences: 0, notification_inbox_items: 0 },
      foreignKeyViolations: 0,
    });

    await connection.execAsync("DROP TRIGGER fail_personal_data_import");
    await store.importPersonalData(personalDataFixture, { replaceExisting: true });
    expect(await store.getCategory(categoryId)).toMatchObject({ id: categoryId, name: "Personal" });
    expect(await store.getTask(pendingTaskId)).toMatchObject({ id: pendingTaskId });
    expect((await store.listNotificationInbox()).items[0]?.id).toBe(notificationId);
    expect(await store.getIntegrityReport()).toMatchObject({
      counts: { categories: 2, tasks: 3, task_categories: 3, notification_preferences: 1, notification_inbox_items: 1 },
      foreignKeyViolations: 0,
    });
  });

  it("does not begin an import when the document is invalid", async () => {
    const invalid = {
      ...personalDataFixture,
      tasks: [
        { ...personalDataFixture.tasks[0], status: "INVALID" },
        ...personalDataFixture.tasks.slice(1),
      ],
    } as unknown as typeof personalDataFixture;

    const before = await store.getIntegrityReport();
    await expect(store.importPersonalData(invalid, { replaceExisting: true })).rejects.toThrow(/status/i);
    expect(await store.getIntegrityReport()).toEqual(before);
    expect(await store.hasLocalData()).toBe(false);
  });
});
