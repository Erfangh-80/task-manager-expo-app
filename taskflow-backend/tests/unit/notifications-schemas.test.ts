import { describe, expect, it } from "vitest";

import {
  notificationIdParamsSchema,
  notificationInboxQuerySchema,
  recordTaskReminderSchema,
  updateNotificationPreferencesSchema,
} from "../../src/modules/notifications/notifications.schemas";

const validTaskId = "11111111-1111-4111-8111-111111111111";

describe("notification request schemas", () => {
  it("accepts partial reminder preference updates and validates time boundaries", () => {
    expect(updateNotificationPreferencesSchema.parse({ taskRemindersEnabled: false })).toEqual({
      taskRemindersEnabled: false,
    });
    expect(updateNotificationPreferencesSchema.parse({ reminderTime: "00:00" })).toEqual({
      reminderTime: "00:00",
    });
    expect(updateNotificationPreferencesSchema.parse({ reminderTime: "23:59" })).toEqual({
      reminderTime: "23:59",
    });

    for (const reminderTime of ["24:00", "12:60", "9:00", "12:00:00", "noon"]) {
      expect(
        updateNotificationPreferencesSchema.safeParse({ reminderTime }).success,
      ).toBe(false);
    }
  });

  it("rejects empty patches, client owner IDs, and unknown fields", () => {
    expect(updateNotificationPreferencesSchema.safeParse({}).success).toBe(false);
    expect(
      updateNotificationPreferencesSchema.safeParse({
        userId: "22222222-2222-4222-8222-222222222222",
        taskRemindersEnabled: true,
      }).success,
    ).toBe(false);
    expect(
      updateNotificationPreferencesSchema.safeParse({ taskRemindersEnabled: true, enabled: true })
        .success,
    ).toBe(false);
  });

  it("normalizes inbox filters and applies a safe default limit", () => {
    expect(notificationInboxQuerySchema.parse({})).toEqual({ limit: 50 });
    expect(notificationInboxQuerySchema.parse({ unreadOnly: "true", limit: "20" })).toEqual({
      unreadOnly: true,
      limit: 20,
    });
    expect(notificationInboxQuerySchema.safeParse({ limit: "101" }).success).toBe(false);
    expect(notificationInboxQuerySchema.safeParse({ userId: validTaskId }).success).toBe(false);
  });

  it("requires an owned reminder event to use a valid UUID and Gregorian date-only value", () => {
    expect(
      recordTaskReminderSchema.parse({ taskId: validTaskId, dueDate: "2026-12-20" }),
    ).toEqual({ taskId: validTaskId, dueDate: "2026-12-20" });
    expect(
      recordTaskReminderSchema.safeParse({ taskId: validTaskId, dueDate: "2026-02-30" })
        .success,
    ).toBe(false);
    expect(
      recordTaskReminderSchema.safeParse({ taskId: "not-a-uuid", dueDate: "2026-12-20" })
        .success,
    ).toBe(false);
    expect(
      recordTaskReminderSchema.safeParse({ taskId: validTaskId, dueDate: "2026-12-20", userId: validTaskId })
        .success,
    ).toBe(false);
  });

  it("validates notification route IDs", () => {
    expect(notificationIdParamsSchema.parse({ notificationId: validTaskId })).toEqual({
      notificationId: validTaskId,
    });
    expect(notificationIdParamsSchema.safeParse({ notificationId: "missing" }).success).toBe(false);
  });
});
