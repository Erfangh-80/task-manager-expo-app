import { HttpError } from "../../shared/http-error";
import {
  getOrCreateNotificationPreferences,
  listNotificationInboxItems,
  markNotificationInboxItemRead,
  recordTaskReminder,
  updateNotificationPreferences,
} from "./notifications.repository";
import type {
  NotificationInboxDto,
  NotificationInboxItemDto,
  NotificationPreferencesDto,
} from "./notifications.types";
import type {
  NotificationInboxQuery,
  UpdateNotificationPreferencesInput,
} from "./notifications.schemas";

function toPreferencesDto(value: {
  taskRemindersEnabled: boolean;
  reminderTime: string;
}): NotificationPreferencesDto {
  return {
    taskRemindersEnabled: value.taskRemindersEnabled,
    reminderTime: value.reminderTime,
  };
}

function toInboxItemDto(value: {
  id: string;
  type: "TASK_REMINDER";
  taskId: string;
  taskTitle: string;
  dueDate: Date;
  createdAt: Date;
  readAt: Date | null;
}): NotificationInboxItemDto {
  return {
    id: value.id,
    type: value.type,
    taskId: value.taskId,
    taskTitle: value.taskTitle,
    dueDate: value.dueDate.toISOString().slice(0, 10),
    createdAt: value.createdAt.toISOString(),
    readAt: value.readAt?.toISOString() ?? null,
  };
}

export async function getNotificationPreferences(
  userId: string,
): Promise<NotificationPreferencesDto> {
  return toPreferencesDto(await getOrCreateNotificationPreferences(userId));
}

export async function patchNotificationPreferences(
  userId: string,
  input: UpdateNotificationPreferencesInput,
): Promise<NotificationPreferencesDto> {
  return toPreferencesDto(await updateNotificationPreferences(userId, input));
}

export async function getNotificationInbox(
  userId: string,
  query: NotificationInboxQuery,
): Promise<NotificationInboxDto> {
  const result = await listNotificationInboxItems(userId, query);
  return {
    items: result.items.map(toInboxItemDto),
    unreadCount: result.unreadCount,
  };
}

export async function createTaskReminderInboxItem(
  userId: string,
  taskId: string,
  dueDate: string,
): Promise<{ created: boolean; item: NotificationInboxItemDto }> {
  const result = await recordTaskReminder(userId, taskId, dueDate);

  if (result.status === "not_found") {
    throw new HttpError(404, "Task reminder not found", "NOT_FOUND");
  }

  return { created: result.created, item: toInboxItemDto(result.item) };
}

export async function markInboxItemRead(
  userId: string,
  notificationId: string,
): Promise<NotificationInboxItemDto> {
  const item = await markNotificationInboxItemRead(userId, notificationId);

  if (!item) {
    throw new HttpError(404, "Notification not found", "NOT_FOUND");
  }

  return toInboxItemDto(item);
}
