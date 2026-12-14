import { createNotificationsApi } from "../../src/features/notifications/api/notifications-api";
import type { NotificationInboxItem, NotificationPreferences } from "../../src/features/notifications/types";

const preferences: NotificationPreferences = {
  taskRemindersEnabled: true,
  reminderTime: "09:00",
};

const inboxItem: NotificationInboxItem = {
  id: "notification-1",
  type: "TASK_REMINDER",
  taskId: "task-1",
  taskTitle: "Prepare release",
  dueDate: "2026-12-20",
  createdAt: "2026-12-19T09:00:00.000Z",
  readAt: null,
};

describe("notifications API client", () => {
  it("reads and persists authenticated reminder preferences", async () => {
    const request = jest.fn()
      .mockResolvedValueOnce(preferences)
      .mockResolvedValueOnce({ ...preferences, reminderTime: "10:30" });
    const api = createNotificationsApi(request);

    await expect(api.getPreferences()).resolves.toEqual(preferences);
    await expect(api.updatePreferences({ reminderTime: "10:30" })).resolves.toMatchObject({
      reminderTime: "10:30",
    });

    expect(request).toHaveBeenNthCalledWith(
      1,
      "/api/v1/notifications/preferences",
      {},
    );
    expect(request).toHaveBeenNthCalledWith(
      2,
      "/api/v1/notifications/preferences",
      { method: "PATCH", body: JSON.stringify({ reminderTime: "10:30" }) },
    );
  });

  it("lists inbox items, records reminder delivery, and marks items read", async () => {
    const inbox = { items: [inboxItem], unreadCount: 1 };
    const readItem = { ...inboxItem, readAt: "2026-12-20T09:00:00.000Z" };
    const request = jest.fn()
      .mockResolvedValueOnce(inbox)
      .mockResolvedValueOnce(inboxItem)
      .mockResolvedValueOnce(readItem);
    const api = createNotificationsApi(request);

    await expect(api.listInbox({ unreadOnly: true, limit: 20 })).resolves.toEqual(inbox);
    await expect(
      api.recordTaskReminder({ taskId: "task-1", dueDate: "2026-12-20" }),
    ).resolves.toEqual(inboxItem);
    await expect(api.markRead("notification-1")).resolves.toEqual(readItem);

    expect(request).toHaveBeenNthCalledWith(
      1,
      "/api/v1/notifications/inbox?unreadOnly=true&limit=20",
      {},
    );
    expect(request).toHaveBeenNthCalledWith(
      2,
      "/api/v1/notifications/inbox/task-reminders",
      {
        method: "POST",
        body: JSON.stringify({ taskId: "task-1", dueDate: "2026-12-20" }),
      },
    );
    expect(request).toHaveBeenNthCalledWith(
      3,
      "/api/v1/notifications/inbox/notification-1/read",
      { method: "PATCH" },
    );
  });
});
