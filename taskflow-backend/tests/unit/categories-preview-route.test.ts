import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    category: { findFirst: vi.fn() },
    task: { findMany: vi.fn(), count: vi.fn() },
  },
}));

vi.mock("../../src/db/prisma", () => ({ prisma: prismaMock }));

import { errorHandler } from "../../src/middleware/error-handler";
import { notFoundHandler } from "../../src/middleware/not-found";
import { categoriesRouter } from "../../src/modules/categories/categories.routes";
import { signAccessToken } from "../../src/modules/auth/access-token";

const app = express();
app.use(express.json());
app.use("/api/v1/categories", categoriesRouter);
app.use(notFoundHandler);
app.use(errorHandler);

const ownerId = "11111111-1111-4111-8111-111111111111";
const otherOwnerId = "22222222-2222-4222-8222-222222222222";
const sessionId = "44444444-4444-4444-8444-444444444444";
const categoryId = "55555555-5555-4555-8555-555555555555";
const taskId = "66666666-6666-4666-8666-666666666666";

function authHeader(userId: string) {
  return `Bearer ${signAccessToken({ userId, sessionId })}`;
}

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.category.findFirst.mockResolvedValue({ id: categoryId });
  prismaMock.task.findMany.mockResolvedValue([
    {
      id: taskId,
      title: "Trashed task",
      description: "Read-only details",
      status: "TODO",
      priority: "HIGH",
      completedAt: null,
      dueDate: null,
      createdAt: new Date("2026-12-10T12:00:00.000Z"),
      updatedAt: new Date("2026-12-11T12:00:00.000Z"),
      deletedAt: new Date("2026-12-12T12:00:00.000Z"),
      taskCategories: [
        { category: { id: categoryId, name: "Work", color: null } },
      ],
    },
  ]);
  prismaMock.task.count.mockResolvedValue(1);
});

describe("authenticated category task preview route", () => {
  it("requires authentication before querying categories or tasks", async () => {
    const response = await request(app).get(
      `/api/v1/categories/${categoryId}/tasks`,
    );

    expect(response.status).toBe(401);
    expect(prismaMock.category.findFirst).not.toHaveBeenCalled();
    expect(prismaMock.task.findMany).not.toHaveBeenCalled();
  });

  it("returns only the authenticated owner's read-only active-and-trash preview", async () => {
    const response = await request(app)
      .get(`/api/v1/categories/${categoryId}/tasks`)
      .query({ page: "1", pageSize: "50" })
      .set("Authorization", authHeader(ownerId));

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ page: 1, pageSize: 50, total: 1 });
    expect(response.body.items[0]).toMatchObject({
      id: taskId,
      title: "Trashed task",
      deletedAt: "2026-12-12T12:00:00.000Z",
      categories: [{ id: categoryId, name: "Work", color: null }],
    });
    expect(prismaMock.category.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: categoryId, userId: ownerId } }),
    );
    expect(prismaMock.task.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: ownerId,
          taskCategories: { some: { categoryId, userId: ownerId } },
        },
      }),
    );
  });

  it("returns 404 for a category that belongs to another owner", async () => {
    prismaMock.category.findFirst.mockResolvedValue(null);

    const response = await request(app)
      .get(`/api/v1/categories/${categoryId}/tasks`)
      .set("Authorization", authHeader(otherOwnerId));

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
    expect(prismaMock.task.findMany).not.toHaveBeenCalled();
  });
});
