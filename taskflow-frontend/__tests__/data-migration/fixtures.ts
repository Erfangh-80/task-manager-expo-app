import type { PersonalDataDocument } from "../../src/features/data-migration/backup-format";

export const categoryId = "11111111-1111-4111-8111-111111111111";
export const secondCategoryId = "22222222-2222-4222-8222-222222222222";
export const pendingTaskId = "33333333-3333-4333-8333-333333333333";
export const completedTaskId = "44444444-4444-4444-8444-444444444444";
export const trashedTaskId = "55555555-5555-4555-8555-555555555555";
export const orphanNotificationTaskId = "66666666-6666-4666-8666-666666666666";
export const notificationId = "77777777-7777-4777-8777-777777777777";

export const personalDataFixture: PersonalDataDocument = {
  format: "taskflow-personal-data",
  formatVersion: 1,
  exportType: "backup",
  exportedAt: "2026-12-15T10:00:00.000Z",
  metadata: {
    source: "taskflow-personal",
    recordCounts: {
      categories: 2,
      tasks: 3,
      activeTasks: 2,
      completedTasks: 1,
      trashedTasks: 1,
      taskCategoryLinks: 3,
      notificationInboxItems: 1,
      notificationPreferences: 1,
    },
  },
  preferences: {
    timezone: "Europe/Amsterdam",
    locale: "en",
    themeMode: "dark",
    notifications: {
      taskRemindersEnabled: true,
      reminderTime: "08:30",
      createdAt: "2026-12-01T08:00:00.123456Z",
      updatedAt: "2026-12-02T09:10:11.654321Z",
    },
  },
  categories: [
    {
      id: categoryId,
      name: "Personal",
      color: "#2563EB",
      createdAt: "2026-12-01T08:00:00.123456Z",
      updatedAt: "2026-12-02T09:10:11.654321Z",
    },
    {
      id: secondCategoryId,
      name: "Work",
      color: null,
      createdAt: "2026-12-03T08:00:00.000001Z",
      updatedAt: "2026-12-03T08:00:00.000001Z",
    },
  ],
  tasks: [
    {
      id: pendingTaskId,
      title: "Call the dentist",
      description: "Ask about Friday",
      status: "TODO",
      priority: "HIGH",
      completedAt: null,
      dueDate: "2027-01-10",
      createdAt: "2026-12-04T08:00:00.123456Z",
      updatedAt: "2026-12-05T09:10:11.654321Z",
      deletedAt: null,
    },
    {
      id: completedTaskId,
      title: "Submit report",
      description: null,
      status: "DONE",
      priority: "MEDIUM",
      completedAt: "2026-12-06T11:12:13.456789Z",
      dueDate: "2026-12-06",
      createdAt: "2026-12-01T08:00:00.000001Z",
      updatedAt: "2026-12-06T11:12:13.456789Z",
      deletedAt: null,
    },
    {
      id: trashedTaskId,
      title: "Old task",
      description: null,
      status: "IN_PROGRESS",
      priority: "LOW",
      completedAt: null,
      dueDate: null,
      createdAt: "2026-11-20T09:00:00.000000Z",
      updatedAt: "2026-11-22T09:00:00.000000Z",
      deletedAt: "2026-11-23T09:00:00.000000Z",
    },
  ],
  taskCategoryLinks: [
    {
      taskId: pendingTaskId,
      categoryId,
      createdAt: "2026-12-04T08:00:00.123456Z",
    },
    {
      taskId: completedTaskId,
      categoryId: secondCategoryId,
      createdAt: "2026-12-01T08:00:00.000001Z",
    },
    {
      taskId: trashedTaskId,
      categoryId,
      createdAt: "2026-11-20T09:00:00.000000Z",
    },
  ],
  notificationInboxItems: [
    {
      id: notificationId,
      type: "TASK_REMINDER",
      taskId: orphanNotificationTaskId,
      taskTitle: "Task removed after reminder",
      dueDate: "2026-12-01",
      createdAt: "2026-11-30T07:30:00.000000Z",
      readAt: "2026-11-30T08:00:00.000000Z",
    },
  ],
};
