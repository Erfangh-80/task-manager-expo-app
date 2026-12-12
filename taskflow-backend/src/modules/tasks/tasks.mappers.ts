import type { Prisma } from "../../generated/prisma/client";
import { dateToDateOnly } from "./task-dates";
import type { TaskDto } from "./tasks.types";

export const TASK_CATEGORIES_INCLUDE = {
  taskCategories: {
    include: {
      category: true,
    },
  },
} satisfies Prisma.TaskInclude;

export type TaskWithCategories = Prisma.TaskGetPayload<{
  include: typeof TASK_CATEGORIES_INCLUDE;
}>;

function compareCategorySummaries(
  left: TaskWithCategories["taskCategories"][number]["category"],
  right: TaskWithCategories["taskCategories"][number]["category"],
): number {
  if (left.name !== right.name) {
    return left.name < right.name ? -1 : 1;
  }

  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

export function toTaskDto(task: TaskWithCategories): TaskDto {
  const categories = [...task.taskCategories]
    .map((assignment) => assignment.category)
    .sort(compareCategorySummaries)
    .map((category) => ({
      id: category.id,
      name: category.name,
      color: category.color,
    }));

  return {
    id: task.id,
    title: task.title,
    description: task.description,
    status: task.status,
    priority: task.priority,
    completedAt: task.completedAt?.toISOString() ?? null,
    dueDate: task.dueDate ? dateToDateOnly(task.dueDate) : null,
    categoryIds: categories.map((category) => category.id),
    categories,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
    deletedAt: task.deletedAt?.toISOString() ?? null,
  };
}
