import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../src/app";
import { createTestCategory } from "../helpers/category-fixtures";
import {
  closeDatabase,
  createTestUser,
  prisma,
  resetDatabase,
} from "../helpers/test-db";
import { authHeaderFor, createTestTask } from "../helpers/tasks-fixtures";

const app = createApp();

function postTask(body: unknown, userId?: string) {
  const builder = request(app).post("/api/v1/tasks");

  if (userId) {
    builder.set("Authorization", authHeaderFor(userId));
  }

  return builder.send(body as object);
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("POST /api/v1/tasks", () => {
  it("requires authentication", async () => {
    const response = await postTask({ title: "Task" });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: { code: "UNAUTHORIZED", message: "Unauthorized" },
    });
  });

  it("creates a task with approved defaults", async () => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await postTask(
      { title: "  Write report  " },
      user.id,
    );

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      title: "Write report",
      description: null,
      status: "TODO",
      priority: "MEDIUM",
      completedAt: null,
      dueDate: null,
      categoryIds: [],
      categories: [],
      deletedAt: null,
    });
    expect(typeof response.body.id).toBe("string");
    expect(typeof response.body.createdAt).toBe("string");
    expect(response.body).not.toHaveProperty("userId");
    expect(response.body).not.toHaveProperty("searchKey");
  });

  it("round-trips description, status, priority, and due date", async () => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await postTask(
      {
        title: "Ship release",
        description: "Cut the branch\nRun checks",
        status: "IN_PROGRESS",
        priority: "URGENT",
        dueDate: "2026-12-31",
      },
      user.id,
    );

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      description: "Cut the branch\nRun checks",
      status: "IN_PROGRESS",
      priority: "URGENT",
      dueDate: "2026-12-31",
      completedAt: null,
    });
  });

  it("sets server-managed completion when created as DONE", async () => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await postTask(
      { title: "Finished", status: "DONE" },
      user.id,
    );

    expect(response.status).toBe(201);
    expect(response.body.status).toBe("DONE");
    expect(typeof response.body.completedAt).toBe("string");
  });

  it("rejects client-supplied server-managed fields", async () => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await postTask(
      {
        title: "Task",
        userId: "22222222-2222-4222-8222-222222222222",
        completedAt: "2020-01-01T00:00:00.000Z",
        deletedAt: "2020-01-01T00:00:00.000Z",
      },
      user.id,
    );

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    await expect(prisma.task.count({ where: { userId: user.id } })).resolves.toBe(0);
  });

  it.each([
    [{}, "missing title"],
    [{ title: "   " }, "blank title"],
    [{ title: "a".repeat(121) }, "too long"],
    [{ title: "Task", dueDate: "2026-02-30" }, "invalid date"],
    [{ title: "Task", dueDate: "2026-12-10T10:00:00Z" }, "datetime"],
    [{ title: "Task", status: "BLOCKED" }, "bad status"],
    [{ title: "Task", priority: "CRITICAL" }, "bad priority"],
    [{ title: "Task", categoryIds: ["not-a-uuid"] }, "bad category id"],
  ])("rejects invalid input (%s)", async (body, _label) => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await postTask(body, user.id);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("assigns owned categories and returns sorted summaries", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const work = await createTestCategory({ userId: user.id, name: "Work" });
    const errands = await createTestCategory({
      userId: user.id,
      name: "Errands",
      color: "#0F766E",
    });

    const response = await postTask(
      { title: "Task", categoryIds: [work.id, errands.id, work.id] },
      user.id,
    );

    expect(response.status).toBe(201);
    expect(response.body.categories).toEqual([
      { id: errands.id, name: "Errands", color: "#0F766E" },
      { id: work.id, name: "Work", color: null },
    ]);
    expect(response.body.categoryIds).toEqual([errands.id, work.id]);
  });

  it("rejects another user's category atomically", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const other = await createTestUser({ email: "other@example.com" });
    const foreignCategory = await createTestCategory({
      userId: other.id,
      name: "Foreign",
    });

    const response = await postTask(
      { title: "Task", categoryIds: [foreignCategory.id] },
      user.id,
    );

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");

    const count = await prisma.task.count({ where: { userId: user.id } });
    expect(count).toBe(0);
  });

  it("caps active tasks at 10,000 and applies the cap to restore", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const trashed = await createTestTask({
      userId: user.id,
      title: "Trashed slot",
      deletedAt: new Date("2026-12-01T00:00:00.000Z"),
    });

    await prisma.task.createMany({
      data: Array.from({ length: 10_000 }, (_, index) => ({
        userId: user.id,
        title: `Active seed ${index}`,
      })),
    });

    const deniedCreate = await postTask({ title: "Over the cap" }, user.id);
    expect(deniedCreate.status).toBe(409);
    expect(deniedCreate.body.error.code).toBe("TASK_LIMIT_REACHED");

    const alreadyActive = await prisma.task.findFirstOrThrow({
      where: { userId: user.id, deletedAt: null },
    });
    expect((await request(app)
      .post(`/api/v1/trash/tasks/${alreadyActive.id}/restore`)
      .set("Authorization", authHeaderFor(user.id))).status).toBe(200);

    await prisma.task.update({
      where: { id: alreadyActive.id },
      data: { deletedAt: new Date(), updatedAt: new Date() },
    });
    const allowedCreate = await postTask({ title: "Uses freed slot" }, user.id);
    expect(allowedCreate.status).toBe(201);

    const deniedRestore = await request(app)
      .post(`/api/v1/trash/tasks/${trashed.id}/restore`)
      .set("Authorization", authHeaderFor(user.id));
    expect(deniedRestore.status).toBe(409);
    expect(deniedRestore.body.error.code).toBe("TASK_LIMIT_REACHED");

    await prisma.task.update({
      where: { id: allowedCreate.body.id },
      data: { deletedAt: new Date(), updatedAt: new Date() },
    });
    const allowedRestore = await request(app)
      .post(`/api/v1/trash/tasks/${trashed.id}/restore`)
      .set("Authorization", authHeaderFor(user.id));
    expect(allowedRestore.status).toBe(200);
    expect(allowedRestore.body.deletedAt).toBeNull();
  });

  it("enforces the completion invariant at the database level", async () => {
    const user = await createTestUser({ email: "owner@example.com" });

    await expect(
      prisma.task.create({
        data: {
          userId: user.id,
          title: "Invalid",
          status: "DONE",
          completedAt: null,
        },
      }),
    ).rejects.toBeTruthy();

    await expect(
      prisma.task.create({
        data: {
          userId: user.id,
          title: "Invalid",
          status: "TODO",
          completedAt: new Date(),
        },
      }),
    ).rejects.toBeTruthy();
  });

  it("allows category deletion to remove assignments without deleting tasks", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({
      userId: user.id,
      name: "Temporary",
    });
    const task = await createTestTask({
      userId: user.id,
      title: "Keep me",
      categoryIds: [category.id],
    });

    const response = await request(app)
      .delete(`/api/v1/categories/${category.id}`)
      .set("Authorization", authHeaderFor(user.id));

    expect(response.status).toBe(204);

    const storedTask = await prisma.task.findUnique({ where: { id: task.id } });
    const assignments = await prisma.taskCategory.count({
      where: { taskId: task.id },
    });
    expect(storedTask).not.toBeNull();
    expect(storedTask?.deletedAt).toBeNull();
    expect(assignments).toBe(0);
  });
});
