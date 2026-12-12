import { prisma } from "../../db/prisma";
import type { Category } from "../../generated/prisma/client";

export interface CreateCategoryRecordInput {
  userId: string;
  name: string;
  color: string | null;
}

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
): Promise<Category | null> {
  return prisma.category.findFirst({ where: { id, userId } });
}

export async function findCategoryByCanonicalName(
  userId: string,
  nameKey: string,
  excludeId?: string,
): Promise<Category | null> {
  return prisma.category.findFirst({
    where: {
      userId,
      nameKey,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
  });
}

export async function createCategory(
  input: CreateCategoryRecordInput,
): Promise<Category> {
  return prisma.category.create({
    data: {
      userId: input.userId,
      name: input.name,
      color: input.color,
    },
  });
}

export async function listCategories(
  input: ListCategoriesRecordInput,
): Promise<Category[]> {
  return prisma.category.findMany({
    where: {
      userId: input.userId,
      ...(input.canonicalQuery
        ? { nameKey: { contains: escapeLike(input.canonicalQuery) } }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    ...(input.cursorId
      ? { cursor: { id: input.cursorId }, skip: 1 }
      : {}),
    take: input.limit + 1,
  });
}

export async function updateCategory(
  input: UpdateCategoryRecordInput,
): Promise<Category | null> {
  const result = await prisma.category.updateMany({
    where: { id: input.id, userId: input.userId },
    data: { name: input.name, color: input.color },
  });

  if (result.count === 0) {
    return null;
  }

  return prisma.category.findFirst({
    where: { id: input.id, userId: input.userId },
  });
}

export async function deleteCategory(
  userId: string,
  id: string,
): Promise<number> {
  const result = await prisma.category.deleteMany({
    where: { id, userId },
  });

  return result.count;
}
