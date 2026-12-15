import { cancelAllTaskReminders, syncTaskReminders } from "../../src/features/notifications/reminder-scheduler";
import { syncStoredTaskReminders } from "../../src/features/notifications/sync-stored-task-reminders";
import type { PersonalStore } from "../../src/features/local-data/personal-store";

jest.mock("../../src/features/notifications/reminder-scheduler", () => ({
  cancelAllTaskReminders: jest.fn().mockResolvedValue(undefined),
  syncTaskReminders: jest.fn().mockResolvedValue(undefined),
}));

const reminderPreferences = { taskRemindersEnabled: true, reminderTime: "08:30" };
const firstTask = {
  id: "task-1",
  title: "First reminder",
  status: "TODO" as const,
  dueDate: "2027-01-10",
  deletedAt: null,
  categoryIds: [],
  categories: [],
  description: null,
  priority: "MEDIUM" as const,
  completedAt: null,
  createdAt: "2026-12-01T08:00:00.000Z",
  updatedAt: "2026-12-01T08:00:00.000Z",
};
const secondTask = { ...firstTask, id: "task-2", title: "Second reminder" };

function createStore(overrides: Partial<Pick<PersonalStore, "getNotificationPreferences" | "listTasks">> = {}) {
  return {
    getNotificationPreferences: jest.fn(async () => reminderPreferences),
    listTasks: jest.fn(),
    ...overrides,
  } as unknown as Pick<PersonalStore, "getNotificationPreferences" | "listTasks">;
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("stored task reminder synchronization", () => {
  it("cancels all local task reminders when saved preferences disable them", async () => {
    const store = createStore({
      getNotificationPreferences: jest.fn(async () => ({
        taskRemindersEnabled: false,
        reminderTime: "08:30",
      })),
    });

    await syncStoredTaskReminders(store);

    expect(cancelAllTaskReminders).toHaveBeenCalledTimes(1);
    expect(store.listTasks).not.toHaveBeenCalled();
  });

  it("loads all active task pages and reconciles scheduled reminders", async () => {
    const store = createStore({
      listTasks: jest.fn()
        .mockResolvedValueOnce({ items: [firstTask], page: 1, pageSize: 100, total: 2 })
        .mockResolvedValueOnce({ items: [secondTask], page: 2, pageSize: 100, total: 2 }),
    });

    await syncStoredTaskReminders(store);

    expect(store.listTasks).toHaveBeenNthCalledWith(1, { page: 1, pageSize: 100 });
    expect(store.listTasks).toHaveBeenNthCalledWith(2, { page: 2, pageSize: 100 });
    expect(syncTaskReminders).toHaveBeenCalledWith([firstTask, secondTask], reminderPreferences);
    expect(cancelAllTaskReminders).not.toHaveBeenCalled();
  });
});
