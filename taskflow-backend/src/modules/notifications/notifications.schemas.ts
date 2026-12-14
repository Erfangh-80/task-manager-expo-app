import { z } from "zod";

import { isValidDateOnly } from "../tasks/task-dates";

const reminderTimeSchema = z
  .string()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "reminderTime must use 24-hour HH:mm format");

export const updateNotificationPreferencesSchema = z
  .object({
    taskRemindersEnabled: z.boolean().optional(),
    reminderTime: reminderTimeSchema.optional(),
  })
  .strict()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    "At least one notification preference is required",
  );

export const notificationInboxQuerySchema = z
  .object({
    unreadOnly: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

export const recordTaskReminderSchema = z
  .object({
    taskId: z.string().uuid("Task id must be a UUID"),
    dueDate: z
      .string()
      .refine(isValidDateOnly, "Due date must be a valid YYYY-MM-DD date"),
  })
  .strict();

export const notificationIdParamsSchema = z
  .object({ notificationId: z.string().uuid("Notification id must be a UUID") })
  .strict();

export type UpdateNotificationPreferencesInput = z.infer<
  typeof updateNotificationPreferencesSchema
>;
export type NotificationInboxQuery = z.infer<typeof notificationInboxQuerySchema>;
export type RecordTaskReminderInput = z.infer<typeof recordTaskReminderSchema>;
