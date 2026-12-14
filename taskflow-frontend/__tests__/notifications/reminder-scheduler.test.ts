import * as Notifications from "expo-notifications";

import {
  cancelTaskReminder,
  syncTaskReminder,
  type ReminderTask,
} from "../../src/features/notifications/reminder-scheduler";
import type { NotificationPreferences } from "../../src/features/notifications/types";

jest.mock("expo-notifications", () => ({
  SchedulableTriggerInputTypes: { DATE: "date" },
  getPermissionsAsync: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
}));

interface ScheduledEntry {
  identifier: string;
  content: { data: Record<string, unknown> };
  trigger: { type: string; date: Date };
}

let scheduled: ScheduledEntry[];
let identifierCounter: number;

function dateOnly(daysFromToday: number): string {
  const now = new Date();
  const dueDate = new Date(0);
  dueDate.setUTCFullYear(now.getFullYear(), now.getMonth(), now.getDate() + daysFromToday);
  dueDate.setUTCHours(0, 0, 0, 0);
  return dueDate.toISOString().slice(0, 10);
}

function reminderTask(overrides: Partial<ReminderTask> = {}): ReminderTask {
  return {
    id: "task-1",
    title: "Prepare release",
    status: "TODO",
    dueDate: dateOnly(5),
    deletedAt: null,
    ...overrides,
  };
}

const preferences: NotificationPreferences = {
  taskRemindersEnabled: true,
  reminderTime: "09:00",
};

beforeEach(() => {
  scheduled = [];
  identifierCounter = 0;
  jest.clearAllMocks();

  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({
    status: "granted",
    granted: true,
    canAskAgain: true,
    expires: "never",
  } as Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>);
  jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockImplementation(
    async () => scheduled as unknown as Awaited<ReturnType<typeof Notifications.getAllScheduledNotificationsAsync>>,
  );
  jest.mocked(Notifications.scheduleNotificationAsync).mockImplementation(
    async (request) => {
      const identifier = `notification-${++identifierCounter}`;
      scheduled.push({
        identifier,
        content: request.content as ScheduledEntry["content"],
        trigger: request.trigger as ScheduledEntry["trigger"],
      });
      return identifier;
    },
  );
  jest.mocked(Notifications.cancelScheduledNotificationAsync).mockImplementation(
    async (identifier) => {
      scheduled = scheduled.filter((item) => item.identifier !== identifier);
    },
  );
});

describe("local task reminder scheduling", () => {
  it("does not schedule when OS notification permission has not been granted", async () => {
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({
      status: "denied",
      granted: false,
      canAskAgain: true,
      expires: "never",
    } as Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>);

    await syncTaskReminder(reminderTask(), preferences);

    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
    expect(scheduled).toHaveLength(0);
  });

  it("schedules a due reminder once and keeps the same native request on repeated syncs", async () => {
    const task = reminderTask();

    await syncTaskReminder(task, preferences);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]?.content.data).toMatchObject({
      taskId: task.id,
      notificationType: "TASK_REMINDER",
    });

    const existingId = scheduled[0]?.identifier;
    await syncTaskReminder(task, preferences);

    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalled();
    expect(scheduled.map((entry) => entry.identifier)).toEqual([existingId]);
  });

  it("cancels the previous reminder before rescheduling an updated date or time", async () => {
    const task = reminderTask();
    await syncTaskReminder(task, preferences);
    const oldIdentifier = scheduled[0]?.identifier;

    await syncTaskReminder(
      { ...task, dueDate: dateOnly(6) },
      { ...preferences, reminderTime: "10:15" },
    );

    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
      oldIdentifier,
    );
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(2);
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]?.trigger.date.getHours()).toBe(10);
    expect(scheduled[0]?.trigger.date.getMinutes()).toBe(15);
  });

  it("cancels a task's reminder when it is deleted, completed, undated, or disabled", async () => {
    const task = reminderTask();
    await syncTaskReminder(task, preferences);
    const identifier = scheduled[0]?.identifier;

    await syncTaskReminder({ ...task, deletedAt: new Date().toISOString() }, preferences);
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
      identifier,
    );
    expect(scheduled).toHaveLength(0);

    await syncTaskReminder(task, preferences);
    const secondIdentifier = scheduled[0]?.identifier;
    await syncTaskReminder({ ...task, status: "DONE" }, preferences);
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
      secondIdentifier,
    );
    expect(scheduled).toHaveLength(0);

    await syncTaskReminder(task, preferences);
    const thirdIdentifier = scheduled[0]?.identifier;
    await syncTaskReminder({ ...task, dueDate: null }, preferences);
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
      thirdIdentifier,
    );

    await syncTaskReminder(task, preferences);
    const fourthIdentifier = scheduled[0]?.identifier;
    await syncTaskReminder(task, { ...preferences, taskRemindersEnabled: false });
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
      fourthIdentifier,
    );
    expect(scheduled).toHaveLength(0);
  });

  it("cancels every matching duplicate but leaves another task's notification alone", async () => {
    const task = reminderTask();
    await syncTaskReminder(task, preferences);
    const duplicate: ScheduledEntry = {
      ...scheduled[0]!,
      identifier: "duplicate-notification",
    };
    const unrelated: ScheduledEntry = {
      identifier: "other-task-notification",
      content: { data: { taskId: "task-2", notificationType: "TASK_REMINDER" } },
      trigger: scheduled[0]!.trigger,
    };
    scheduled.push(duplicate, unrelated);

    await cancelTaskReminder(task.id);

    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(2);
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
      "notification-1",
    );
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
      "duplicate-notification",
    );
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]?.identifier).toBe("other-task-notification");
  });
});
