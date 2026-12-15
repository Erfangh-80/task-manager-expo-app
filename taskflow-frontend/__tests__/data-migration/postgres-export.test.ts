import { parsePersonalDataJson } from "../../src/features/data-migration/backup-format";
import type { ReadOnlyPostgresClient } from "../../tools/postgres-export/exporter";
import { exportPostgresUserData } from "../../tools/postgres-export/exporter";

const USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_USER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CATEGORY_ID = "11111111-1111-4111-8111-111111111111";
const TASK_ID = "22222222-2222-4222-8222-222222222222";
const TRASHED_TASK_ID = "33333333-3333-4333-8333-333333333333";
const NOTIFICATION_ID = "44444444-4444-4444-8444-444444444444";

const fixtureRows: Record<string, Record<string, unknown>[]> = {
  "SELECT timezone": [{ timezone: "Asia/Tehran" }],
  "FROM categories": [{
    id: CATEGORY_ID,
    name: "Work",
    color: "#0F766E",
    createdAt: "2026-12-01T08:00:00.123456Z",
    updatedAt: "2026-12-01T08:00:00.123456Z",
  }],
  "FROM tasks": [
    {
      id: TASK_ID,
      title: "Prepare report",
      description: null,
      status: "TODO",
      priority: "HIGH",
      completedAt: null,
      dueDate: "2026-12-14",
      createdAt: "2026-12-01T08:00:00.123456Z",
      updatedAt: "2026-12-01T08:00:00.123456Z",
      deletedAt: null,
    },
    {
      id: TRASHED_TASK_ID,
      title: "Old report",
      description: null,
      status: "DONE",
      priority: "LOW",
      completedAt: "2026-11-20T10:00:00.000001Z",
      dueDate: null,
      createdAt: "2026-11-18T10:00:00.000001Z",
      updatedAt: "2026-11-21T10:00:00.000001Z",
      deletedAt: "2026-11-22T10:00:00.000001Z",
    },
  ],
  "FROM task_categories": [{
    taskId: TASK_ID,
    categoryId: CATEGORY_ID,
    createdAt: "2026-12-01T08:00:00.123456Z",
  }],
  "FROM notification_inbox_items": [{
    id: NOTIFICATION_ID,
    type: "TASK_REMINDER",
    taskId: TASK_ID,
    taskTitle: "Prepare report",
    dueDate: "2026-12-14",
    createdAt: "2026-12-02T09:00:00.000001Z",
    readAt: null,
  }],
  "FROM notification_preferences": [{
    taskRemindersEnabled: true,
    reminderTime: "09:00",
    createdAt: "2026-12-01T08:00:00.123456Z",
    updatedAt: "2026-12-01T08:00:00.123456Z",
  }],
};

class FakeReadOnlyPg implements ReadOnlyPostgresClient {
  statements: { statement: string; values?: unknown[] }[] = [];
  missingUser = false;

  async query<Row extends Record<string, unknown> = Record<string, unknown>>(
    statement: string,
    values?: unknown[],
  ): Promise<{ rows: Row[] }> {
    this.statements.push({ statement, values });
    const normalized = statement.replace(/\s+/g, " ").trim();
    if (normalized.startsWith("SELECT timezone")) {
      return { rows: (this.missingUser ? [] : fixtureRows["SELECT timezone"]!) as Row[] };
    }
    const fixtureKey = Object.keys(fixtureRows).find((key) => normalized.includes(key));
    return { rows: (fixtureKey ? fixtureRows[fixtureKey]! : []) as Row[] };
  }
}

describe("read-only PostgreSQL Personal Edition export", () => {
  it("exports one user's product rows, preserves states and timestamps, and emits the shared backup contract", async () => {
    const client = new FakeReadOnlyPg();
    const document = await exportPostgresUserData(client, USER_ID, "2026-12-15T10:00:00.000Z");

    expect(document.exportType).toBe("postgresql-migration");
    expect(document.categories).toHaveLength(1);
    expect(document.tasks.map(({ id }) => id)).toEqual([TASK_ID, TRASHED_TASK_ID]);
    expect(document.tasks[1]).toMatchObject({ status: "DONE", deletedAt: "2026-11-22T10:00:00.000001Z" });
    expect(document.tasks[0]?.dueDate).toBe("2026-12-14");
    expect(document.tasks[0]?.createdAt).toBe("2026-12-01T08:00:00.123456Z");
    expect(document.taskCategoryLinks[0]).toMatchObject({ taskId: TASK_ID, categoryId: CATEGORY_ID });
    expect(document.notificationInboxItems[0]?.id).toBe(NOTIFICATION_ID);
    expect(document.preferences.notifications?.reminderTime).toBe("09:00");
    expect(document.metadata.recordCounts).toEqual({
      categories: 1,
      tasks: 2,
      activeTasks: 1,
      completedTasks: 1,
      trashedTasks: 1,
      taskCategoryLinks: 1,
      notificationInboxItems: 1,
      notificationPreferences: 1,
    });
    expect(parsePersonalDataJson(JSON.stringify(document))).toEqual(document);
  });

  it("binds the selected user ID to every data query and never selects authentication material", async () => {
    const client = new FakeReadOnlyPg();
    await exportPostgresUserData(client, USER_ID);

    expect(client.statements[0]?.statement).toBe(
      "BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY",
    );
    const dataQueries = client.statements.filter(({ statement }) => statement.startsWith("SELECT"));
    expect(dataQueries).toHaveLength(6);
    for (const query of dataQueries) expect(query.values).toEqual([USER_ID]);
    expect(dataQueries[0]?.statement).toMatch(/FROM users WHERE id = \$1::uuid/i);
    for (const query of dataQueries.slice(1)) {
      expect(query.statement).toMatch(/WHERE (?:tc\.)?user_id = \$1::uuid/i);
      expect(query.statement).not.toMatch(/SELECT\s+\*/i);
    }
    const categoriesSql = dataQueries.find(({ statement }) => statement.includes("FROM categories"))?.statement ?? "";
    expect(categoriesSql).toContain("name, color");
    expect(categoriesSql).toContain('"createdAt"');
    const tasksSql = dataQueries.find(({ statement }) => statement.includes("FROM tasks"))?.statement ?? "";
    for (const field of ["title", "description", "status", "priority", "completed_at", "due_date", "deleted_at"]) {
      expect(tasksSql).toContain(field);
    }
    const linksSql = dataQueries.find(({ statement }) => statement.includes("FROM task_categories"))?.statement ?? "";
    expect(linksSql).toContain("t.user_id = tc.user_id");
    expect(linksSql).toContain("c.user_id = tc.user_id");

    const allSql = client.statements.map(({ statement }) => statement).join(" ").toLowerCase();
    for (const forbidden of ["password_hash", "refresh_tokens", "token_hash", "user_sessions", "password_reset_tokens"]) {
      expect(allSql).not.toContain(forbidden);
    }
    expect(allSql).not.toMatch(/\b(?:insert|update|delete|alter|drop|truncate|create)\b/i);
    expect(client.statements.some(({ statement, values }) => statement.includes("$1::uuid") && values?.includes(OTHER_USER_ID))).toBe(false);
    expect(client.statements.at(-1)?.statement).toBe("COMMIT");
  });

  it("rolls back a read-only transaction when the selected user does not exist", async () => {
    const client = new FakeReadOnlyPg();
    client.missingUser = true;
    await expect(exportPostgresUserData(client, USER_ID)).rejects.toThrow(/user/i);
    expect(client.statements.map(({ statement }) => statement)).toContain("ROLLBACK");
    expect(client.statements.map(({ statement }) => statement)).not.toContain("COMMIT");
  });
});
