import type { Prisma } from "../../generated/prisma/client";
import type { CategoryDto } from "./categories.types";

export type CategoryWithTaskCount = Prisma.CategoryGetPayload<{
  include: { _count: { select: { taskCategories: true } } };
}>;

export function toCategoryDto(category: CategoryWithTaskCount): CategoryDto {
  return {
    id: category.id,
    name: category.name,
    color: category.color,
    taskCount: category._count.taskCategories,
    createdAt: category.createdAt.toISOString(),
    updatedAt: category.updatedAt.toISOString(),
  };
}
