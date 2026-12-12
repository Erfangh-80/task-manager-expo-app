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

function getTask(userId: string, taskId: string) {
  return request(app)
    .get(`/api/v1/tasks/${taskId}`)
    .set("Authorization", authHeaderFor(userId));
}

function patchTask(userId: string, taskId: string, body: unknown) {
  return request(app)
    .patch(`/api/v1/tasks/${taskId}`)
    .set("Authorization", authHeaderFor(userId))
    .send(body as object);
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("GET /api/v1/tasks/:taskId", () => {
  it("returns an active owned task", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const task = await createTestTask({
      userId: user.id,
      title: "Detail",
      dueDate: "2026-12-10",
    });

    const response = await getTask(user.id, task.id);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: task.id,
      title: "Detail",
      dueDate: "2026-12-10",
    });
  });

  it("returns 404 for missing, foreign, or trashed tasks", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const other = await createTestUser({ email: "other@example.com" });
    const foreign = await createTestTask({ userId: other.id });
    const trashed = await createTestTask({
      userId: user.id,
      deletedAt: new Date(),
    });

    expect(
      (await getTask(user.id, "11111111-1111-4111-8111-111111111111")).status,
    ).toBe(404);
    expect((await getTask(user.id, foreign.id)).status).toBe(404);
    expect((await getTask(user.id, trashed.id)).status).toBe(404);
  });

  it("returns 400 for an invalid UUID", async () => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await request(app)
      .get("/api/v1/tasks/not-a-uuid")
      .set("Authorization", authHeaderFor(user.id));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("PATCH /api/v1/tasks/:taskId", () => {
  it("updates writable fields and clears optional values", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const task = await createTestTask({
      userId: user.id,
      title: "Old",
      description: "Old description",
      priority: "LOW",
      dueDate: "2026-12-10",
    });

    const updated = await patchTask(user.id, task.id, {
      title: "New",
      description: null,
      priority: "HIGH",
      dueDate: null,
    });

    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({
      title: "New",
      description: null,
      priority: "HIGH",
      dueDate: null,
    });
    expect(updated.body.updatedAt).not.toBe(updated.body.createdAt);
  });

  it("enforces the completedAt invariant across status transitions", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const task = await createTestTask({ userId: user.id, title: "Task" });

    const done = await patchTask(user.id, task.id, { status: "DONE" });
    expect(done.body.status).toBe("DONE");
    const firstCompletedAt = done.body.completedAt;
    expect(typeof firstCompletedAt).toBe("string");

    const doneAgain = await patchTask(user.id, task.id, { status: "DONE" });
    expect(doneAgain.body.completedAt).toBe(firstCompletedAt);

    const inProgress = await patchTask(user.id, task.id, {
      status: "IN_PROGRESS",
    });
    expect(inProgress.body.completedAt).toBeNull();

    const doneAgainLater = await patchTask(user.id, task.id, {
      status: "DONE",
    });
    expect(typeof doneAgainLater.body.completedAt).toBe("string");
  });

  it("rejects a client-supplied completedAt field", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const task = await createTestTask({ userId: user.id });

    const response = await patchTask(user.id, task.id, {
      status: "TODO",
      completedAt: "2020-01-01T00:00:00.000Z",
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    const stored = await prisma.task.findUniqueOrThrow({ where: { id: task.id } });
    expect(stored.completedAt).toBeNull();
  });

  it("replaces category assignments atomically and deduplicates", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const first = await createTestCategory({ userId: user.id, name: "First" });
    const second = await createTestCategory({ userId: user.id, name: "Second" });
    const task = await createTestTask({
      userId: user.id,
      categoryIds: [first.id],
    });

    const replaced = await patchTask(user.id, task.id, {
      categoryIds: [second.id, second.id],
    });

    expect(replaced.status).toBe(200);
    expect(replaced.body.categoryIds).toEqual([second.id]);

    const multiple = await patchTask(user.id, task.id, {
      categoryIds: [first.id, second.id],
    });
    expect(multiple.status).toBe(200);
    expect(multiple.body.categoryIds).toEqual([first.id, second.id]);

    const cleared = await patchTask(user.id, task.id, { categoryIds: [] });
    expect(cleared.body.categoryIds).toEqual([]);
    expect(
      await prisma.taskCategory.count({ where: { taskId: task.id } }),
    ).toBe(0);
  });

  it("rejects a foreign category without changing the task", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const other = await createTestUser({ email: "other@example.com" });
    const owned = await createTestCategory({ userId: user.id, name: "Owned" });
    const foreign = await createTestCategory({
      userId: other.id,
      name: "Foreign",
    });
    const task = await createTestTask({
      userId: user.id,
      title: "Stable",
      categoryIds: [owned.id],
    });

    const response = await patchTask(user.id, task.id, {
      title: "Changed",
      categoryIds: [foreign.id],
    });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");

    const stored = await prisma.task.findUniqueOrThrow({
      where: { id: task.id },
    });
    const assignments = await prisma.taskCategory.findMany({
      where: { taskId: task.id },
    });
    expect(stored.title).toBe("Stable");
    expect(assignments.map((assignment) => assignment.categoryId)).toEqual([
      owned.id,
    ]);
  });

  it("treats a no-op patch as success without bumping updatedAt", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const task = await createTestTask({
      userId: user.id,
      title: "Same",
      updatedAt: new Date("2026-12-01T10:00:00.000Z"),
    });

    const response = await patchTask(user.id, task.id, { title: "Same" });

    expect(response.status).toBe(200);
    expect(response.body.title).toBe("Same");
    expect(response.body.updatedAt).toBe("2026-12-01T10:00:00.000Z");
  });

  it("rejects an empty body", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const task = await createTestTask({ userId: user.id });

    const response = await patchTask(user.id, task.id, {});

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("returns 404 for foreign or trashed tasks", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const other = await createTestUser({ email: "other@example.com" });
    const foreign = await createTestTask({ userId: other.id });
    const trashed = await createTestTask({
      userId: user.id,
      deletedAt: new Date(),
    });

    expect(
      (await patchTask(user.id, foreign.id, { title: "Hacked" })).status,
    ).toBe(404);
    expect(
      (await patchTask(user.id, trashed.id, { title: "Changed" })).status,
    ).toBe(404);
  });

  it("rejects cross-user assignment at the database level", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const other = await createTestUser({ email: "other@example.com" });
    const task = await createTestTask({ userId: user.id });
    const foreign = await createTestCategory({
      userId: other.id,
      name: "Foreign",
    });

    await expect(
      prisma.taskCategory.create({
        data: {
          taskId: task.id,
          categoryId: foreign.id,
          userId: user.id,
        },
      }),
    ).rejects.toBeTruthy();
  });
});
