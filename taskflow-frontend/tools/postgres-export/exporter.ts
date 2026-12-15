import { buildPersonalDataDocument } from "../../src/features/data-migration/build-personal-document";
import type {
  CategoryExportRecord,
  NotificationInboxExportRecord,
  NotificationPreferencesExportRecord,
  PersonalDataDocument,
  TaskCategoryLinkExportRecord,
  TaskExportRecord,
} from "../../src/features/data-migration/backup-format";

export interface ReadOnlyQueryResult<Row extends Record<string, unknown>> {
  rows: Row[];
}

export interface ReadOnlyPostgresClient {
  query<Row extends Record<string, unknown> = Record<string, unknown>>(
    statement: string,
    values?: unknown[],
  ): Promise<ReadOnlyQueryResult<Row>>;
}

interface UserTimezoneRow extends Record<string, unknown> {
  timezone: string;
}

const TIMESTAMP_UTC = (column: string) =>
  `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/**
 * Export one user's product data in a single repeatable, read-only transaction.
 * Each user-owned query binds the exact UUID and selects only schema-approved
 * product fields (never hashes, tokens, sessions, or auth records).
 */
export async function exportPostgresUserData(
  client: ReadOnlyPostgresClient,
  userId: string,
  exportedAt = new Date().toISOString(),
): Promise<PersonalDataDocument> {
  await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    const userResult = await client.query<UserTimezoneRow>(
      `SELECT timezone FROM users WHERE id = $1::uuid`,
      [userId],
    );
    const user = userResult.rows[0];
    if (!user) throw new Error("The requested user was not found");

    const categoriesResult = await client.query<CategoryExportRecord & Record<string, unknown>>(
      `SELECT id::text AS id, name, color,
         ${TIMESTAMP_UTC("created_at")} AS "createdAt",
         ${TIMESTAMP_UTC("updated_at")} AS "updatedAt"
       FROM categories WHERE user_id = $1::uuid ORDER BY id`,
      [userId],
    );
    const tasksResult = await client.query<TaskExportRecord & Record<string, unknown>>(
      `SELECT id::text AS id, title, description, status::text AS status, priority::text AS priority,
         CASE WHEN completed_at IS NULL THEN NULL ELSE ${TIMESTAMP_UTC("completed_at")} END AS "completedAt",
         CASE WHEN due_date IS NULL THEN NULL ELSE to_char(due_date, 'YYYY-MM-DD') END AS "dueDate",
         ${TIMESTAMP_UTC("created_at")} AS "createdAt",
         ${TIMESTAMP_UTC("updated_at")} AS "updatedAt",
         CASE WHEN deleted_at IS NULL THEN NULL ELSE ${TIMESTAMP_UTC("deleted_at")} END AS "deletedAt"
       FROM tasks WHERE user_id = $1::uuid ORDER BY id`,
      [userId],
    );
    const linksResult = await client.query<TaskCategoryLinkExportRecord & Record<string, unknown>>(
      `SELECT tc.task_id::text AS "taskId", tc.category_id::text AS "categoryId",
         ${TIMESTAMP_UTC("tc.created_at")} AS "createdAt"
       FROM task_categories tc
       INNER JOIN tasks t ON t.id = tc.task_id AND t.user_id = tc.user_id
       INNER JOIN categories c ON c.id = tc.category_id AND c.user_id = tc.user_id
       WHERE tc.user_id = $1::uuid ORDER BY tc.task_id, tc.category_id`,
      [userId],
    );
    const inboxResult = await client.query<NotificationInboxExportRecord & Record<string, unknown>>(
      `SELECT id::text AS id, type::text AS type, task_id::text AS "taskId", task_title AS "taskTitle",
         to_char(due_date, 'YYYY-MM-DD') AS "dueDate",
         ${TIMESTAMP_UTC("created_at")} AS "createdAt",
         CASE WHEN read_at IS NULL THEN NULL ELSE ${TIMESTAMP_UTC("read_at")} END AS "readAt"
       FROM notification_inbox_items WHERE user_id = $1::uuid ORDER BY id`,
      [userId],
    );
    const notificationPreferencesResult = await client.query<NotificationPreferencesExportRecord & Record<string, unknown>>(
      `SELECT task_reminders_enabled AS "taskRemindersEnabled", reminder_time AS "reminderTime",
         ${TIMESTAMP_UTC("created_at")} AS "createdAt",
         ${TIMESTAMP_UTC("updated_at")} AS "updatedAt"
       FROM notification_preferences WHERE user_id = $1::uuid`,
      [userId],
    );

    const notificationPreferences = notificationPreferencesResult.rows[0] ?? null;
    const document = buildPersonalDataDocument(
      {
        user: { timezone: user.timezone },
        locale: null,
        themeMode: null,
        categories: categoriesResult.rows,
        tasks: tasksResult.rows,
        taskCategoryLinks: linksResult.rows,
        notificationInboxItems: inboxResult.rows,
        notificationPreferences,
      },
      "postgresql-migration",
      exportedAt,
    );

    await client.query("COMMIT");
    return document;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  }
}
