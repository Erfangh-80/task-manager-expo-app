import type {
  CategoryExportRecord,
  NotificationInboxExportRecord,
  NotificationPreferencesExportRecord,
  PersonalDataDocument,
  PersonalDataExportType,
  PersonalDataRecordCounts,
  TaskCategoryLinkExportRecord,
  TaskExportRecord,
} from "./backup-format";

export interface PostgresExportQueries {
  user: { timezone: string };
  categories: CategoryExportRecord[];
  tasks: TaskExportRecord[];
  taskCategoryLinks: TaskCategoryLinkExportRecord[];
  notificationInboxItems: NotificationInboxExportRecord[];
  notificationPreferences: NotificationPreferencesExportRecord | null;
}

export interface PersonalBackupQueries extends PostgresExportQueries {
  locale: "en" | "fa" | null;
  themeMode: "system" | "light" | "dark" | null;
}

export function buildPersonalDataDocument(
  queryResult: PersonalBackupQueries,
  exportType: PersonalDataExportType = "postgresql-migration",
  exportedAt = new Date().toISOString(),
): PersonalDataDocument {
  const recordCounts: PersonalDataRecordCounts = {
    categories: queryResult.categories.length,
    tasks: queryResult.tasks.length,
    activeTasks: queryResult.tasks.filter(({ deletedAt }) => deletedAt === null).length,
    completedTasks: queryResult.tasks.filter(({ status }) => status === "DONE").length,
    trashedTasks: queryResult.tasks.filter(({ deletedAt }) => deletedAt !== null).length,
    taskCategoryLinks: queryResult.taskCategoryLinks.length,
    notificationInboxItems: queryResult.notificationInboxItems.length,
    notificationPreferences: queryResult.notificationPreferences ? 1 : 0,
  };

  return {
    format: "taskflow-personal-data",
    formatVersion: 1,
    exportType,
    exportedAt,
    metadata: {
      source: exportType === "postgresql-migration" ? "taskflow-cloud" : "taskflow-personal",
      recordCounts,
    },
    preferences: {
      timezone: queryResult.user.timezone,
      locale: queryResult.locale,
      themeMode: queryResult.themeMode,
      notifications: queryResult.notificationPreferences,
    },
    categories: queryResult.categories,
    tasks: queryResult.tasks,
    taskCategoryLinks: queryResult.taskCategoryLinks,
    notificationInboxItems: queryResult.notificationInboxItems,
  };
}
