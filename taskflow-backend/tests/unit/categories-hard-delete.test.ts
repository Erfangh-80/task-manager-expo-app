import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock, transaction } = vi.hoisted(() => {
  const transaction = {
    $queryRaw: vi.fn(),
    category: { deleteMany: vi.fn() },
    task: { deleteMany: vi.fn() },
    taskCategory: { findMany: vi.fn() },
  };

  return {
    transaction,
    prismaMock: { $transaction: vi.fn() },
  };
});

vi.mock("../../src/db/prisma", () => ({ prisma: prismaMock }));

import { deleteCategory } from "../../src/modules/categories/categories.repository";

const ownerId = "11111111-1111-4111-8111-111111111111";
const categoryId = "22222222-2222-4222-8222-222222222222";
const taskOne = "33333333-3333-4333-8333-333333333333";
const taskTwo = "44444444-4444-4444-8444-444444444444";

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.$transaction.mockImplementation(
    async (operation: (client: typeof transaction) => Promise<unknown>) =>
      operation(transaction),
  );
  transaction.$queryRaw.mockResolvedValue([{ id: categoryId }]);
  transaction.taskCategory.findMany.mockResolvedValue([]);
  transaction.task.deleteMany.mockResolvedValue({ count: 0 });
  transaction.category.deleteMany.mockResolvedValue({ count: 1 });
});

describe("category hard-cascade repository", () => {
  it("hard-deletes a category with no associated tasks", async () => {
    await expect(deleteCategory(ownerId, categoryId)).resolves.toBe(1);

    expect(transaction.taskCategory.findMany).toHaveBeenCalledWith({
      where: { categoryId, userId: ownerId },
      select: { taskId: true },
    });
    expect(transaction.task.deleteMany).not.toHaveBeenCalled();
    expect(transaction.category.deleteMany).toHaveBeenCalledWith({
      where: { id: categoryId, userId: ownerId },
    });
  });

  it("permanently deletes one associated task before deleting its category", async () => {
    transaction.taskCategory.findMany.mockResolvedValue([{ taskId: taskOne }]);
    transaction.task.deleteMany.mockResolvedValue({ count: 1 });

    await expect(deleteCategory(ownerId, categoryId)).resolves.toBe(1);

    expect(transaction.task.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: [taskOne] }, userId: ownerId },
    });
    const taskDeleteOrder = transaction.task.deleteMany.mock.invocationCallOrder[0];
    const categoryDeleteOrder = transaction.category.deleteMany.mock.invocationCallOrder[0];

    expect(taskDeleteOrder).toBeDefined();
    expect(categoryDeleteOrder).toBeDefined();
    expect(taskDeleteOrder).toBeLessThan(categoryDeleteOrder as number);
  });

  it("deletes each affected task once and scopes the cascade to the owner", async () => {
    transaction.taskCategory.findMany.mockResolvedValue([
      { taskId: taskOne },
      { taskId: taskOne },
      { taskId: taskTwo },
    ]);
    transaction.task.deleteMany.mockResolvedValue({ count: 2 });

    await expect(deleteCategory(ownerId, categoryId)).resolves.toBe(1);

    expect(transaction.task.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: [taskOne, taskTwo] }, userId: ownerId },
    });
    expect(transaction.category.deleteMany).toHaveBeenCalledWith({
      where: { id: categoryId, userId: ownerId },
    });
  });

  it("does not delete tasks when the authenticated owner does not own the category", async () => {
    transaction.$queryRaw.mockResolvedValue([]);

    await expect(deleteCategory(ownerId, categoryId)).resolves.toBe(0);

    expect(transaction.taskCategory.findMany).not.toHaveBeenCalled();
    expect(transaction.task.deleteMany).not.toHaveBeenCalled();
    expect(transaction.category.deleteMany).not.toHaveBeenCalled();
  });

  it("does not attempt category deletion if task deletion fails in the transaction", async () => {
    const databaseError = new Error("task delete failed");
    transaction.taskCategory.findMany.mockResolvedValue([{ taskId: taskOne }]);
    transaction.task.deleteMany.mockRejectedValue(databaseError);

    await expect(deleteCategory(ownerId, categoryId)).rejects.toBe(databaseError);

    expect(transaction.category.deleteMany).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
  });
});
