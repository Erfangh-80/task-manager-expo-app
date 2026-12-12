import { prisma } from "../../db/prisma";
import type { Prisma } from "../../generated/prisma/client";
import { TASK_CATEGORIES_INCLUDE, type TaskWithCategories } from "./tasks.mappers";
import type { TaskPriorityValue, TaskStatusValue } from "./tasks.types";

export const MAX_ACTIVE_TASKS_PER_USER = 10_000;

export type TaskCategoryValidation = { ok: true } | { ok: false };

export type CreateTaskRecordInput = {
  userId: string;
  title: string;
  description: string | null;
  status: TaskStatusValue;
  priority: TaskPriorityValue;
  completedAt: Date | null;
  dueDate: Date | null;
  categoryIds: string[];
};

export type CreateTaskRecordResult =
  | { status: "ok"; task: TaskWithCategories }
  | { status: "category_not_found" }
  | { status: "limit_reached" };

export type UpdateTaskRecordInput = {
  userId: string;
  taskId: string;
  data: Prisma.TaskUpdateManyMutationInput;
  categoryIds?: string[];
};

export type RestoreTaskRecordResult =
  | "restored"
  | "already_active"
  | "not_found"
  | "limit_reached";

async function lockUserForTaskMutation(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<void> {
  await tx.$queryRaw`
    SELECT "id" FROM "users" WHERE "id" = ${userId}::uuid FOR UPDATE
  `;
}

async function validateOwnedCategories(
  tx: Prisma.TransactionClient,
  userId: string,
  categoryIds: string[],
): Promise<TaskCategoryValidation> {
  if (categoryIds.length === 0) {
    return { ok: true };
  }

  const categories = await tx.category.findMany({
    where: { userId, id: { in: categoryIds } },
    select: { id: true },
  });

  return categories.length === categoryIds.length ? { ok: true } : { ok: false };
}

export async function findActiveTaskById(
  userId: string,
  taskId: string,
): Promise<TaskWithCategories | null> {
  return prisma.task.findFirst({
    where: { id: taskId, userId, deletedAt: null },
    include: TASK_CATEGORIES_INCLUDE,
  });
}

export async function findTrashedTaskById(
  userId: string,
  taskId: string,
): Promise<TaskWithCategories | null> {
  return prisma.task.findFirst({
    where: { id: taskId, userId, deletedAt: { not: null } },
    include: TASK_CATEGORIES_INCLUDE,
  });
}

export async function listTaskRecords(
  where: Prisma.TaskWhereInput,
  orderBy: Prisma.TaskOrderByWithRelationInput[],
  skip: number,
  take: number,
): Promise<TaskWithCategories[]> {
  return prisma.task.findMany({
    where,
    orderBy,
    skip,
    take,
    include: TASK_CATEGORIES_INCLUDE,
  });
}

export async function countTaskRecords(
  where: Prisma.TaskWhereInput,
): Promise<number> {
  return prisma.task.count({ where });
}

export async function findUserTimezone(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { timezone: true },
  });

  return user?.timezone ?? null;
}

export async function createTaskWithCategories(
  input: CreateTaskRecordInput,
): Promise<CreateTaskRecordResult> {
  return prisma.$transaction(async (tx) => {
    await lockUserForTaskMutation(tx, input.userId);

    const activeTaskCount = await tx.task.count({
      where: { userId: input.userId, deletedAt: null },
    });

    if (activeTaskCount >= MAX_ACTIVE_TASKS_PER_USER) {
      return { status: "limit_reached" as const };
    }

    const categories = await validateOwnedCategories(
      tx,
      input.userId,
      input.categoryIds,
    );

    if (!categories.ok) {
      return { status: "category_not_found" as const };
    }

    const task = await tx.task.create({
      data: {
        userId: input.userId,
        title: input.title,
        description: input.description,
        status: input.status,
        priority: input.priority,
        completedAt: input.completedAt,
        dueDate: input.dueDate,
      },
    });

    if (input.categoryIds.length > 0) {
      await tx.taskCategory.createMany({
        data: input.categoryIds.map((categoryId) => ({
          taskId: task.id,
          categoryId,
          userId: input.userId,
        })),
      });
    }

    const created = await tx.task.findUniqueOrThrow({
      where: { id: task.id },
      include: TASK_CATEGORIES_INCLUDE,
    });

    return { status: "ok" as const, task: created };
  });
}

export async function updateTaskWithCategories(
  input: UpdateTaskRecordInput,
): Promise<
  | { status: "ok"; task: TaskWithCategories }
  | { status: "not_found" }
  | { status: "category_not_found" }
> {
  return prisma.$transaction(async (tx) => {
    if (input.categoryIds !== undefined) {
      const categories = await validateOwnedCategories(
        tx,
        input.userId,
        input.categoryIds,
      );

      if (!categories.ok) {
        return { status: "category_not_found" as const };
      }
    }

    const updated = await tx.task.updateMany({
      where: { id: input.taskId, userId: input.userId, deletedAt: null },
      data: input.data,
    });

    if (updated.count === 0) {
      return { status: "not_found" as const };
    }

    if (input.categoryIds !== undefined) {
      await tx.taskCategory.deleteMany({
        where: { taskId: input.taskId, userId: input.userId },
      });

      if (input.categoryIds.length > 0) {
        await tx.taskCategory.createMany({
          data: input.categoryIds.map((categoryId) => ({
            taskId: input.taskId,
            categoryId,
            userId: input.userId,
          })),
        });
      }
    }

    const task = await tx.task.findFirst({
      where: { id: input.taskId, userId: input.userId, deletedAt: null },
      include: TASK_CATEGORIES_INCLUDE,
    });

    if (!task) {
      return { status: "not_found" as const };
    }

    return { status: "ok" as const, task };
  });
}

export async function softDeleteTask(
  userId: string,
  taskId: string,
  now: Date,
): Promise<number> {
  const result = await prisma.task.updateMany({
    where: { id: taskId, userId, deletedAt: null },
    data: { deletedAt: now, updatedAt: now },
  });

  return result.count;
}

export async function restoreTask(
  userId: string,
  taskId: string,
  now: Date,
): Promise<RestoreTaskRecordResult> {
  return prisma.$transaction(async (tx) => {
    await lockUserForTaskMutation(tx, userId);

    const current = await tx.task.findFirst({
      where: { id: taskId, userId },
      select: { deletedAt: true },
    });

    if (!current) {
      return "not_found" as const;
    }

    if (current.deletedAt === null) {
      return "already_active" as const;
    }

    const activeTaskCount = await tx.task.count({
      where: { userId, deletedAt: null },
    });

    if (activeTaskCount >= MAX_ACTIVE_TASKS_PER_USER) {
      return "limit_reached" as const;
    }

    const result = await tx.task.updateMany({
      where: { id: taskId, userId, deletedAt: { not: null } },
      data: { deletedAt: null, updatedAt: now },
    });

    return result.count > 0 ? ("restored" as const) : ("not_found" as const);
  });
}
