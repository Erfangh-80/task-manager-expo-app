import type {
  CreateTaskInput,
  ListTasksParams,
  Task,
  TaskListResponse,
  UpdateTaskInput,
} from "../tasks/types";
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
} from "../data-migration/backup-format";

export interface AppPreferences {
  timezone: string;
  locale: "en" | "fa" | null;
  themeMode: "system" | "light" | "dark" | null;
}

export interface NotificationReminderInput {
  taskId: string;
  dueDate: string;
}

export interface PersonalStore {
  listTasks(params: ListTasksParams): Promise<TaskListResponse>;
  listCategoryTasks(categoryId: string, page?: number, pageSize?: number): Promise<TaskListResponse>;
  getTask(id: string): Promise<Task>;
  createTask(input: CreateTaskInput): Promise<Task>;
  updateTask(id: string, input: UpdateTaskInput): Promise<Task>;
  moveTaskToTrash(id: string): Promise<void>;
  listTrash(page: number, pageSize: number): Promise<TaskListResponse>;
  restoreTask(id: string): Promise<Task>;
  permanentlyDeleteTask(id: string): Promise<void>;
  emptyTrash(): Promise<void>;

  listCategories(params: ListCategoriesParams): Promise<CategoryListResponse>;
  getCategory(id: string): Promise<Category>;
  createCategory(input: CreateCategoryInput): Promise<Category>;
  updateCategory(id: string, input: UpdateCategoryInput): Promise<Category>;
  deleteCategory(id: string): Promise<void>;

  getDashboardSummary(): Promise<DashboardSummary>;
  getAppPreferences(): Promise<AppPreferences>;
  updateAppPreferences(patch: Partial<AppPreferences>): Promise<AppPreferences>;
  getNotificationPreferences(): Promise<NotificationPreferences>;
  updateNotificationPreferences(patch: Partial<NotificationPreferences>): Promise<NotificationPreferences>;
  listNotificationInbox(options?: { unreadOnly?: boolean; limit?: number }): Promise<NotificationInboxResponse>;
  recordTaskReminder(input: NotificationReminderInput): Promise<NotificationInboxItem | null>;
  markNotificationRead(id: string): Promise<NotificationInboxItem>;

  hasLocalData(): Promise<boolean>;
  exportPersonalData(exportType?: PersonalDataExportType): Promise<PersonalDataDocument>;
  importPersonalData(document: PersonalDataDocument, options: { replaceExisting: boolean }): Promise<void>;
  getIntegrityReport(): Promise<{ counts: Record<string, number>; foreignKeyViolations: number }>;
}
