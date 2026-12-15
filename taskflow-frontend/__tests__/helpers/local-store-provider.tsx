import type { PropsWithChildren } from "react";

import { PersonalStoreProvider } from "../../src/features/local-data/PersonalStoreProvider";
import type { PersonalStore } from "../../src/features/local-data/personal-store";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { ThemeProvider } from "../../src/theme/ThemeProvider";

export function createTestPersonalStore(overrides: Partial<PersonalStore> = {}): PersonalStore {
  const emptyTasks = async () => ({ items: [], page: 1, pageSize: 20, total: 0 });
  const emptyCategories = async () => ({ items: [], nextCursor: null });
  const emptyInbox = async () => ({ items: [], unreadCount: 0 });
  const summary = async () => ({ total: 0, completed: 0, pending: 0, today: 0, overdue: 0, todayTasks: [] });
  return {
    listTasks: emptyTasks,
    listCategoryTasks: emptyTasks,
    getTask: async () => { throw new Error("Task not found"); },
    createTask: async () => { throw new Error("Not configured"); },
    updateTask: async () => { throw new Error("Not configured"); },
    moveTaskToTrash: async () => undefined,
    listTrash: emptyTasks,
    restoreTask: async () => { throw new Error("Not configured"); },
    permanentlyDeleteTask: async () => undefined,
    emptyTrash: async () => undefined,
    listCategories: emptyCategories,
    getCategory: async () => { throw new Error("Category not found"); },
    createCategory: async () => { throw new Error("Not configured"); },
    updateCategory: async () => { throw new Error("Not configured"); },
    deleteCategory: async () => undefined,
    getDashboardSummary: summary,
    getAppPreferences: async () => ({ timezone: "Asia/Tehran", locale: null, themeMode: null }),
    updateAppPreferences: async () => ({ timezone: "Asia/Tehran", locale: null, themeMode: null }),
    getNotificationPreferences: async () => ({ taskRemindersEnabled: true, reminderTime: "09:00" }),
    updateNotificationPreferences: async () => ({ taskRemindersEnabled: true, reminderTime: "09:00" }),
    listNotificationInbox: emptyInbox,
    recordTaskReminder: async () => null,
    markNotificationRead: async () => { throw new Error("Notification not found"); },
    hasLocalData: async () => false,
    exportPersonalData: async () => { throw new Error("Not configured"); },
    importPersonalData: async () => undefined,
    getIntegrityReport: async () => ({ counts: {}, foreignKeyViolations: 0 }),
    ...overrides,
  } as PersonalStore;
}

export function withPersonalStore(store: PersonalStore, initialMode: "light" | "dark" | "system" = "light") {
  return function LocalStoreProviders({ children }: PropsWithChildren) {
    return (
      <PersonalStoreProvider store={store}>
        <ThemeProvider initialMode={initialMode}>
          <I18nProvider>{children}</I18nProvider>
        </ThemeProvider>
      </PersonalStoreProvider>
    );
  };
}
