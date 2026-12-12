import { prisma } from "./test-db";

export { authHeaderFor } from "./category-fixtures";

export async function createTestTask(input: {
  userId: string;
  title?: string;
  description?: string | null;
  status?: "TODO" | "IN_PROGRESS" | "DONE";
  priority?: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  dueDate?: string | null;
  categoryIds?: string[];
  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}) {
  const status = input.status ?? "TODO";
  const task = await prisma.task.create({
    data: {
      userId: input.userId,
      title: input.title ?? "Test task",
      description: input.description ?? null,
      status,
      priority: input.priority ?? "MEDIUM",
      completedAt: status === "DONE" ? new Date() : null,
      dueDate: input.dueDate ? new Date(`${input.dueDate}T00:00:00.000Z`) : null,
      ...(input.createdAt ? { createdAt: input.createdAt } : {}),
      ...(input.updatedAt ? { updatedAt: input.updatedAt } : {}),
      deletedAt: input.deletedAt ?? null,
    },
  });

  const categoryIds = Array.from(new Set(input.categoryIds ?? []));

  if (categoryIds.length > 0) {
    await prisma.taskCategory.createMany({
      data: categoryIds.map((categoryId) => ({
        taskId: task.id,
        categoryId,
        userId: input.userId,
      })),
    });
  }

  return task;
}
