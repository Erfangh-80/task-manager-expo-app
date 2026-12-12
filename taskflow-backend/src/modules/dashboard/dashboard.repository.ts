import { prisma } from "../../db/prisma";
import type { Prisma } from "../../generated/prisma/client";
import { TASK_CATEGORIES_INCLUDE } from "../tasks/tasks.mappers";
import type { TaskStatusValue } from "../tasks/tasks.types";

export const DASHBOARD_TODAY_TASKS_LIMIT = 20;

const PENDING_STATUSES: TaskStatusValue[] = ["TODO", "IN_PROGRESS"];

export async function getDashboardRecords(
  userId: string,
  today: Date,
) {
  const activeTasksWhere: Prisma.TaskWhereInput = {
    userId,
    deletedAt: null,
  };
  const pendingTasksWhere: Prisma.TaskWhereInput = {
    ...activeTasksWhere,
    status: { in: PENDING_STATUSES },
  };
  const todayTasksWhere: Prisma.TaskWhereInput = {
    ...pendingTasksWhere,
    dueDate: { equals: today },
  };

  const [statusCounts, todayCount, overdueCount, todayTasks] =
    await Promise.all([
      prisma.task.groupBy({
        by: ["status"],
        where: activeTasksWhere,
        _count: { _all: true },
      }),
      prisma.task.count({ where: todayTasksWhere }),
      prisma.task.count({
        where: {
          ...pendingTasksWhere,
          dueDate: { lt: today },
        },
      }),
      prisma.task.findMany({
        where: todayTasksWhere,
        orderBy: [
          { priority: "desc" },
          { createdAt: "asc" },
          { id: "desc" },
        ],
        take: DASHBOARD_TODAY_TASKS_LIMIT,
        include: TASK_CATEGORIES_INCLUDE,
      }),
    ]);

  return { statusCounts, todayCount, overdueCount, todayTasks };
}
