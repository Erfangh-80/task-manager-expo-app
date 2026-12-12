import { beforeEach, describe, expect, it, vi } from "vitest";

const { repository } = vi.hoisted(() => ({
  repository: {
    softDeleteTask: vi.fn(),
    findTrashedTaskById: vi.fn(),
  },
}));

vi.mock("../../src/modules/tasks/tasks.repository", () => repository);

import { deleteTask } from "../../src/modules/tasks/tasks.service";
const ownerId = "11111111-1111-4111-8111-111111111111";
const taskId = "33333333-3333-4333-8333-333333333333";

beforeEach(() => {
  vi.clearAllMocks();
  repository.softDeleteTask.mockResolvedValue(1);
  repository.findTrashedTaskById.mockResolvedValue({ id: taskId });
});

describe("task soft-delete idempotency", () => {
  it("soft-deletes an active task once", async () => {
    await expect(deleteTask(ownerId, taskId)).resolves.toBeUndefined();

    expect(repository.softDeleteTask).toHaveBeenCalledWith(
      ownerId,
      taskId,
      expect.any(Date),
    );
    expect(repository.findTrashedTaskById).not.toHaveBeenCalled();
  });

  it("treats an already-trashed owned task as a successful repeat delete", async () => {
    repository.softDeleteTask.mockResolvedValue(0);

    await expect(deleteTask(ownerId, taskId)).resolves.toBeUndefined();

    expect(repository.findTrashedTaskById).toHaveBeenCalledWith(ownerId, taskId);
  });

  it("returns not found for missing or foreign tasks rather than revealing ownership", async () => {
    repository.softDeleteTask.mockResolvedValue(0);
    repository.findTrashedTaskById.mockResolvedValue(null);

    await expect(deleteTask(ownerId, taskId)).rejects.toMatchObject({
      statusCode: 404,
      code: "NOT_FOUND",
    });
  });
});
