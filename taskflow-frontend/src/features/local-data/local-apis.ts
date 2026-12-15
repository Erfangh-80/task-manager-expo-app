import type { PersonalStore } from "./personal-store";

export function createLocalTasksApi(store: PersonalStore) {
  return {
    list: (params: Parameters<PersonalStore["listTasks"]>[0], _signal?: AbortSignal) => store.listTasks(params),
    listCategoryTasks: (categoryId: string, page = 1, pageSize = 50, _signal?: AbortSignal) =>
      store.listCategoryTasks(categoryId, page, pageSize),
    get: (id: string, _signal?: AbortSignal) => store.getTask(id),
    create: (input: Parameters<PersonalStore["createTask"]>[0]) => store.createTask(input),
    update: (id: string, input: Parameters<PersonalStore["updateTask"]>[1]) => store.updateTask(id, input),
    remove: (id: string) => store.moveTaskToTrash(id),
    listTrash: (page: number, pageSize: number, _signal?: AbortSignal) => store.listTrash(page, pageSize),
    restore: (id: string) => store.restoreTask(id),
    permanentlyDelete: (id: string) => store.permanentlyDeleteTask(id),
    emptyTrash: () => store.emptyTrash(),
  };
}

export function createLocalCategoriesApi(store: PersonalStore) {
  return {
    list: (params: Parameters<PersonalStore["listCategories"]>[0], _signal?: AbortSignal) => store.listCategories(params),
    get: (id: string, _signal?: AbortSignal) => store.getCategory(id),
    create: (input: Parameters<PersonalStore["createCategory"]>[0]) => store.createCategory(input),
    update: (id: string, input: Parameters<PersonalStore["updateCategory"]>[1]) => store.updateCategory(id, input),
    remove: (id: string) => store.deleteCategory(id),
  };
}

export function createLocalNotificationsApi(store: PersonalStore) {
  return {
    getPreferences: () => store.getNotificationPreferences(),
    updatePreferences: (input: Parameters<PersonalStore["updateNotificationPreferences"]>[0]) =>
      store.updateNotificationPreferences(input),
    listInbox: (options?: { unreadOnly?: boolean; limit?: number }) => store.listNotificationInbox(options),
    recordTaskReminder: (input: { taskId: string; dueDate: string }) => store.recordTaskReminder(input),
    markRead: (id: string) => store.markNotificationRead(id),
  };
}
