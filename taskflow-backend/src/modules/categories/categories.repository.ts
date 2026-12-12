import { prisma } from "../../db/prisma";
import type { Prisma } from "../../generated/prisma/client";
import {
  TASK_CATEGORIES_INCLUDE,
  type TaskWithCategories,
} from "../tasks/tasks.mappers";
import type { CategoryWithTaskCount } from "./categories.mappers";

export const MAX_CATEGORIES_PER_USER = 50;

const CATEGORY_COUNT_INCLUDE = {
  _count: { select: { taskCategories: true } },
} satisfies Prisma.CategoryInclude;

export interface CreateCategoryRecordInput {
  userId: string;
  name: string;
  color: string | null;
}

export type CreateCategoryRecordResult =
  | { status: "created"; category: CategoryWithTaskCount }
  | { status: "limit_reached" };

export interface UpdateCategoryRecordInput {
  id: string;
  userId: string;
  name: string;
  color: string | null;
}

export interface ListCategoriesRecordInput {
  userId: string;
  canonicalQuery: string;
  limit: number;
  cursorId: string | null;
}

export interface ListCategoryTasksRecordInput {
  userId: string;
  categoryId: string;
  page: number;
  pageSize: number;
}

/**
 * Escape PostgreSQL LIKE metacharacters so user input is always literal.
 * Prisma parameterizes the value; the escape characters keep `%` and `_` from
 * acting as wildcards.
 */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

export async function findCategoryById(
  userId: string,
  id: string,
): Promise<CategoryWithTaskCount | null> {
  return prisma.category.findFirst({
    where: { id, userId },
    include: CATEGORY_COUNT_INCLUDE,
  });
}

export async function findCategoryByCanonicalName(
  userId: string,
  nameKey: string,
  excludeId?: string,
) {
  return prisma.category.findFirst({
    where: {
      userId,
      nameKey,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
  });
}

/**
 * Serialize category creation per user so concurrent requests cannot exceed the
 * product quota. The user row lock is transactional and does not delete or
 * otherwise alter existing category/task links.
 */
export async function createCategory(
  input: CreateCategoryRecordInput,
): Promise<CreateCategoryRecordResult> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT "id" FROM "users" WHERE "id" = ${input.userId}::uuid FOR UPDATE
    `;

    const count = await tx.category.count({ where: { userId: input.userId } });

    if (count >= MAX_CATEGORIES_PER_USER) {
      return { status: "limit_reached" as const };
    }

    const category = await tx.category.create({
      data: {
        userId: input.userId,
        name: input.name,
        color: input.color,
      },
      include: CATEGORY_COUNT_INCLUDE,
    });

    return { status: "created" as const, category };
  });
}

export async function listCategories(
  input: ListCategoriesRecordInput,
): Promise<CategoryWithTaskCount[]> {
  return prisma.category.findMany({
    where: {
      userId: input.userId,
      ...(input.canonicalQuery
        ? { nameKey: { contains: escapeLike(input.canonicalQuery) } }
        : {}),
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    ...(input.cursorId
      ? { cursor: { id: input.cursorId }, skip: 1 }
      : {}),
    take: input.limit + 1,
    include: CATEGORY_COUNT_INCLUDE,
  });
}

export async function updateCategory(
  input: UpdateCategoryRecordInput,
): Promise<CategoryWithTaskCount | null> {
  const result = await prisma.category.updateMany({
    where: { id: input.id, userId: input.userId },
    data: { name: input.name, color: input.color },
  });

  if (result.count === 0) {
    return null;
  }

  return prisma.category.findFirst({
    where: { id: input.id, userId: input.userId },
    include: CATEGORY_COUNT_INCLUDE,
  });
}

export async function listCategoryTasks(
  input: ListCategoryTasksRecordInput,
): Promise<{ items: TaskWithCategories[]; total: number }> {
  const where: Prisma.TaskWhereInput = {
    userId: input.userId,
    taskCategories: {
      some: { categoryId: input.categoryId, userId: input.userId },
    },
  };

  const [items, total] = await Promise.all([
    prisma.task.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
      include: TASK_CATEGORIES_INCLUDE,
    }),
    prisma.task.count({ where }),
  ]);

  return { items, total };
}

export async function deleteCategory(
  userId: string,
  id: string,
): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const ownedCategory = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "categories"
      WHERE "id" = ${id}::uuid AND "user_id" = ${userId}::uuid
      FOR UPDATE
    `;

    if (ownedCategory.length === 0) {
      return 0;
    }

    const assignments = await tx.taskCategory.findMany({
      where: { categoryId: id, userId },
      select: { taskId: true },
    });
    const taskIds = Array.from(new Set(assignments.map(({ taskId }) => taskId)));

    if (taskIds.length > 0) {
      await tx.task.deleteMany({
        where: { id: { in: taskIds }, userId },
      });
    }

    const result = await tx.category.deleteMany({
      where: { id, userId },
    });

    return result.count;
  });
}
