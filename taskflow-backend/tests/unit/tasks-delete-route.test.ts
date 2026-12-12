import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { errorHandler } from "../../src/middleware/error-handler";
import { notFoundHandler } from "../../src/middleware/not-found";
import { requireJsonContentType } from "../../src/middleware/require-json-content-type";
import { tasksRouter } from "../../src/modules/tasks/tasks.routes";

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    task: {
      updateMany: vi.fn(),
      findFirst: vi.fn(),
    },
    taskCategory: {
      deleteMany: vi.fn(),
    },
  },
}));

vi.mock("../../src/db/prisma", () => ({ prisma: prismaMock }));

import { signAccessToken } from "../../src/modules/auth/access-token";

const app = express();
app.use(requireJsonContentType);
app.use(express.json());
app.use("/api/v1", tasksRouter);
app.use(notFoundHandler);
app.use(errorHandler);
const ownerId = "11111111-1111-4111-8111-111111111111";
const otherOwnerId = "22222222-2222-4222-8222-222222222222";
const sessionId = "44444444-4444-4444-8444-444444444444";
const taskId = "33333333-3333-4333-8333-333333333333";

function authHeader(userId: string) {
  return `Bearer ${signAccessToken({ userId, sessionId })}`;
}

function deleteTask(userId: string) {
  return request(app)
    .delete(`/api/v1/tasks/${taskId}`)
    .set("Authorization", authHeader(userId));
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("authenticated DELETE /api/v1/tasks/:taskId", () => {
  it("soft-deletes the authenticated owner's task and preserves category assignments", async () => {
    prismaMock.task.updateMany.mockResolvedValue({ count: 1 });

    const response = await deleteTask(ownerId);

    expect(response.status).toBe(204);
    expect(response.text).toBe("");
    expect(prismaMock.task.updateMany).toHaveBeenCalledWith({
      where: { id: taskId, userId: ownerId, deletedAt: null },
      data: {
        deletedAt: expect.any(Date),
        updatedAt: expect.any(Date),
      },
    });
    expect(prismaMock.taskCategory.deleteMany).not.toHaveBeenCalled();
  });

  it("returns 204 when the same owned task has already been moved to Trash", async () => {
    prismaMock.task.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.task.findFirst.mockResolvedValue({ id: taskId });

    const response = await deleteTask(ownerId);

    expect(response.status).toBe(204);
    expect(prismaMock.task.findFirst).toHaveBeenCalledWith({
      where: { id: taskId, userId: ownerId, deletedAt: { not: null } },
      include: {
        taskCategories: { include: { category: true } },
      },
    });
  });

  it("returns 404 for a missing or foreign task without exposing ownership", async () => {
    prismaMock.task.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.task.findFirst.mockResolvedValue(null);

    const response = await deleteTask(otherOwnerId);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
    expect(prismaMock.task.updateMany).toHaveBeenCalledWith({
      where: { id: taskId, userId: otherOwnerId, deletedAt: null },
      data: {
        deletedAt: expect.any(Date),
        updatedAt: expect.any(Date),
      },
    });
  });

  it("requires authentication before making a database request", async () => {
    const response = await request(app).delete(`/api/v1/tasks/${taskId}`);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
    expect(prismaMock.task.updateMany).not.toHaveBeenCalled();
  });
});
