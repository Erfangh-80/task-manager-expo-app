import { prisma } from "../../db/prisma";
import type { NotificationInboxItem } from "../../generated/prisma/client";
import { dateOnlyToUtcDate } from "../tasks/task-dates";
import type {
  NotificationInboxQuery,
  UpdateNotificationPreferencesInput,
} from "./notifications.schemas";

export async function getOrCreateNotificationPreferences(userId: string) {
  return prisma.notificationPreference.upsert({
    where: { userId },
    create: { userId },
    update: {},
  });
}

export async function updateNotificationPreferences(
  userId: string,
  input: UpdateNotificationPreferencesInput,
) {
  return prisma.notificationPreference.upsert({
    where: { userId },
    create: { userId, ...input },
    update: input,
  });
}

export async function listNotificationInboxItems(
  userId: string,
  query: NotificationInboxQuery,
) {
  const where = {
    userId,
    ...(query.unreadOnly ? { readAt: null } : {}),
  };

  const [items, unreadCount] = await Promise.all([
    prisma.notificationInboxItem.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: query.limit,
    }),
    prisma.notificationInboxItem.count({ where: { userId, readAt: null } }),
  ]);

  return { items, unreadCount };
}

export type RecordTaskReminderResult =
  | { status: "not_found" }
  | { status: "ok"; created: boolean; item: NotificationInboxItem };

export async function recordTaskReminder(
  userId: string,
  taskId: string,
  dueDate: string,
): Promise<RecordTaskReminderResult> {
  return prisma.$transaction(async (tx) => {
    const task = await tx.task.findFirst({
      where: {
        id: taskId,
        userId,
        deletedAt: null,
        status: { in: ["TODO", "IN_PROGRESS"] },
        dueDate: dateOnlyToUtcDate(dueDate),
      },
      select: { id: true, title: true, dueDate: true },
    });

    if (!task?.dueDate) {
      return { status: "not_found" as const };
    }

    const created = await tx.notificationInboxItem.createMany({
      data: {
        userId,
        taskId: task.id,
        type: "TASK_REMINDER",
        taskTitle: task.title,
        dueDate: task.dueDate,
      },
      skipDuplicates: true,
    });

    const item = await tx.notificationInboxItem.findUnique({
      where: {
        userId_taskId_dueDate: {
          userId,
          taskId: task.id,
          dueDate: task.dueDate,
        },
      },
    });

    if (!item) {
      return { status: "not_found" as const };
    }

    return { status: "ok" as const, created: created.count === 1, item };
  });
}

export async function markNotificationInboxItemRead(
  userId: string,
  notificationId: string,
) {
  return prisma.$transaction(async (tx) => {
    await tx.notificationInboxItem.updateMany({
      where: { id: notificationId, userId, readAt: null },
      data: { readAt: new Date() },
    });

    return tx.notificationInboxItem.findFirst({
      where: { id: notificationId, userId },
    });
  });
}
