import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { isValidGregorianDateOnly } from "../tasks/jalali";
import type { NotificationPreferences } from "./types";

export interface ReminderTask {
  id: string;
  title: string;
  status: string;
  dueDate: string | null;
  deletedAt: string | null;
}

const REMINDER_TYPE = "TASK_REMINDER";

function taskReminderRequests(
  requests: Notifications.NotificationRequest[],
  taskId?: string,
): Notifications.NotificationRequest[] {
  return requests.filter((request) => {
    const data = request.content.data;
    return (
      data?.notificationType === REMINDER_TYPE &&
      (taskId === undefined || data.taskId === taskId)
    );
  });
}

function dateAtLocalTime(
  dueDate: string,
  reminderTime: string,
): Date | null {
  if (!isValidGregorianDateOnly(dueDate)) return null;
  const time = /^(?:([01]\d|2[0-3])):([0-5]\d)$/.exec(reminderTime);
  if (!time) return null;

  const [year, month, day] = dueDate.split("-").map(Number);
  const hour = Number(time[1]);
  const minute = Number(time[2]);
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  date.setHours(hour, minute, 0, 0);

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hour ||
    date.getMinutes() !== minute
  ) {
    return null;
  }

  return date;
}

async function cancelRequests(
  requests: Notifications.NotificationRequest[],
): Promise<void> {
  await Promise.all(
    requests.map((request) =>
      Notifications.cancelScheduledNotificationAsync(request.identifier),
    ),
  );
}

export async function requestReminderPermission(): Promise<boolean> {
  if (Platform.OS === "web") return false;

  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;

  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted;
}

/**
 * Synchronizes one due-date reminder with the native scheduler. Permission is
 * checked but never prompted automatically; the user opts in from settings.
 * A reminder is keyed by task ID and its date/time/title payload, so repeated
 * syncs keep one native request and edits replace the stale request.
 */
export async function syncTaskReminder(
  task: ReminderTask,
  preferences: NotificationPreferences,
): Promise<void> {
  if (Platform.OS === "web") return;

  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const matching = taskReminderRequests(scheduled, task.id);
  const reminderAt = task.dueDate
    ? dateAtLocalTime(task.dueDate, preferences.reminderTime)
    : null;
  const shouldSchedule =
    preferences.taskRemindersEnabled &&
    task.status !== "DONE" &&
    !task.deletedAt &&
    Boolean(reminderAt && reminderAt.getTime() > Date.now());

  if (!shouldSchedule || !reminderAt) {
    await cancelRequests(matching);
    return;
  }

  let permissionGranted = false;
  try {
    const permission = await Notifications.getPermissionsAsync();
    permissionGranted = permission.granted || permission.status === "granted";
  } catch {
    permissionGranted = false;
  }

  if (!permissionGranted) {
    await cancelRequests(matching);
    return;
  }

  const sameReminder = matching.find((request) => {
    const data = request.content.data;
    return (
      data?.dueDate === task.dueDate &&
      data.reminderTime === preferences.reminderTime &&
      data.taskTitle === task.title
    );
  });

  if (sameReminder) {
    await cancelRequests(matching.filter((request) => request.identifier !== sameReminder.identifier));
    return;
  }

  await cancelRequests(matching);
  await Notifications.scheduleNotificationAsync({
    content: {
      title: "Task due",
      body: task.title,
      data: {
        notificationType: REMINDER_TYPE,
        taskId: task.id,
        taskTitle: task.title,
        dueDate: task.dueDate,
        reminderTime: preferences.reminderTime,
      },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: reminderAt,
    },
  });
}

export async function cancelTaskReminder(taskId: string): Promise<void> {
  if (Platform.OS === "web") return;
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await cancelRequests(taskReminderRequests(scheduled, taskId));
}

export async function cancelAllTaskReminders(): Promise<void> {
  if (Platform.OS === "web") return;
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await cancelRequests(taskReminderRequests(scheduled));
}

export async function syncTaskReminders(
  tasks: ReminderTask[],
  preferences: NotificationPreferences,
): Promise<void> {
  if (Platform.OS === "web") return;
  if (!preferences.taskRemindersEnabled) {
    await cancelAllTaskReminders();
    return;
  }

  const currentIds = new Set(tasks.map((task) => task.id));
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const stale = taskReminderRequests(scheduled).filter((request) => {
    const taskId = request.content.data?.taskId;
    return typeof taskId !== "string" || !currentIds.has(taskId);
  });
  await cancelRequests(stale);
  await Promise.all(tasks.map((task) => syncTaskReminder(task, preferences)));
}

export function recordableReminderData(value: unknown): {
  taskId: string;
  dueDate: string;
} | null {
  if (typeof value !== "object" || value === null) return null;
  const data = value as Record<string, unknown>;
  if (
    data.notificationType !== REMINDER_TYPE ||
    typeof data.taskId !== "string" ||
    typeof data.dueDate !== "string" ||
    !isValidGregorianDateOnly(data.dueDate)
  ) {
    return null;
  }

  return { taskId: data.taskId, dueDate: data.dueDate };
}
